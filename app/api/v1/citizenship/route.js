import { withState } from '../../../../lib/store.js';
import { authenticateDevice } from '../../../../lib/auth.js';
import { cleanString, fail, json, readJson } from '../../../../lib/http.js';
import { applyForCitizenship, citizenView, withdrawCitizenship } from '../../../../lib/citizenship.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const url = new URL(request.url);
  const deviceId = cleanString(url.searchParams.get('device_id'), 64);
  if (!deviceId) return fail('device_id_required', 400);
  const result = await withState((state) => {
    const auth = authenticateDevice(state, request, deviceId);
    if (auth.error) return auth;
    return { citizenship: citizenView(state, auth.device) };
  });
  if (result.error) return fail(result.error, result.status || 400);
  return json(result);
}

export async function POST(request) {
  const body = await readJson(request);
  if (!body) return fail('invalid_json', 400);
  const deviceId = cleanString(body.device_id, 64);
  if (!deviceId) return fail('device_id_required', 400);
  const result = await withState((state) => {
    const auth = authenticateDevice(state, request, deviceId);
    if (auth.error) return auth;
    if (body.action === 'withdraw') {
      return { citizenship: withdrawCitizenship(state, auth.device) };
    }
    try {
      const citizenship = applyForCitizenship(state, auth.device, {
        accepted: body.accepted === true,
        termsVersion: cleanString(body.terms_version, 32),
      });
      return { citizenship, device_id: auth.device.id };
    } catch (error) {
      return { error: error.message || 'citizenship_failed', status: error.status || 400 };
    }
  });
  if (result.error) return fail(result.error, result.status || 400);
  return json(result);
}
