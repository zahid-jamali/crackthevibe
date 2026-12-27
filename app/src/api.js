/** @param {string} action Auth endpoint suffix. @param {object} [body] JSON request body. @param {AbortSignal} [signal] */
export async function requestAuth(action, body, signal) {
  const response = await fetch(`/api/auth/${action}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });

  if (action === 'get-session' && response.status === 401) return null;
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message ?? 'Try again in a moment.');
  return result.user ?? null;
}
