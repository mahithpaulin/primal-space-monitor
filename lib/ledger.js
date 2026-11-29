import crypto from 'node:crypto';
import { REFERENCE_UNITS, RAM_UNIT_MB } from './citizenship.js';

export const PRESENCE_CREDIT_PER_INTERVAL = 0.002;
export const PRESENCE_INTERVAL_MS = 30000;
export const MAX_LEDGER_EVENTS = 500;

function round6(value) {
  return Math.round(value * 1000000) / 1000000;
}

export function workCredit({ computeUnits = 0, ramMb = 0, elapsedMs = 0, cpuRatio = null } = {}) {
  const computeFactor = Math.max(0, Number(computeUnits) || 0) / REFERENCE_UNITS;
  const memoryFactor = Math.max(0, Number(ramMb) || 0) / RAM_UNIT_MB;
  const timeFactor = Math.max(0, Number(elapsedMs) || 0) / 3600000;
  const utilization = cpuRatio === null || cpuRatio === undefined ? 1 : Math.min(1, Math.max(0, Number(cpuRatio)));
  const credit = (computeFactor * memoryFactor * timeFactor * utilization) / 3;
  return round6(credit);
}

export function presenceCredit(intervalMs = PRESENCE_INTERVAL_MS) {
  const factor = Math.max(0, Number(intervalMs) || 0) / PRESENCE_INTERVAL_MS;
  return round6(PRESENCE_CREDIT_PER_INTERVAL * factor);
}

export function deviceComputeUnits(device) {
  const capability = device?.citizenship?.capability;
  if (capability?.compute_units) return Number(capability.compute_units);
  const metrics = device?.metrics || {};
  const ramMb = Math.max(Number(metrics.ram_total_mb) || 0, Number(metrics.ram_available_mb) || 0);
  const cores = Math.max(1, Math.round(Number(device?.cpu_cores) || 1));
  return round6(cores * (ramMb / RAM_UNIT_MB));
}

export function deviceRamMb(device) {
  const capability = device?.citizenship?.capability;
  if (capability?.ram_mb) return Number(capability.ram_mb);
  const metrics = device?.metrics || {};
  return Math.max(Number(metrics.ram_total_mb) || 0, Number(metrics.ram_available_mb) || 0);
}

export function isCertified(device) {
  return device?.citizenship?.state === 'certified';
}

export function recordLedgerEvent(state, { deviceId, kind, amount, note = '', meta = null, at = new Date() }) {
  if (!state.ledger_events || typeof state.ledger_events !== 'object') state.ledger_events = {};
  const stamp = at instanceof Date ? at : new Date(at);
  const event = {
    id: crypto.randomUUID(),
    device_id: deviceId,
    kind,
    amount: round6(amount),
    note: typeof note === 'string' ? note.slice(0, 200) : '',
    meta,
    created_at: stamp.toISOString(),
  };
  state.ledger_events[event.id] = event;
  const events = Object.values(state.ledger_events).sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  );
  for (const stale of events.slice(MAX_LEDGER_EVENTS)) delete state.ledger_events[stale.id];
  return event;
}

export function creditDevice(state, device, { amount = 0, kind = 'work', note = '', meta = null } = {}) {
  if (!device) return { credited: 0 };
  const value = round6(amount);
  const credits = device.credits || {};
  const wallet = device.wallet || {};
  const balance = Number(credits.balance ?? wallet.balance ?? 0) + value;
  const earnedTotal = Number(credits.earned_total ?? wallet.earned_total ?? 0) + value;
  const units = Number(credits.units ?? 0) + value;
  const totalUnits = Number(credits.total_units ?? 0) + value;
  const updatedAt = new Date().toISOString();
  device.credits = {
    ...credits,
    balance: round6(balance),
    earned_total: round6(earnedTotal),
    spent_total: Number(credits.spent_total ?? 0),
    units: round6(units),
    total_units: round6(totalUnits),
    updated_at: updatedAt,
  };
  device.wallet = {
    ...wallet,
    balance: device.credits.balance,
    earned_total: device.credits.earned_total,
    spent_total: device.credits.spent_total,
    units: device.credits.units,
    updated_at: updatedAt,
  };
  device.wallet_history = Array.isArray(device.wallet_history) ? device.wallet_history.slice(-240) : [];
  device.wallet_history.push({ at: updatedAt, balance: device.credits.balance, earned: device.credits.earned_total });
  if (value !== 0) {
    recordLedgerEvent(state, { deviceId: device.id, kind, amount: value, note, meta });
  }
  return { credited: value, balance: device.credits.balance };
}

