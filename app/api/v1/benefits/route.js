import { withState } from '../../../../lib/store.js';
import { authenticateDevice } from '../../../../lib/auth.js';
import { benefitCatalog, redeemBenefit, redeemedBenefits } from '../../../../lib/benefits.js';
import { cleanString, fail, json, readJson } from '../../../../lib/http.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const url = new URL(request.url);
  const deviceId = cleanString(url.searchParams.get('device_id'), 64);
  if (!deviceId) return fail('device_id_required', 400);
  const result = await withState((state) => {
    const auth = authenticateDevice(state, request, deviceId);
    if (auth.error) return auth;
    return {
      benefits: benefitCatalog(),
      redeemed: redeemedBenefits(auth.device),
      balance: Number(auth.device.credits?.balance ?? 0),
    };
  });
  if (result.error) return fail(result.error, result.status || 400);
  return json(result);
}

export async function POST(request) {
  const body = await readJson(request);
  if (!body) return fail('invalid_json', 400);
  const deviceId = cleanString(body.device_id, 64);
  const benefitId = cleanString(body.benefit_id, 64);
  if (!deviceId) return fail('device_id_required', 400);
  if (!benefitId) return fail('benefit_id_required', 400);
  const result = await withState((state) => {
    const auth = authenticateDevice(state, request, deviceId);
    if (auth.error) return auth;
    try {
      const record = redeemBenefit(state, auth.device, benefitId);
      return { record, balance: Number(auth.device.credits?.balance ?? 0) };
    } catch (error) {
      return { error: error.message || 'redeem_failed', status: error.status || 400 };
    }
  });
  if (result.error) return fail(result.error, result.status || 400);
  return json(result);
}
