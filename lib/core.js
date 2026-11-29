import crypto from 'node:crypto';

export const MAX_INPUT = 4000;
export const KINDS = ['auto', 'shell', 'python', 'http'];

export function detectKind(input) {
  const text = String(input || '').trim();
  if (!text) return null;
  if (/^https?:\/\/\S+$/i.test(text)) return 'http';
  if (/^python:/.test(text) || /^def\s+main\s*\(/m.test(text)) return 'python';
  return 'shell';
}

export function compileRequest({ input, kind = 'auto' }) {
  const text = typeof input === 'string' ? input.trim() : '';
  if (!text) throw new Error('request_required');
  if (text.length > MAX_INPUT) throw new Error('request_too_long');
  const resolved = kind === 'auto' ? detectKind(text) : kind;
  if (!KINDS.includes(resolved) || resolved === 'auto') throw new Error('unsupported_kind');
  let params;
  if (resolved === 'http') {
    params = { method: 'GET', url: text };
  } else if (resolved === 'python') {
    const code = text.startsWith('python:') ? text.slice('python:'.length).trim() : text;
    if (!code) throw new Error('python_code_required');
    params = { code };
  } else {
    params = { command: text };
  }
  const fingerprint = crypto
    .createHash('sha256')
    .update(JSON.stringify({ kind: resolved, params }))
    .digest('hex')
    .slice(0, 16);
  return { kind: resolved, params, fingerprint, input: text };
}

export function requestView(request) {
  return {
    kind: request.kind,
    fingerprint: request.fingerprint,
    params: request.params,
  };
}
