import { isAdminRequest } from './admin.js';
import { authenticateDevice, bearerToken } from './auth.js';

export function resolveActor(state, request, { deviceId = null } = {}) {
  const cleanId = typeof deviceId === 'string' ? deviceId.trim() : '';
  if (cleanId && state.devices[cleanId] && bearerToken(request)) {
    const auth = authenticateDevice(state, request, cleanId);
    if (!auth.error) return { device: auth.device, isAdmin: false };
  }
  if (isAdminRequest(request)) {
    return {
      device: cleanId && state.devices[cleanId] ? state.devices[cleanId] : null,
      isAdmin: true,
    };
  }
  if (cleanId) {
    const auth = authenticateDevice(state, request, cleanId);
    if (auth.error) return auth;
    return { device: auth.device, isAdmin: false };
  }
  return { error: 'device_id_required', status: 400 };
}
