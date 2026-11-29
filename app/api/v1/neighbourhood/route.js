import { withState } from '../../../../lib/store.js';
import { authenticateDevice } from '../../../../lib/auth.js';
import { cleanString, fail, json, readJson } from '../../../../lib/http.js';
import { neighbourhood } from '../../../../lib/graph.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const url = new URL(request.url);
  const deviceId = cleanString(url.searchParams.get('device_id'), 64);
  if (!deviceId) return fail('device_id_required', 400);
  const limit = Math.min(120, Math.max(1, Number(url.searchParams.get('limit')) || 60));
  const result = await withState((state) => {
    const auth = authenticateDevice(state, request, deviceId);
    if (auth.error) return auth;
    return neighbourhood(state, { limit, viewerDeviceId: deviceId });
  });
  if (result.error) return fail(result.error, result.status || 400);
  return json(result);
}
