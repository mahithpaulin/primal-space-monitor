import { withState, withStateRead } from '../../../../../lib/store.js';
import { adminGateResponse, isAdminRequest } from '../../../../../lib/admin.js';
import { cleanString, fail, json, readJson } from '../../../../../lib/http.js';
import {
  cancelTerminalCommand,
  issueTerminalCommand,
  terminalHistory,
} from '../../../../../lib/terminal.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  if (!isAdminRequest(request)) {
    const gate = adminGateResponse();
    return fail(gate.error, gate.status);
  }
  const url = new URL(request.url);
  const deviceId = cleanString(url.searchParams.get('device_id'), 64);
  const state = await withStateRead((current) => current);
  return json({ commands: terminalHistory(state, deviceId, 40) });
}

export async function POST(request) {
  if (!isAdminRequest(request)) {
    const gate = adminGateResponse();
    return fail(gate.error, gate.status);
  }
  const body = await readJson(request);
  if (!body) return fail('invalid_json', 400);
  if (body.action === 'cancel') {
    const commandId = cleanString(body.command_id, 64);
    if (!commandId) return fail('command_id_required', 400);
    const result = await withState((state) => {
      try {
        return { command: cancelTerminalCommand(state, commandId) };
      } catch (error) {
        return { error: error.message || 'cancel_failed', status: 400 };
      }
    });
    if (result.error) return fail(result.error, result.status || 400);
    return json(result);
  }
  const deviceId = cleanString(body.device_id, 64);
  const command = typeof body.command === 'string' ? body.command : '';
  if (!deviceId) return fail('device_id_required', 400);
  const result = await withState((state) => {
    try {
      return {
        command: issueTerminalCommand(state, {
          deviceId,
          command,
          requestedBy: 'dashboard',
        }),
      };
    } catch (error) {
      return { error: error.message || 'issue_failed', status: 400 };
    }
  });
  if (result.error) return fail(result.error, result.status || 400);
  return json(result);
}
