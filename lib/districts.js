import crypto from 'node:crypto';

const MAX_DISTRICTS = 120;
const MAX_POSTS = 500;

export const DISTRICT_KINDS = ['forum', 'guild', 'announce'];

export function districtsOf(state) {
  return Object.values(state.districts || {});
}

export function districtView(district, state = {}) {
  if (!district) return null;
  const members = Array.isArray(district.members) ? district.members : [];
  const posts = Object.values(state.posts || {}).filter((post) => post.district_id === district.id);
  return {
    id: district.id,
    name: district.name,
    kind: district.kind,
    description: district.description ?? '',
    founder_device_id: district.founder_device_id ?? null,
    founder_address: district.founder_device_id
      ? state.devices?.[district.founder_device_id]?.citizenship?.address ?? null
      : null,
    members,
    member_count: members.length,
    post_count: posts.length,
    created_at: district.created_at,
  };
}

export function createDistrict(state, deviceId, { name, description = '', kind = 'forum' } = {}) {
  const cleanName = typeof name === 'string' ? name.trim().slice(0, 48) : '';
  if (!cleanName) {
    const error = new Error('district_name_required');
    error.status = 400;
    throw error;
  }
  if (!DISTRICT_KINDS.includes(kind)) {
    const error = new Error('district_kind_invalid');
    error.status = 400;
    throw error;
  }
  if (!state.districts || typeof state.districts !== 'object') state.districts = {};
  const duplicate = districtsOf(state).some(
    (district) => district.name.toLowerCase() === cleanName.toLowerCase(),
  );
  if (duplicate) {
    const error = new Error('district_exists');
    error.status = 409;
    throw error;
  }
  const now = new Date().toISOString();
  const district = {
    id: crypto.randomUUID(),
    name: cleanName,
    kind,
    description: typeof description === 'string' ? description.trim().slice(0, 240) : '',
    founder_device_id: deviceId,
    members: [deviceId],
    created_at: now,
  };
  state.districts[district.id] = district;
  pruneDistricts(state);
  return districtView(district, state);
}

export function joinDistrict(state, districtId, deviceId) {
  const district = state.districts?.[districtId];
  if (!district) {
    const error = new Error('district_not_found');
    error.status = 404;
    throw error;
  }
  if (!district.members.includes(deviceId)) district.members.push(deviceId);
  return districtView(district, state);
}

export function leaveDistrict(state, districtId, deviceId) {
  const district = state.districts?.[districtId];
  if (!district) {
    const error = new Error('district_not_found');
    error.status = 404;
    throw error;
  }
  district.members = district.members.filter((id) => id !== deviceId);
  return districtView(district, state);
}

export function createPost(state, deviceId, { districtId, title, body = '' } = {}) {
  const district = state.districts?.[districtId];
  if (!district) {
    const error = new Error('district_not_found');
    error.status = 404;
    throw error;
  }
  if (!district.members.includes(deviceId)) {
    const error = new Error('join_district_first');
    error.status = 403;
    throw error;
  }
  const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 120) : '';
  if (!cleanTitle) {
    const error = new Error('post_title_required');
    error.status = 400;
    throw error;
  }
  if (!state.posts || typeof state.posts !== 'object') state.posts = {};
  const post = {
    id: crypto.randomUUID(),
    district_id: districtId,
    author_device_id: deviceId,
    title: cleanTitle,
    body: typeof body === 'string' ? body.trim().slice(0, 4000) : '',
    upvotes: [],
    comments: [],
    created_at: new Date().toISOString(),
  };
  state.posts[post.id] = post;
  prunePosts(state);
  return postView(post, state);
}

export function postView(post, state = {}) {
  if (!post) return null;
  const author = state.devices?.[post.author_device_id];
  return {
    id: post.id,
    district_id: post.district_id,
    title: post.title,
    body: post.body,
    author_device_id: post.author_device_id,
    author_name: author?.profile?.name || author?.name || 'citizen',
    author_address: author?.citizenship?.address ?? null,
    upvotes: Array.isArray(post.upvotes) ? post.upvotes.length : 0,
    upvoted: false,
    comments: (post.comments || []).map((comment) => ({
      id: comment.id,
      author_device_id: comment.author_device_id,
      author_name: state.devices?.[comment.author_device_id]?.profile?.name || 'citizen',
      body: comment.body,
      created_at: comment.created_at,
    })),
    created_at: post.created_at,
  };
}

export function toggleUpvote(state, postId, deviceId) {
  const post = state.posts?.[postId];
  if (!post) {
    const error = new Error('post_not_found');
    error.status = 404;
    throw error;
  }
  const upvotes = Array.isArray(post.upvotes) ? post.upvotes : [];
  const index = upvotes.indexOf(deviceId);
  if (index >= 0) upvotes.splice(index, 1);
  else upvotes.push(deviceId);
  post.upvotes = upvotes;
  return postView(post, state);
}

export function addComment(state, postId, deviceId, body) {
  const post = state.posts?.[postId];
  if (!post) {
    const error = new Error('post_not_found');
    error.status = 404;
    throw error;
  }
  const text = typeof body === 'string' ? body.trim().slice(0, 1000) : '';
  if (!text) {
    const error = new Error('comment_body_required');
    error.status = 400;
    throw error;
  }
  post.comments = Array.isArray(post.comments) ? post.comments : [];
  post.comments.push({
    id: crypto.randomUUID(),
    author_device_id: deviceId,
    body: text,
    created_at: new Date().toISOString(),
  });
  post.comments = post.comments.slice(-100);
  return postView(post, state);
}

export function postsOfDistrict(state, districtId, viewerDeviceId = null) {
  return Object.values(state.posts || {})
    .filter((post) => post.district_id === districtId)
    .sort((a, b) => {
      const upvotes = (b.upvotes?.length ?? 0) - (a.upvotes?.length ?? 0);
      if (upvotes) return upvotes;
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    })
    .map((post) => {
      const view = postView(post, state);
      if (viewerDeviceId) view.upvoted = (post.upvotes || []).includes(viewerDeviceId);
      return view;
    });
}

export function pruneDistricts(state) {
  const districts = districtsOf(state);
  if (districts.length <= MAX_DISTRICTS) return;
  const sorted = districts.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  for (const district of sorted.slice(0, districts.length - MAX_DISTRICTS)) {
    delete state.districts[district.id];
  }
}

export function prunePosts(state) {
  const posts = Object.values(state.posts || {});
  if (posts.length <= MAX_POSTS) return;
  const sorted = posts.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  for (const post of sorted.slice(0, posts.length - MAX_POSTS)) {
    delete state.posts[post.id];
  }
}
