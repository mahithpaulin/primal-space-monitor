import assert from 'node:assert/strict';
import test from 'node:test';

import { compileRequest, detectKind } from '../lib/core.js';
import { planFanout } from '../lib/fanout.js';

test('detectKind recognises urls, python and shell', () => {
  assert.equal(detectKind('https://example.com/api'), 'http');
  assert.equal(detectKind('def main(items):\n    return items'), 'python');
  assert.equal(detectKind('python:print(1)'), 'python');
  assert.equal(detectKind('uname -a'), 'shell');
  assert.equal(detectKind('   '), null);
});

test('compileRequest builds one canonical request per input', () => {
  const shell = compileRequest({ input: 'uname -a' });
  assert.equal(shell.kind, 'shell');
  assert.deepEqual(shell.params, { command: 'uname -a' });
  assert.equal(shell.fingerprint.length, 16);

  const same = compileRequest({ input: '  uname -a  ' });
  assert.equal(same.fingerprint, shell.fingerprint);

  const other = compileRequest({ input: 'uname -b' });
  assert.notEqual(other.fingerprint, shell.fingerprint);
});

test('compileRequest supports python and http payloads', () => {
  const python = compileRequest({ input: 'python:def main(args):\n    return {"ok": True}' });
  assert.equal(python.kind, 'python');
  assert.match(python.params.code, /def main/);

  const http = compileRequest({ input: 'https://example.com/ping' });
  assert.equal(http.kind, 'http');
  assert.deepEqual(http.params, { method: 'GET', url: 'https://example.com/ping' });
});

test('compileRequest rejects empty and oversized input', () => {
  assert.throws(() => compileRequest({ input: '   ' }), /request_required/);
  assert.throws(() => compileRequest({ input: 'x'.repeat(5000) }), /request_too_long/);
});

test('planFanout gives every node one shard of the same core', () => {
  const plan = planFanout({
    devices: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
    params: { command: 'uname -a' },
    fingerprint: 'abc',
  });
  assert.equal(plan.shard_count, 2);
  assert.equal(plan.shards.length, 2);
  assert.equal(plan.shards[0].device_id, 'a');
  assert.equal(plan.shards[1].device_id, 'b');
  assert.deepEqual(plan.shards[0].params, { command: 'uname -a', shard_index: 0, shard_count: 2 });
  assert.deepEqual(plan.shards[1].params, { command: 'uname -a', shard_index: 1, shard_count: 2 });
});

test('planFanout without devices produces no shards', () => {
  assert.deepEqual(planFanout({ devices: [] }), { shard_count: 0, fingerprint: null, shards: [] });
});
