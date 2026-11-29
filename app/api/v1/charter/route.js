import { charterView } from '../../../../lib/charter.js';
import { json } from '../../../../lib/http.js';

export const dynamic = 'force-dynamic';

export async function GET() {
  return json(charterView());
}
