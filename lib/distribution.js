export const PREFERRED_WAIT_MS = 45000;

const MAX_CORES = 16;
const MAX_RAM_MB = 16384;
const FAILURE_WINDOW_MS = 10 * 60 * 1000;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value) {
  return Math.round(value * 100) / 100;
}

export function activeTaskCounts(tasks = {}) {
  const counts = new Map();
  for (const task of Object.values(tasks || {})) {
    if (!['pending', 'claimed', 'executing'].includes(task.status)) continue;
    const ids = new Set();
    if (task.device_id) ids.add(task.device_id);
    if (task.status === 'pending' && task.preferred_device_id) ids.add(task.preferred_device_id);
    for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
}

export function recentFailureCounts(tasks = {}, now = Date.now(), windowMs = FAILURE_WINDOW_MS) {
  const counts = new Map();
  for (const task of Object.values(tasks || {})) {
    if (task.status !== 'failed' || !task.device_id) continue;
    const finished = Date.parse(task.completed_at || task.updated_at || '');
    if (!Number.isFinite(finished) || now - finished > windowMs) continue;
    counts.set(task.device_id, (counts.get(task.device_id) || 0) + 1);
  }
  return counts;
}

export function deviceCapacity(device, { load = 0, failures = 0 } = {}) {
  const metrics = device?.metrics || {};
  const cores = clamp(Number(device?.cpu_cores) || 1, 1, MAX_CORES);
  const ram = clamp(Number(metrics.ram_available_mb) || 0, 0, MAX_RAM_MB);
  const battery = clamp(Number(metrics.battery_pct) || 0, 0, 100);
  const charging = metrics.charging === true;
  const wifi = metrics.network_type === 'wifi';
  const capacity =
    1 +
    Math.sqrt(cores) * 0.8 +
    Math.sqrt(ram / 512) * 0.6 +
    (charging ? 0.8 : 0) +
    (wifi ? 0.5 : 0) +
    battery / 200 -
    Math.min(load, 12) * 0.9 -
    Math.min(failures, 4) * 1.2;
  return Math.max(0.1, capacity);
}

export function planShardAssignments({ devices = [], tasks = {}, shardCount = 0, now = Date.now() }) {
  if (!Array.isArray(devices) || !devices.length || shardCount <= 0) return [];
  const counts = activeTaskCounts(tasks);
  const failures = recentFailureCounts(tasks, now);
  const ranked = devices
    .map((device) => {
      const load = counts.get(device.id) || 0;
      const failureCount = failures.get(device.id) || 0;
      return {
        device,
        load,
        failures: failureCount,
        capacity: deviceCapacity(device, { load, failures: failureCount }),
      };
    })
    .sort((a, b) => {
      const capacityDifference = b.capacity - a.capacity;
      if (capacityDifference) return capacityDifference;
      return String(a.device.name || a.device.id).localeCompare(String(b.device.name || b.device.id));
    });

  const assignedCounts = new Map(ranked.map((entry) => [entry.device.id, entry.load]));
  const plan = [];
  for (let index = 0; index < shardCount; index += 1) {
    let best = null;
    for (const entry of ranked) {
      const current = assignedCounts.get(entry.device.id) || 0;
      const projected = (current + 1) / entry.capacity;
      if (!best || projected < best.projected) best = { entry, projected };
    }
    if (!best) break;
    assignedCounts.set(best.entry.device.id, (assignedCounts.get(best.entry.device.id) || 0) + 1);
    plan.push({
      device_id: best.entry.device.id,
      capacity: round(best.entry.capacity),
      projected: round(best.projected),
      load: assignedCounts.get(best.entry.device.id),
    });
  }
  return plan;
}

export function preferredAssignmentReady(task, now = Date.now()) {
  if (!task || !task.preferred_device_id) return true;
  const assigned = Date.parse(task.assigned_at || task.created_at || '');
  if (!Number.isFinite(assigned)) return true;
  return now - assigned >= PREFERRED_WAIT_MS;
}
