import assert from 'node:assert/strict';
import test from 'node:test';

import {
  cancelTerminalCommand,
  completeTerminalCommand,
  issueTerminalCommand,
  MAX_PENDING_PER_DEVICE,
  pendingTerminalCommands,
  terminalHistory,
} from '../lib/terminal.js';

function stateWithDevice(terminalEnabled = true) {
  return {
    devices: {
      dev: { id: 'dev', name: 'dev', terminal: { enabled: terminalEnabled } },
    },
    terminal_commands: {},
  };
}

test('issueTerminalCommand requires an enabled terminal', () => {
  const state = stateWithDevice(false);
  assert.throws(() => issueTerminalCommand(state, { deviceId: 'dev', command: 'ls' }), /terminal_disabled/);
});

test('issueTerminalCommand validates input and queues work', () => {
  const state = stateWithDevice();
  assert.throws(() => issueTerminalCommand(state, { deviceId: 'missing', command: 'ls' }), /device_not_found/);
  assert.throws(() => issueTerminalCommand(state, { deviceId: 'dev', command: '   ' }), /command_required/);
  const command = issueTerminalCommand(state, { deviceId: 'dev', command: 'uname -a' });
  assert.equal(command.status, 'pending');
  assert.equal(state.terminal_commands[command.id].command, 'uname -a');
});

test('pendingTerminalCommands marks commands delivered once', () => {
  const state = stateWithDevice();
  issueTerminalCommand(state, { deviceId: 'dev', command: 'echo one' });
  issueTerminalCommand(state, { deviceId: 'dev', command: 'echo two' });
  const first = pendingTerminalCommands(state, 'dev');
  assert.equal(first.length, 2);
  assert.ok(first.every((command) => command.status === 'delivered'));
  assert.equal(pendingTerminalCommands(state, 'dev').length, 0);
});

test('completeTerminalCommand stores bounded output and exit code', () => {
  const state = stateWithDevice();
  const command = issueTerminalCommand(state, { deviceId: 'dev', command: 'echo hi' });
  const done = completeTerminalCommand(state, 'dev', {
    commandId: command.id,
    status: 'completed',
    output: 'hi\n',
    exitCode: 0,
  });
  assert.equal(done.status, 'completed');
  assert.equal(done.output, 'hi\n');
  assert.equal(done.exit_code, 0);
  assert.throws(
    () => completeTerminalCommand(state, 'other', { commandId: command.id }),
    /command_not_found/,
  );
});

test('terminal queue is capped per device', () => {
  const state = stateWithDevice();
  for (let index = 0; index < MAX_PENDING_PER_DEVICE; index += 1) {
    issueTerminalCommand(state, { deviceId: 'dev', command: `echo ${index}` });
  }
  assert.throws(() => issueTerminalCommand(state, { deviceId: 'dev', command: 'echo overflow' }), /terminal_queue_full/);
});

test('cancelTerminalCommand finalizes and history is newest first', () => {
  const state = stateWithDevice();
  const first = issueTerminalCommand(state, { deviceId: 'dev', command: 'sleep 1', now: 1000 });
  const second = issueTerminalCommand(state, { deviceId: 'dev', command: 'pwd', now: 2000 });
  const cancelled = cancelTerminalCommand(state, first.id);
  assert.equal(cancelled.status, 'cancelled');
  const history = terminalHistory(state, 'dev');
  assert.equal(history[0].id, second.id);
  assert.equal(history[1].status, 'cancelled');
});
