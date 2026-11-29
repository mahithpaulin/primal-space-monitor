export function connectionGraph(state) {
  const edges = new Map();
  const link = (a, b, weight) => {
    if (!a || !b || a === b) return;
    const key = [a, b].sort();
    const id = `${key[0]}::${key[1]}`;
    const current = edges.get(id) || { a: key[0], b: key[1], weight: 0 };
    current.weight += weight;
    edges.set(id, current);
  };

  for (const group of Object.values(state.groups || {})) {
    const members = Array.isArray(group.members) ? group.members : [];
    for (let i = 0; i < members.length; i += 1) {
      for (let j = i + 1; j < members.length; j += 1) {
        link(members[i], members[j], 2);
      }
    }
  }

  for (const message of Object.values(state.messages || {})) {
    const from = message.from_device_id ?? message.from;
    const to = message.to_device_id ?? message.to;
    if (from && to && !String(to).startsWith('operator')) link(from, to, 1);
  }

  for (const district of Object.values(state.districts || {})) {
    const members = Array.isArray(district.members) ? district.members : [];
    for (let i = 0; i < members.length; i += 1) {
      for (let j = i + 1; j < members.length; j += 1) {
        link(members[i], members[j], 3);
      }
    }
  }

  for (const task of Object.values(state.tasks || {})) {
    if (!task.claimed_by || !task.device_id) continue;
    link(task.device_id, task.claimed_by, 1);
  }

  return edges;
}

export function neighbourhood(state, { limit = 60, viewerDeviceId = null } = {}) {
  const edges = connectionGraph(state);
  const degree = new Map();
  const neighbours = new Map();
  for (const edge of edges.values()) {
    degree.set(edge.a, (degree.get(edge.a) || 0) + edge.weight);
    degree.set(edge.b, (degree.get(edge.b) || 0) + edge.weight);
    if (!neighbours.has(edge.a)) neighbours.set(edge.a, new Set());
    if (!neighbours.has(edge.b)) neighbours.set(edge.b, new Set());
    neighbours.get(edge.a).add(edge.b);
    neighbours.get(edge.b).add(edge.a);
  }

  const citizens = Object.values(state.devices || {})
    .filter((device) => device.citizenship?.state === 'certified')
    .map((device) => {
      const connections = [...(neighbours.get(device.id) || [])]
        .map((id) => ({
          device_id: id,
          address: state.devices?.[id]?.citizenship?.address ?? null,
          name: state.devices?.[id]?.profile?.name || state.devices?.[id]?.name || 'citizen',
        }))
        .sort((a, b) => String(a.address || '').localeCompare(String(b.address || '')));
      return {
        device_id: device.id,
        address: device.citizenship?.address ?? null,
        name: device.profile?.name || device.name || 'citizen',
        status: device.last_heartbeat ? 'connected' : 'offline',
        compute_units: device.citizenship?.capability?.compute_units ?? null,
        balance: Number(device.credits?.balance ?? 0),
        connections: connections.length,
        connection_weight: degree.get(device.id) || 0,
        connected_to: connections.slice(0, 12),
        districts: Object.values(state.districts || {})
          .filter((district) => (district.members || []).includes(device.id))
          .map((district) => ({ id: district.id, name: district.name, kind: district.kind })),
      };
    });

  const ranked = citizens.sort((a, b) => {
    const weight = b.connection_weight - a.connection_weight;
    if (weight) return weight;
    const connections = b.connections - a.connections;
    if (connections) return connections;
    return String(a.address || '').localeCompare(String(b.address || ''));
  });

  return {
    viewer: viewerDeviceId
      ? {
          device_id: viewerDeviceId,
          address: state.devices?.[viewerDeviceId]?.citizenship?.address ?? null,
        }
      : null,
    citizens: ranked.slice(0, Math.max(1, limit)),
  };
}
