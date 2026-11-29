import assert from 'node:assert/strict';
import test from 'node:test';

import { addressOf, issueAddress } from '../lib/addresses.js';
import {
  applyForCitizenship,
  citizenshipOf,
  computeUnits,
  MIN_RAM_MB,
  reconcileCitizenship,
  REFERENCE_UNITS,
  scanDevice,
  withdrawCitizenship,
} from '../lib/citizenship.js';
import { charterHash, CHARTER_VERSION } from '../lib/charter.js';

function stateWithDevice(device) {
  return { devices: { dev: device }, addresses: {} };
}

function capableDevice(overrides = {}) {
  return {
    id: 'dev',
    cpu_cores: 8,
    metrics: { ram_total_mb: 4096, ram_available_mb: 2048 },
    ...overrides,
  };
}

test('computeUnits multiplies cores by memory units', () => {
  assert.equal(computeUnits({ cores: 8, ramMb: 4096 }), 64);
  assert.equal(computeUnits({ cores: 1, ramMb: 512 }), 1);
  assert.ok(computeUnits({ cores: 8, ramMb: 4096 }) >= REFERENCE_UNITS);
});

test('scanDevice requires memory and enough compute', () => {
  const weak = scanDevice({ cpu_cores: 1, metrics: { ram_total_mb: 256 } });
  assert.equal(weak.eligible, false);
  assert.ok(weak.reasons.includes('insufficient_memory'));
  assert.ok(weak.reasons.includes('insufficient_compute'));

  const strong = scanDevice(capableDevice());
  assert.equal(strong.eligible, true);
  assert.equal(strong.ram_mb, 4096);
  assert.equal(strong.cores, 8);
});

test('scanDevice waits for metrics before deciding', () => {
  const pending = scanDevice({ cpu_cores: 8, metrics: {} });
  assert.equal(pending.eligible, false);
  assert.deepEqual(pending.reasons, ['device_metrics_pending']);
});

test('applyForCitizenship requires accepted terms', () => {
  const state = stateWithDevice(capableDevice());
  assert.throws(() => applyForCitizenship(state, state.devices.dev, { accepted: false }), /terms_not_accepted/);
});

test('certified citizen receives one immutable address', () => {
  const state = stateWithDevice(capableDevice());
  const citizenship = applyForCitizenship(state, state.devices.dev, { accepted: true });
  assert.equal(citizenship.state, 'certified');
  assert.match(citizenship.address, /^PS-[A-Z]+-[A-Z0-9]{4}-[A-Z0-9]{3}$/);
  assert.equal(citizenship.terms_version, CHARTER_VERSION);
  assert.equal(citizenship.terms_hash, charterHash());
  assert.equal(addressOf(state, 'dev'), citizenship.address);

  const second = applyForCitizenship(state, state.devices.dev, { accepted: true });
  assert.equal(second.address, citizenship.address);
});

test('citizen without metrics waits in scanning and certifies later', () => {
  const state = stateWithDevice({ id: 'dev', cpu_cores: 8, metrics: {} });
  const pending = applyForCitizenship(state, state.devices.dev, { accepted: true });
  assert.equal(pending.state, 'scanning');
  assert.equal(pending.address, null);

  state.devices.dev.metrics = { ram_total_mb: 4096, ram_available_mb: 2048 };
  const certified = reconcileCitizenship(state, state.devices.dev);
  assert.equal(certified.state, 'certified');
  assert.ok(certified.address);
});

test('citizen below the bar is marked ineligible', () => {
  const state = stateWithDevice({ id: 'dev', cpu_cores: 1, metrics: { ram_total_mb: 256 } });
  const result = applyForCitizenship(state, state.devices.dev, { accepted: true });
  assert.equal(result.state, 'ineligible');
  assert.equal(result.address, null);
  assert.ok(result.reasons.includes('insufficient_memory'));
  assert.equal(MIN_RAM_MB, 512);
});

test('withdrawal ends citizenship but keeps the address record', () => {
  const state = stateWithDevice(capableDevice());
  applyForCitizenship(state, state.devices.dev, { accepted: true });
  const withdrawn = withdrawCitizenship(state, state.devices.dev);
  assert.equal(withdrawn.state, 'withdrawn');
  assert.equal(citizenshipOf(state.devices.dev).state, 'withdrawn');
});

test('addresses are unique across devices', () => {
  const state = { devices: {}, addresses: {} };
  const seen = new Set();
  for (let index = 0; index < 40; index += 1) {
    const address = issueAddress(state, `device-${index}`).address;
    assert.equal(seen.has(address), false);
    seen.add(address);
  }
});
