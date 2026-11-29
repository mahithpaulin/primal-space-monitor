import { withStateRead } from '../../../../../lib/store.js';
import { adminGateResponse, isAdminRequest } from '../../../../../lib/admin.js';
import { cancelJob } from '../../../../../lib/actions.js';
import { cleanString, fail, json, readJson } from '../../../../../lib/http.js';
import { jobView } from '../../../../../lib/jobs.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  if (!isAdminRequest(request)) {
    const gate = adminGateResponse();
    return fail(gate.error, gate.status);
  }
  const url = new URL(request.url);
  const jobId = cleanString(url.searchParams.get('job_id'), 64);
  if (!jobId) return fail('job_id_required', 400);
  const state = await withStateRead((current) => current);
  const job = state.jobs?.[jobId];
  if (!job) return fail('job_not_found', 404);
  return json({
    request: { kind: job.workload, fingerprint: job.request_fingerprint ?? null },
    job: jobView(job, state.tasks, state.devices),
  });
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
      const job = await cancelJob(jobId);
      return json({ job });
    } catch (error) {
      return fail(error.message || 'cancel_failed', 400);
    }
  }
  const { issueFanoutJob } = await import('../../../../../lib/actions.js');
  try {
    const outcome = await issueFanoutJob({
      input: body.input,
      kind: body.kind || 'auto',
      createdBy: 'dashboard',
    });
    return json(outcome);
  } catch (error) {
    const message = error.message || 'fanout_failed';
    const status = message.includes('no_eligible_nodes') ? 409 : 400;
    return fail(message, status);
  }
}
