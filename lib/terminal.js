import crypto from 'node:crypto';

export const MAX_COMMAND_LENGTH = 2000;
export const MAX_OUTPUT_LENGTH = 32768;
export const MAX_PENDING_PER_DEVICE = 5;
export const KEEP_PER_DEVICE = 50;

const FINAL_STATES = new Set(['completed', 'failed', 'cancelled']);

export function terminalCommandView(command) {
  return {
    id: command.id,
    device_id: command.device_id,
    command: command.command,
    status: command.status,
    output: command.output ?? '',
    exit_code: command.exit_code ?? null,
    error: command.error ?? null,
    created_at: command.created_at,
    delivered_at: command.delivered_at ?? null,
    started_at: command.started_at ?? null,
    finished_at: command.finished_at ?? null,
    requested_by: command.requested_by ?? null,
  };
}

export function pruneTerminalCommands(state, now = Date.now()) {
  if (!state.terminal_commands || typeof state.terminal_commands !== 'object') {
    state.terminal_commands = {};
    return;
  }
  const byDevice = new Map();
  for (const command of Object.values(state.terminal_commands)) {
    if (!command || !command.device_id) continue;
    const list = byDevice.get(command.device_id) || [];
    list.push(command);
    byDevice.set(command.device_id, list);
  }
  const keep = new Set();
  for (const list of byDevice.values()) {
    list.sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));
    let finals = 0;
    for (const command of list) {
      if (FINAL_STATES.has(command.status)) {
        finals += 1;
        if (finals > KEEP_PER_DEVICE) continue;
      }
      keep.add(command.id);
    }
  }
  for (const id of Object.keys(state.terminal_commands)) {
    if (!keep.has(id)) delete state.terminal_commands[id];
  }
  void now;
}

export function issueTerminalCommand(state, { deviceId, command, requestedBy = 'dashboard', now = Date.now() }) {
  const device = state.devices[deviceId];
  if (!device) throw new Error('device_not_found');
  if (device.terminal?.enabled !== true) throw new Error('terminal_disabled');
  const text = typeof command === 'string' ? command.trim() : '';
  if (!text) throw new Error('command_required');
  if (text.length > MAX_COMMAND_LENGTH) throw new Error('command_too_long');
  if (!state.terminal_commands || typeof state.terminal_commands !== 'object') state.terminal_commands = {};
  const pending = Object.values(state.terminal_commands).filter(
    (item) => item.device_id === deviceId && !FINAL_STATES.has(item.status),
  );
  if (pending.length >= MAX_PENDING_PER_DEVICE) throw new Error('terminal_queue_full');
  const created = new Date(now).toISOString();
  const entry = {
    id: crypto.randomUUID(),
    device_id: deviceId,
    command: text,
    status: 'pending',
    output: '',
    exit_code: null,
    error: null,
    created_at: created,
    delivered_at: null,
    started_at: null,
    finished_at: null,
    requested_by: requestedBy,
  };
  state.terminal_commands[entry.id] = entry;
  pruneTerminalCommands(state, now);
  return terminalCommandView(entry);
}

export function pendingTerminalCommands(state, deviceId, now = Date.now()) {
  if (!state.terminal_commands || typeof state.terminal_commands !== 'object') return [];
  const pending = Object.values(state.terminal_commands)
    .filter((command) => command.device_id === deviceId && command.status === 'pending')
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
    .slice(0, MAX_PENDING_PER_DEVICE);
  const stamp = new Date(now).toISOString();
  for (const command of pending) {
    command.status = 'delivered';
    command.delivered_at = stamp;
  }
  return pending.map(terminalCommandView);
}

export function startTerminalCommand(state, deviceId, commandId, now = Date.now()) {
  const command = state.terminal_commands?.[commandId];
  if (!command || command.device_id !== deviceId) throw new Error('command_not_found');
  if (FINAL_STATES.has(command.status)) throw new Error('command_finished');
  command.status = 'running';
  command.started_at = new Date(now).toISOString();
  return terminalCommandView(command);
}

export function completeTerminalCommand(
  state,
  deviceId,
  { commandId, status = 'completed', output = '', exitCode = null, error = null, now = Date.now() },
) {
  const command = state.terminal_commands?.[commandId];
  if (!command || command.device_id !== deviceId) throw new Error('command_not_found');
  if (FINAL_STATES.has(command.status)) return terminalCommandView(command);
  command.status = status === 'failed' ? 'failed' : 'completed';
  command.output = typeof output === 'string' ? output.slice(0, MAX_OUTPUT_LENGTH) : '';
  command.exit_code = Number.isFinite(Number(exitCode)) ? Math.round(Number(exitCode)) : null;
  command.error = typeof error === 'string' ? error.slice(0, 300) : null;
  command.finished_at = new Date(now).toISOString();
  return terminalCommandView(command);
}

export function cancelTerminalCommand(state, commandId, now = Date.now()) {
  const command = state.terminal_commands?.[commandId];
  if (!command) throw new Error('command_not_found');
  if (!FINAL_STATES.has(command.status)) {
    command.status = 'cancelled';
    command.finished_at = new Date(now).toISOString();
  }
  return terminalCommandView(command);
}

export function terminalHistory(state, deviceId = null, limit = 30) {
  if (!state.terminal_commands || typeof state.terminal_commands !== 'object') return [];
  return Object.values(state.terminal_commands)
    .filter((command) => !deviceId || command.device_id === deviceId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, limit)
    .map(terminalCommandView);
}
