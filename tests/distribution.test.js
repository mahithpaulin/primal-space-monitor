import assert from 'node:assert/strict';
import test from 'node:test';

import {
  activeTaskCounts,
  deviceCapacity,
  planShardAssignments,
  preferredAssignmentReady,
  PREFERRED_WAIT_MS,
  recentFailureCounts,
} from '../lib/distribution.js';

function device(id, overrides = {}) {
  return {
    id,
    name: id,
    cpu_cores: 4,
    metrics: {
      ram_available_mb: 2048,
      battery_pct: 80,
      charging: false,
      network_type: 'wifi',
      ...(overrides.metrics || {}),
    },
    ...overrides,
  };
}

test('deviceCapacity rewards resources and charging', () => {
  const weak = device('weak', { cpu_cores: 2, metrics: { ram_available_mb: 256, battery_pct: 10 } });
  const strong = device('strong', {
    cpu_cores: 8,
    metrics: { ram_available_mb: 6144, battery_pct: 95, charging: true },
  });
  assert.ok(deviceCapacity(strong) > deviceCapacity(weak));
});

test('deviceCapacity penalizes load and failures', () => {
  const base = device('a');
  const loaded = deviceCapacity(base, { load: 6 });
  const failing = deviceCapacity(base, { failures: 3 });
  assert.ok(loaded < deviceCapacity(base));
  assert.ok(failing < deviceCapacity(base));
});

test('plan spreads shards across identical devices', () => {
  const devices = [device('a'), device('b')];
  const plan = planShardAssignments({ devices, tasks: {}, shardCount: 4 });
  assert.equal(plan.length, 4);
  const counts = plan.reduce((acc, item) => {
    acc[item.device_id] = (acc[item.device_id] || 0) + 1;
    return acc;
  }, {});
  assert.equal(counts.a, 2);
  assert.equal(counts.b, 2);
});

test('plan gives more shards to the faster device', () => {
  const devices = [
    device('fast', { cpu_cores: 8, metrics: { ram_available_mb: 8192 } }),
    device('slow', { cpu_cores: 1, metrics: { ram_available_mb: 256, battery_pct: 20 } }),
  ];
  const plan = planShardAssignments({ devices, tasks: {}, shardCount: 6 });
  const fast = plan.filter((item) => item.device_id === 'fast').length;
  const slow = plan.filter((item) => item.device_id === 'slow').length;
  assert.ok(fast > slow, `expected fast>slow, got fast=${fast} slow=${slow}`);
});

test('plan avoids devices with recent failures', () => {
  const devices = [device('steady'), device('flaky')];
  const now = Date.now();
  const tasks = {
    one: { status: 'failed', device_id: 'flaky', completed_at: new Date(now - 1000).toISOString() },
    two: { status: 'failed', device_id: 'flaky', completed_at: new Date(now - 2000).toISOString() },
  };
  const plan = planShardAssignments({ devices, tasks, shardCount: 4, now });
  const flaky = plan.filter((item) => item.device_id === 'flaky').length;
  assert.ok(flaky <= 1, `expected flaky to get at most one shard, got ${flaky}`);
});

test('activeTaskCounts counts preferred pending work', () => {
  const counts = activeTaskCounts({
    a: { status: 'pending', preferred_device_id: 'one' },
    b: { status: 'executing', device_id: 'two' },
    c: { status: 'completed', device_id: 'one' },
  });
  assert.equal(counts.get('one'), 1);
  assert.equal(counts.get('two'), 1);
});

test('recentFailureCounts ignores old failures', () => {
  const now = Date.now();
  const counts = recentFailureCounts(
    {
      a: { status: 'failed', device_id: 'one', completed_at: new Date(now - 60 * 60 * 1000).toISOString() },
      b: { status: 'failed', device_id: 'one', completed_at: new Date(now - 1000).toISOString() },
    },
    now,
  );
  assert.equal(counts.get('one'), 1);
});

test('plan returns empty without devices or shards', () => {
  assert.deepEqual(planShardAssignments({ devices: [], shardCount: 3 }), []);
  assert.deepEqual(planShardAssignments({ devices: [device('a')], shardCount: 0 }), []);
});

test('preferred assignments wait before other devices steal them', () => {
  const now = Date.now();
  const task = { preferred_device_id: 'one', assigned_at: new Date(now - 1000).toISOString() };
  assert.equal(preferredAssignmentReady(task, now), false);
  const old = { preferred_device_id: 'one', assigned_at: new Date(now - PREFERRED_WAIT_MS - 1000).toISOString() };
  assert.equal(preferredAssignmentReady(old, now), true);
  assert.equal(preferredAssignmentReady({ preferred_device_id: null }, now), true);
});
