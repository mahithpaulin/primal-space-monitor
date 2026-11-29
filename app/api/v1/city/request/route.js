import { withStateRead } from '../../../../../lib/store.js';
import { adminGateResponse, isAdminRequest } from '../../../../../lib/admin.js';
import { cancelJob, issueFanoutJob, issueTask } from '../../../../../lib/actions.js';
import { citizenView } from '../../../../../lib/citizenship.js';
import { cleanString, fail, json, readJson } from '../../../../../lib/http.js';
import { ledgerSummary } from '../../../../../lib/ledger.js';

export const dynamic = 'force-dynamic';

function citizenRow(state, device) {
  const citizenship = citizenView(state, device);
  return {
    device_id: device.id,
    name: device.name,
    address: citizenship.address,
    state: citizenship.state,
    compute_units: citizenship.compute_units,
    ram_mb: citizenship.ram_mb,
    cores: citizenship.cores,
    balance: Number(device.credits?.balance ?? 0),
    earned_total: Number(device.credits?.earned_total ?? 0),
    spent_total: Number(device.credits?.spent_total ?? 0),
    workloads: device.workloads || [],
    status: device.last_heartbeat ? 'connected' : 'offline',
  };
}

export async function GET(request) {
  if (!isAdminRequest(request)) {
    const gate = adminGateResponse();
    return fail(gate.error, gate.status);
  }
  const url = new URL(request.url);
  const view = cleanString(url.searchParams.get('view'), 24) || 'citizens';
  const state = await withStateRead((current) => current);
  if (view === 'ledger') {
    return json({ treasury: ledgerSummary(state, state.devices) });
  }
  const citizens = Object.values(state.devices)
    .map((device) => citizenRow(state, device))
    .sort((a, b) => String(a.address || '').localeCompare(String(b.address || '')));
  return json({ citizens });
}

export async function POST(request) {
  if (!isAdminRequest(request)) {
    const gate = adminGateResponse();
    return fail(gate.error, gate.status);
  }
  const body = await readJson(request);
  if (!body) return fail('invalid_json', 400);
  if (body.action === 'cancel') {
    const jobId = cleanString(body.job_id, 64);
    if (!jobId) return fail('job_id_required', 400);
    try {
      return json({ job: await cancelJob(jobId) });
    } catch (error) {
      return fail(error.message || 'cancel_failed', 400);
    }
  }
  const mode = body.mode || 'fanout';
  try {
    if (mode === 'single') {
      const deviceId = cleanString(body.device_id, 64);
      if (!deviceId) return fail('device_id_required', 400);
      const task = await issueTask({
        deviceId,
        workload: body.kind && body.kind !== 'auto' ? body.kind : 'shell',
        params: body.params || { command: body.input || '' },
        limits: { max_cpu_pct: 40, max_memory_mb: 256, deadline_seconds: 180 },
        createdBy: 'city',
      });
      return json({ request: { kind: task.workload, fingerprint: null }, job: null, task });
    }
    const outcome = await issueFanoutJob({
      input: body.input,
      kind: body.kind || 'auto',
      createdBy: 'city',
    });
    return json(outcome);
  } catch (error) {
    const message = error.message || 'city_request_failed';
    return fail(message, message.includes('no_eligible_nodes') ? 409 : 400);
  }
}
