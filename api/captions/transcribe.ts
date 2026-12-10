import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleTranscribeCaptions } from '../../src/server/apiHandlers';

interface VercelNodeRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelNodeResponse extends ServerResponse {
  status(code: number): VercelNodeResponse;
  json(data: unknown): void;
}

async function readJsonBody(req: VercelNodeRequest): Promise<unknown> {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(req: VercelNodeRequest, res: VercelNodeResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = await readJsonBody(req);
    const result = await handleTranscribeCaptions(body);
    return res.status(result.status).json(result.body);
  } catch {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
}
