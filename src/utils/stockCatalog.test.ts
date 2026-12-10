import assert from 'node:assert/strict';
import test from 'node:test';
import { safeParseJsonResponse, searchCuratedStockCatalog } from './stockCatalog.ts';

test('safeParseJsonResponse returns null for HTML responses instead of throwing SyntaxError', async () => {
  const htmlResp = new Response('<!doctype html><html><body>Fallback</body></html>', {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });
  const parsed = await safeParseJsonResponse<{ hits: unknown[] }>(htmlResp);
  assert.equal(parsed, null);
});

test('safeParseJsonResponse parses valid JSON payloads cleanly', async () => {
  const jsonResp = new Response(JSON.stringify({ hits: [{ id: 'px-101' }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  const parsed = await safeParseJsonResponse<{ hits: Array<{ id: string }> }>(jsonResp);
  assert.deepEqual(parsed, { hits: [{ id: 'px-101' }] });
});

test('searchCuratedStockCatalog returns people clips and gracefully falls back for unknown search terms', () => {
  const peopleHits = searchCuratedStockCatalog('nabab siraj', 'people', 12);
  assert.ok(peopleHits.length >= 2);
  assert.ok(peopleHits.every((h) => h.kind === 'procedural' && Boolean(h.sceneId)));
});
