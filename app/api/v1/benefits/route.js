import { withState } from '../../../../lib/store.js';
import { benefitCatalog, redeemBenefit, redeemedBenefits } from '../../../../lib/benefits.js';
import { resolveActor } from '../../../../lib/cityauth.js';
import { cleanString, fail, json, readJson } from '../../../../lib/http.js';

export const dynamic = 'force-dynamic';

function roster(state) {
  return Object.values(state.devices || {})
    .filter((device) => device.citizenship?.state === 'certified')
    .map((device) => ({
      device_id: device.id,
      name: device.profile?.name || device.name || 'citizen',
      address: device.citizenship?.address ?? null,
      balance: Number(device.credits?.balance ?? 0),
      redeemed: redeemedBenefits(device),
    }))
    .sort((a, b) => String(a.address || '').localeCompare(String(b.address || '')));
}

export async function GET(request) {
  const url = new URL(request.url);
  const deviceId = cleanString(url.searchParams.get('device_id'), 64);
  const result = await withState((state) => {
    const actor = resolveActor(state, request, { deviceId });
    if (actor.error) return actor;
    if (actor.isAdmin) {
      return { benefits: benefitCatalog(), citizens: roster(state) };
    }
    return {
      benefits: benefitCatalog(),
      redeemed: redeemedBenefits(actor.device),
      balance: Number(actor.device.credits?.balance ?? 0),
    };
  });
  if (result.error) return fail(result.error, result.status || 400);
  return json(result);
}

export async function POST(request) {
  const body = await readJson(request);
  if (!body) return fail('invalid_json', 400);
  const benefitId = cleanString(body.benefit_id, 64);
  if (!benefitId) return fail('benefit_id_required', 400);
  const result = await withState((state) => {
    const actor = resolveActor(state, request, { deviceId: cleanString(body.device_id, 64) });
    if (actor.error) return actor;
    if (!actor.device) return { error: 'device_id_required', status: 400 };
    try {
      const record = redeemBenefit(state, actor.device, benefitId);
      return {
        record,
        balance: Number(actor.device.credits?.balance ?? 0),
        citizen: {
          device_id: actor.device.id,
          address: actor.device.citizenship?.address ?? null,
        },
      };
    } catch (error) {
      return { error: error.message || 'redeem_failed', status: error.status || 400 };
    }
  });
  if (result.error) return fail(result.error, result.status || 400);
  return json(result);
}
