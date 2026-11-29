import assert from 'node:assert/strict';
import test from 'node:test';

import {
  awardPresenceCredit,
  awardWorkCredit,
  creditDevice,
  ledgerSummary,
  presenceCredit,
  PRESENCE_CREDIT_PER_INTERVAL,
  settleWork,
  workCredit,
} from '../lib/ledger.js';

function certifiedDevice(overrides = {}) {
  return {
    id: 'dev',
    name: 'Citizen',
    cpu_cores: 8,
    lending: { enabled: true, minutes_per_hour: 60, cpu_pct: 20 },
    metrics: { ram_total_mb: 4096, ram_available_mb: 2048 },
    citizenship: {
      state: 'certified',
      address: 'PS-RIVER-K5TD-8SS',
      capability: { ram_mb: 4096, cores: 8, compute_units: 64 },
    },
    credits: {},
    wallet: {},
    ...overrides,
  };
}

test('work credit multiplies compute, memory and time then divides by three', () => {
  const oneHour = workCredit({ computeUnits: 10, ramMb: 512, elapsedMs: 3600000 });
  assert.equal(oneHour, round(1 / 3));
  const double = workCredit({ computeUnits: 20, ramMb: 1024, elapsedMs: 3600000 });
  assert.equal(double, round(4 / 3));
  const halfTime = workCredit({ computeUnits: 10, ramMb: 512, elapsedMs: 1800000 });
  assert.equal(halfTime, round(1 / 6));
});

test('work credit shrinks with low utilisation', () => {
  const full = workCredit({ computeUnits: 10, ramMb: 512, elapsedMs: 3600000, cpuRatio: 1 });
  const idle = workCredit({ computeUnits: 10, ramMb: 512, elapsedMs: 3600000, cpuRatio: 0.25 });
  assert.equal(idle, round(full * 0.25));
});

test('work credit is zero without time', () => {
  assert.equal(workCredit({ computeUnits: 64, ramMb: 4096, elapsedMs: 0 }), 0);
});

test('presence credit is small and scales with the interval', () => {
  assert.equal(presenceCredit(30000), PRESENCE_CREDIT_PER_INTERVAL);
  assert.equal(presenceCredit(60000), round(PRESENCE_CREDIT_PER_INTERVAL * 2));
});

test('only certified citizens earn credits', () => {
  const state = { ledger_events: {}, devices: {} };
  const device = certifiedDevice({ citizenship: { state: 'pending_terms' } });
  assert.equal(awardWorkCredit(state, device, { elapsedMs: 3600000 }).credited, 0);
  assert.equal(awardPresenceCredit(state, device).credited, 0);
  assert.equal(Object.keys(state.ledger_events).length, 0);
});

test('awarding work credits updates the wallet and the ledger', () => {
  const state = { ledger_events: {}, devices: {} };
  const device = certifiedDevice();
  state.devices.dev = device;
  const outcome = awardWorkCredit(state, device, { elapsedMs: 3600000, cpuRatio: 1 });
  assert.ok(outcome.credited > 0);
  assert.equal(device.credits.balance, outcome.credited);
  assert.equal(device.credits.earned_total, outcome.credited);
  assert.equal(Object.keys(state.ledger_events).length, 1);
  const event = Object.values(state.ledger_events)[0];
  assert.equal(event.kind, 'work');
  assert.equal(event.device_id, 'dev');
});

test('presence credit accrues to every certified citizen', () => {
  const state = { ledger_events: {}, devices: {} };
  const device = certifiedDevice();
  state.devices.dev = device;
  const outcome = awardPresenceCredit(state, device, { intervalMs: 30000 });
  assert.equal(outcome.credited, PRESENCE_CREDIT_PER_INTERVAL);
  assert.equal(device.credits.balance, PRESENCE_CREDIT_PER_INTERVAL);
});

test('benefits debit the balance', () => {
  const state = { ledger_events: {}, devices: {} };
  const device = certifiedDevice();
  state.devices.dev = device;
  creditDevice(state, device, { amount: 5, kind: 'work', note: 'seed' });
  creditDevice(state, device, { amount: -2, kind: 'benefit', note: 'badge' });
  assert.equal(device.credits.balance, 3);
  assert.equal(device.credits.spent_total, 0);
});

test('ledger summary separates presence, work and spending', () => {
  const state = { ledger_events: {}, devices: {} };
  const device = certifiedDevice();
  state.devices.dev = device;
  awardPresenceCredit(state, device);
  awardWorkCredit(state, device, { elapsedMs: 3600000 });
  creditDevice(state, device, { amount: -1, kind: 'benefit', note: 'perk' });
  const summary = ledgerSummary(state, state.devices);
  assert.equal(summary.presence, PRESENCE_CREDIT_PER_INTERVAL);
  assert.ok(summary.work > 0);
  assert.equal(summary.spent, 1);
  assert.equal(summary.citizens, 1);
  assert.equal(summary.events.length, 3);
});

function round(value) {
  return Math.round(value * 1000000) / 1000000;
}

test('settleWork respects the hourly lending allowance', () => {
  const state = { ledger_events: {}, devices: {} };
  const device = certifiedDevice({ lending: { enabled: true, minutes_per_hour: 1, cpu_pct: 20 } });
  state.devices.dev = device;
  const first = settleWork(state, device, { elapsedMs: 600000, cpuRatio: 1 });
  assert.equal(first.minutes, 1);
  const second = settleWork(state, device, { elapsedMs: 600000, cpuRatio: 1 });
  assert.equal(second.credited, 0);
  assert.equal(device.credits.minutes_used, 1);
});

test('settleWork does not pay non-lenders', () => {
  const state = { ledger_events: {}, devices: {} };
  const device = certifiedDevice({ lending: { enabled: false } });
  state.devices.dev = device;
  const outcome = settleWork(state, device, { elapsedMs: 3600000, cpuRatio: 1 });
  assert.equal(outcome.credited, 0);
  assert.equal(outcome.reason, 'lending_disabled');
});

test('settleWork can record usage without minting credit', () => {
  const state = { ledger_events: {}, devices: {} };
  const device = certifiedDevice();
  state.devices.dev = device;
  const outcome = settleWork(state, device, { elapsedMs: 60000, cpuRatio: 1, earn: false });
  assert.equal(outcome.credited, 0);
  assert.equal(outcome.reason, 'no_earn');
  assert.equal(device.credits.minutes_used, 1);
  assert.equal(Object.keys(state.ledger_events).length, 0);
});
