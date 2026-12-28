import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

/** @param {{key: string, model: string, response: string}} settings Sandbox fixture settings. */
export function createMockLlm({ key, model, response }) {
  if (!key || !model || typeof response !== 'string' || !response.length || response.length > 8000) {
    throw new Error('Invalid mock LLM configuration');
  }
  return createServer({ requestTimeout: 5_000, headersTimeout: 4_000, connectionsCheckingInterval: 1_000 }, async (req, res) => {
    if (req.method === 'GET' && req.url === '/healthz') return send(res, 200, { ready: true });
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      return send(res, 404, { error: { message: 'Unknown mock endpoint' } });
    }
    if (req.headers.authorization !== `Bearer ${key}`) {
      return send(res, 401, { error: { message: 'Mock credentials required' } });
    }
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return send(res, 415, { error: { message: 'Send JSON' } });
    }
    let size = 0;
    try {
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > 64_000) {
          req.resume();
          res.setHeader('Connection', 'close');
          return send(res, 413, { error: { message: 'Mock request is too large' } });
        }
      }
      send(res, 200, {
        id: 'chatcmpl-crackthevibe-mock',
        object: 'chat.completion',
        created: 0,
        model,
        choices: [{ index: 0, message: { role: 'assistant', content: response }, finish_reason: 'stop' }],
      });
    } catch {
      res.destroy();
    }
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  createMockLlm({
    key: process.env.MOCK_LLM_KEY, model: process.env.MOCK_LLM_MODEL, response: process.env.MOCK_LLM_RESPONSE,
  }).listen(8000, '0.0.0.0');
}
