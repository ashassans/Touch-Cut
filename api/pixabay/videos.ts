import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleSearchPixabayVideos } from '../../src/server/apiHandlers';

interface VercelNodeRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
}

interface VercelNodeResponse extends ServerResponse {
  status(code: number): VercelNodeResponse;
  json(data: unknown): void;
}

export default async function handler(req: VercelNodeRequest, res: VercelNodeResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  const getParam = (key: string, fallback = '') => {
    const fromQuery = req.query?.[key];
    if (Array.isArray(fromQuery)) return fromQuery[0] ?? fallback;
    if (typeof fromQuery === 'string') return fromQuery;
    return parsedUrl.searchParams.get(key) ?? fallback;
  };

  const query = getParam('q', '');
  const category = getParam('category', 'all');
  const perPage = Number(getParam('per_page', '16')) || 16;

  const result = await handleSearchPixabayVideos(query, category, perPage);
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  return res.status(result.status).json(result.body);
}