export function awardWorkCredit(state, device, { elapsedMs = 0, cpuRatio = null, note = '' } = {}) {
  if (!device || !isCertified(device)) return { credited: 0, reason: 'not_certified' };
  const amount = workCredit({
    computeUnits: deviceComputeUnits(device),
    ramMb: deviceRamMb(device),
    elapsedMs,
    cpuRatio,
  });
  if (amount <= 0) return { credited: 0, reason: 'no_credit' };
  const outcome = creditDevice(state, device, {
    amount,
    kind: 'work',
    note: note || 'work credit',
    meta: {
      elapsed_ms: Math.round(elapsedMs),
      compute_units: deviceComputeUnits(device),
      ram_mb: deviceRamMb(device),
      cpu_ratio: cpuRatio === null || cpuRatio === undefined ? null : round6(cpuRatio),
    },
  });
  return { credited: outcome.credited, balance: outcome.balance };
}

export function settleWork(state, device, { elapsedMs = 0, cpuRatio = null, note = '', earn = true } = {}) {
  if (!device) return { credited: 0, minutes: 0 };
  const lending = device.lending || {};
  if (!lending.enabled) return { credited: 0, minutes: 0, reason: 'lending_disabled' };
  if (!isCertified(device)) return { credited: 0, minutes: 0, reason: 'not_certified' };
  const now = new Date();
  const windowStart = new Date(Math.floor(now.getTime() / 3600000) * 3600000).toISOString();
  const credits = device.credits || {};
  const previousMinutes = credits.window_start === windowStart ? Number(credits.minutes_used || 0) : 0;
  const allowance = Math.max(0, Number(lending.minutes_per_hour) || 0);
  const cappedMinutes = allowance > 0 ? Math.max(0, allowance - previousMinutes) : Number.POSITIVE_INFINITY;
  const effectiveMs = Math.min(Math.max(0, Number(elapsedMs) || 0), cappedMinutes * 60000);
  const minutesUsed = previousMinutes + effectiveMs / 60000;
  device.credits = {
    ...credits,
    minutes_used: Math.round(minutesUsed * 100) / 100,
    window_start: windowStart,
  };
  if (earn === false) {
    return { credited: 0, minutes: Math.round((effectiveMs / 60000) * 100) / 100, reason: 'no_earn' };
  }
  const amount = workCredit({
    computeUnits: deviceComputeUnits(device),
    ramMb: deviceRamMb(device),
    elapsedMs: effectiveMs,
    cpuRatio,
  });
  if (amount <= 0) return { credited: 0, minutes: effectiveMs / 60000, reason: 'no_credit' };
  const outcome = creditDevice(state, device, {
    amount,
    kind: 'work',
    note: note || 'work credit',
    meta: {
      elapsed_ms: Math.round(effectiveMs),
      compute_units: deviceComputeUnits(device),
      ram_mb: deviceRamMb(device),
      cpu_ratio: cpuRatio === null || cpuRatio === undefined ? null : round6(cpuRatio),
    },
  });
  return {
    credited: outcome.credited,
    minutes: Math.round((effectiveMs / 60000) * 100) / 100,
    capped: effectiveMs < (Number(elapsedMs) || 0),
    balance: outcome.balance,
  };
}

export function awardPresenceCredit(state, device, { intervalMs = PRESENCE_INTERVAL_MS, at = new Date() } = {}) {
  if (!device || !isCertified(device)) return { credited: 0, reason: 'not_certified' };
  const amount = presenceCredit(intervalMs);
  const outcome = creditDevice(state, device, {
    amount,
    kind: 'presence',
    note: 'presence credit',
    meta: { interval_ms: Math.round(intervalMs) },
  });
  return { credited: outcome.credited, balance: outcome.balance };
}

export function ledgerSummary(state, devices = {}) {
  const events = Object.values(state.ledger_events || {});
  const totals = { presence: 0, work: 0, benefit: 0, spent: 0, net: 0 };
  for (const event of events) {
    const amount = Number(event.amount) || 0;
    if (event.kind === 'presence') totals.presence += amount;
    else if (event.kind === 'work') totals.work += amount;
    else if (event.kind === 'benefit') totals.spent += Math.abs(amount);
    totals.net += amount;
  }
  for (const key of Object.keys(totals)) totals[key] = round6(totals[key]);
  const citizens = Object.values(devices).filter((device) => isCertified(device));
  return {
    ...totals,
    citizens: citizens.length,
    certified_balance: round6(
      citizens.reduce((sum, device) => sum + Number(device.credits?.balance ?? 0), 0),
    ),
    events: events
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, 50)
      .map((event) => ({
        id: event.id,
        device_id: event.device_id,
        address: event.device_id ? devices[event.device_id]?.citizenship?.address ?? null : null,
        kind: event.kind,
        amount: event.amount,
        note: event.note,
        created_at: event.created_at,
      })),
  };
}
