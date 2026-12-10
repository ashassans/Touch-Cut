import assert from 'node:assert/strict';
import test from 'node:test';
import { safeParseJsonResponse } from './stockCatalog.ts';

test('safeParseJsonResponse returns null for HTML responses instead of throwing SyntaxError', async () => {
  const htmlResp = new Response('<!doctype html><html><body>Fallback</body></html>', {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
  const parsed = await safeParseJsonResponse<{ hits: unknown[] }>(htmlResp);
  assert.equal(parsed, null);
});

test('safeParseJsonResponse parses valid JSON payloads cleanly', async () => {
  const jsonResp = new Response(JSON.stringify({ hits: [{ id: 'pixabay-101' }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  const parsed = await safeParseJsonResponse<{ hits: Array<{ id: string }> }>(jsonResp);
  assert.deepEqual(parsed, { hits: [{ id: 'pixabay-101' }] });
});

test('safeParseJsonResponse returns null for empty or malformed bodies', async () => {
  const emptyResp = new Response('', {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  assert.equal(await safeParseJsonResponse(emptyResp), null);

  const noContentResp = new Response(null, { status: 204 });
  assert.equal(await safeParseJsonResponse(noContentResp), null);

  const badJsonResp = new Response('{not-json', {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  assert.equal(await safeParseJsonResponse(badJsonResp), null);
});
