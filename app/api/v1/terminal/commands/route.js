import { withState } from '../../../../../lib/store.js';
import { authenticateDevice } from '../../../../../lib/auth.js';
import { cleanString, fail, json } from '../../../../../lib/http.js';
import { pendingTerminalCommands } from '../../../../../lib/terminal.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const url = new URL(request.url);
  const deviceId = cleanString(url.searchParams.get('device_id'), 64);
  if (!deviceId) return fail('device_id_required', 400);
  const result = await withState((state) => {
    const auth = authenticateDevice(state, request, deviceId);
    if (auth.error) return auth;
    if (auth.device.terminal?.enabled !== true) return { error: 'terminal_disabled', status: 403 };
    return { commands: pendingTerminalCommands(state, deviceId) };
  });
  if (result.error) return fail(result.error, result.status || 400);
  return json(result);
}
