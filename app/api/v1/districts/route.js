import { withState } from '../../../../lib/store.js';
import { resolveActor } from '../../../../lib/cityauth.js';
import { cleanString, fail, json, readJson } from '../../../../lib/http.js';
import {
  addComment,
  createDistrict,
  createPost,
  districtView,
  districtsOf,
  joinDistrict,
  leaveDistrict,
  postsOfDistrict,
  toggleUpvote,
} from '../../../../lib/districts.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const url = new URL(request.url);
  const deviceId = cleanString(url.searchParams.get('device_id'), 64);
  const districtId = cleanString(url.searchParams.get('district_id'), 64);
  const result = await withState((state) => {
    const actor = resolveActor(state, request, { deviceId });
    if (actor.error) return actor;
    if (districtId) {
      const district = state.districts?.[districtId];
      if (!district) return { error: 'district_not_found', status: 404 };
      return {
        district: districtView(district, state),
        posts: postsOfDistrict(state, districtId, actor.isAdmin ? null : actor.device.id),
      };
    }
    return {
      districts: districtsOf(state)
        .map((district) => districtView(district, state))
        .sort((a, b) => b.member_count - a.member_count || a.name.localeCompare(b.name)),
    };
  });
  if (result.error) return fail(result.error, result.status || 400);
  return json(result);
}

export async function POST(request) {
  const body = await readJson(request);
  if (!body) return fail('invalid_json', 400);
  const action = body.action || 'create';
  const result = await withState((state) => {
    const actor = resolveActor(state, request, { deviceId: cleanString(body.device_id, 64) });
    if (actor.error) return actor;
    if (!actor.device) return { error: 'device_id_required', status: 400 };
    const deviceId = actor.device.id;
    try {
      if (action === 'create') {
        return { district: createDistrict(state, deviceId, body) };
      }
      const districtId = cleanString(body.district_id, 64);
      if (!districtId) return { error: 'district_id_required', status: 400 };
      if (action === 'join') return { district: joinDistrict(state, districtId, deviceId) };
      if (action === 'leave') return { district: leaveDistrict(state, districtId, deviceId) };
      if (action === 'post') return { post: createPost(state, deviceId, { ...body, districtId }) };
      if (action === 'upvote') return { post: toggleUpvote(state, cleanString(body.post_id, 64), deviceId) };
      if (action === 'comment') {
        return { post: addComment(state, cleanString(body.post_id, 64), deviceId, body.body) };
      }
      return { error: 'unknown_action', status: 400 };
    } catch (error) {
      return { error: error.message || 'district_action_failed', status: error.status || 400 };
    }
  });
  if (result.error) return fail(result.error, result.status || 400);
  return json(result);
}
