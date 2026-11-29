import { addressOf, issueAddress } from './addresses.js';
import { CHARTER_VERSION, charterHash } from './charter.js';

export const MIN_RAM_MB = 512;
export const REFERENCE_UNITS = 10;
export const RAM_UNIT_MB = 512;

export const CITIZENSHIP_STATES = [
  'pending_terms',
  'scanning',
  'certified',
  'ineligible',
  'withdrawn',
];

export function computeUnits({ cores = 1, ramMb = 0 } = {}) {
  const coreCount = Math.max(1, Math.round(Number(cores) || 1));
  const memory = Math.max(0, Number(ramMb) || 0);
  return Math.round(coreCount * (memory / RAM_UNIT_MB) * 100) / 100;
}

export function scanDevice(device) {
  const metrics = device?.metrics || {};
  const ramMb = Math.round(
    Math.max(Number(metrics.ram_total_mb) || 0, Number(metrics.ram_available_mb) || 0),
  );
  const cores = Math.max(1, Math.round(Number(device?.cpu_cores) || 1));
  const units = computeUnits({ cores, ramMb });
  const reasons = [];
  if (!ramMb) {
    reasons.push('device_metrics_pending');
  } else {
    if (ramMb < MIN_RAM_MB) reasons.push('insufficient_memory');
    if (units < REFERENCE_UNITS) reasons.push('insufficient_compute');
  }
  return {
    ram_mb: ramMb,
    cores,
    compute_units: units,
    eligible: reasons.length === 0,
    reasons,
    scanned_at: new Date().toISOString(),
  };
}

export function citizenshipOf(device) {
  const record = device?.citizenship;
  if (!record) {
    return {
      state: 'pending_terms',
      terms_version: null,
      terms_hash: null,
      accepted_at: null,
      certified_at: null,
      address: null,
      capability: null,
      reasons: [],
    };
  }
  return {
    state: record.state || 'pending_terms',
    terms_version: record.terms_version ?? null,
    terms_hash: record.terms_hash ?? null,
    accepted_at: record.accepted_at ?? null,
    certified_at: record.certified_at ?? null,
    address: record.address ?? null,
    capability: record.capability ?? null,
    reasons: record.reasons ?? [],
  };
}

export function applyForCitizenship(state, device, { accepted = false, termsVersion = null } = {}) {
  if (!accepted) {
    const error = new Error('terms_not_accepted');
    error.status = 400;
    throw error;
  }
  const now = new Date().toISOString();
  const scan = scanDevice(device);
  const termsHash = charterHash();
  const version = termsVersion || CHARTER_VERSION;
  const existing = citizenshipOf(device);
  const record = {
    state: scan.eligible ? 'certified' : scan.ram_mb ? 'ineligible' : 'scanning',
    terms_version: version,
    terms_hash: termsHash,
    accepted_at: now,
    certified_at: scan.eligible ? now : null,
    address: existing.address ?? null,
    capability: scan,
    reasons: scan.reasons,
  };
  if (scan.eligible && !record.address) {
    record.address = issueAddress(state, device.id).address;
  }
  device.citizenship = record;
  return citizenshipOf(device);
}

export function reconcileCitizenship(state, device) {
  const record = citizenshipOf(device);
  if (record.state !== 'scanning') return record;
  const scan = scanDevice(device);
  if (!scan.eligible) {
    device.citizenship = { ...record, capability: scan, reasons: scan.reasons };
    return citizenshipOf(device);
  }
  const address = record.address || addressOf(state, device.id) || issueAddress(state, device.id).address;
  device.citizenship = {
    ...record,
    state: 'certified',
    certified_at: new Date().toISOString(),
    address,
    capability: scan,
    reasons: [],
  };
  return citizenshipOf(device);
}

export function withdrawCitizenship(state, device) {
  const record = citizenshipOf(device);
  device.citizenship = {
    ...record,
    state: 'withdrawn',
    certified_at: null,
  };
  return citizenshipOf(device);
}

export function citizenView(state, device) {
  const record = citizenshipOf(device);
  return {
    ...record,
    address: record.address ?? addressOf(state, device.id),
    compute_units: record.capability?.compute_units ?? null,
    ram_mb: record.capability?.ram_mb ?? null,
    cores: record.capability?.cores ?? device?.cpu_cores ?? null,
  };
}
