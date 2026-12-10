import type { IncomingMessage, ServerResponse } from 'node:http';

interface VercelNodeRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelNodeResponse extends ServerResponse {
  status(code: number): VercelNodeResponse;
  json(data: unknown): void;
}

export default function handler(_req: VercelNodeRequest, res: VercelNodeResponse) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ ok: true, service: 'touch-cut' });
}
