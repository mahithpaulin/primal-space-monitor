export function planFanout({ devices = [], params = {}, fingerprint = null }) {
  const list = Array.isArray(devices) ? devices.filter(Boolean) : [];
  const shardCount = list.length;
  const shards = list.map((device, index) => ({
    index,
    device_id: device.id,
    device_name: device.name ?? null,
    params: { ...params, shard_index: index, shard_count: shardCount },
  }));
  return { shard_count: shardCount, fingerprint, shards };
}
