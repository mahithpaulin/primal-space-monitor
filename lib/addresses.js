import crypto from 'node:crypto';

const DISTRICTS = ['NORTH', 'RIVER', 'HILL', 'MESA', 'COAST', 'GATE', 'REED', 'EMBER'];
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ATTEMPTS = 24;

function token(length) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let index = 0; index < length; index += 1) {
    out += ALPHABET[bytes[index] % ALPHABET.length];
  }
  return out;
}

export function formatAddress(district, plot, suffix) {
  return `PS-${district}-${plot}-${suffix}`;
}

export function generateAddress(state) {
  const taken = new Set(Object.keys(state.addresses || {}));
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const district = DISTRICTS[Math.floor(Math.random() * DISTRICTS.length)];
    const address = formatAddress(district, token(4), token(3));
    if (taken.has(address)) continue;
    return address;
  }
  return formatAddress('GATE', token(4), token(3).toLowerCase());
}

export function issueAddress(state, deviceId, now = Date.now()) {
  if (!state.addresses || typeof state.addresses !== 'object') state.addresses = {};
  const address = generateAddress(state);
  state.addresses[address] = {
    address,
    device_id: deviceId,
    created_at: new Date(now).toISOString(),
  };
  return state.addresses[address];
}

export function addressOf(state, deviceId) {
  const entry = Object.values(state.addresses || {}).find((item) => item.device_id === deviceId);
  return entry?.address ?? null;
}

export function deviceByAddress(state, address) {
  const entry = state.addresses?.[address];
  if (!entry) return null;
  return state.devices?.[entry.device_id] ?? null;
}

export function addressView(entry) {
  if (!entry) return null;
  return {
    address: entry.address,
    device_id: entry.device_id,
    created_at: entry.created_at,
  };
}
