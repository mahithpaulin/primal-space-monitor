import { withStateRead } from '../../../../lib/store.js';
import { adminGateResponse, isAdminRequest } from '../../../../lib/admin.js';
import { fail, json } from '../../../../lib/http.js';
import { ledgerSummary } from '../../../../lib/ledger.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  if (!isAdminRequest(request)) {
    const gate = adminGateResponse();
    return fail(gate.error, gate.status);
  }
  const state = await withStateRead((current) => current);
  return json({ treasury: ledgerSummary(state, state.devices) });
}
