import { withState } from '../../../../../lib/store.js';
import { authenticateDevice } from '../../../../../lib/auth.js';
import { cleanString, fail, json, readJson } from '../../../../../lib/http.js';
import { completeTerminalCommand } from '../../../../../lib/terminal.js';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const body = await readJson(request);
  if (!body) return fail('invalid_json', 400);
  const deviceId = cleanString(body.device_id, 64);
  const commandId = cleanString(body.command_id, 64);
  if (!deviceId) return fail('device_id_required', 400);
  if (!commandId) return fail('command_id_required', 400);
  const output = typeof body.output === 'string' ? body.output : '';
  const result = await withState((state) => {
    const auth = authenticateDevice(state, request, deviceId);
    if (auth.error) return auth;
    try {
      const command = completeTerminalCommand(state, deviceId, {
        commandId,
        status: body.status === 'failed' ? 'failed' : 'completed',
        output,
        exitCode: body.exit_code,
        error: typeof body.error === 'string' ? body.error : null,
      });
      return { command };
    } catch (error) {
      return { error: error.message || 'terminal_result_failed', status: 400 };
    }
  });
  if (result.error) return fail(result.error, result.status || 400);
  return json(result);
}
