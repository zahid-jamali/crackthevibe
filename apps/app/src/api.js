/** @param {string} action Auth endpoint suffix. @param {object} [body] JSON request body. @param {AbortSignal} [signal] */
export async function requestAuth(action, body, signal) {
  const response = await fetch(`/api/auth/${action}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });

  if (action === 'get-session' && response.status === 401) return null;
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error?.message ?? 'The account service is unavailable. Try again in a moment.');
  return result;
}

/** @param {string} path @param {{signal?: AbortSignal, data?: object}} [options] */
export async function requestJson(path, { signal, data } = {}) {
  const response = await fetch(path, {
    signal,
    ...(data && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.error?.message ?? (response.status === 413 ? 'This submission is too large.' : 'Request failed. Try again.'));
    error.status = response.status;
    throw error;
  }
  return result;
}
