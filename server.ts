import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  handleNarrateTts,
  handleSearchPixabayVideos,
  handleTranscribeCaptions,
  isAllowedMediaHost,
} from './src/server/apiHandlers';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'touch-cut' });
  });

  app.post('/api/captions/transcribe', async (req, res) => {
    const result = await handleTranscribeCaptions(req.body);
    return res.status(result.status).json(result.body);
  });

  app.post('/api/tts/narrate', async (req, res) => {
    const result = await handleNarrateTts(req.body);
    return res.status(result.status).json(result.body);
  });

  app.get('/api/pixabay/videos', async (req, res) => {
    const query = String(req.query.q || '');
    const category = String(req.query.category || 'all');
    const perPage = Number(req.query.per_page) || 16;
    const result = await handleSearchPixabayVideos(query, category, perPage);
    return res.status(result.status).json(result.body);
  });

  app.get('/api/pixabay/stream', async (req, res) => {
    const rawUrl = String(req.query.url || '');
    if (!rawUrl) {
      return res.status(400).json({ error: 'Missing url parameter' });
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return res.status(400).json({ error: 'Invalid url parameter' });
    }

    if (parsed.protocol !== 'https:' || !isAllowedMediaHost(parsed)) {
      return res.status(403).json({ error: 'Host not permitted' });
    }

    try {
      const headers: Record<string, string> = {
        'User-Agent': 'TouchCutVideoEditor/1.0 (https://touchcut.app)',
      };
      if (req.headers.range) {
        headers.Range = req.headers.range;
      }

      const upstream = await fetch(parsed.toString(), { headers });
      res.status(upstream.status);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=86400');

      const forwardHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges'];
      for (const name of forwardHeaders) {
        const val = upstream.headers.get(name);
        if (val) res.setHeader(name, val);
      }

      if (!upstream.body) {
        return res.end();
      }

      const reader = upstream.body.getReader();
      const pump = async () => {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            res.end();
            break;
          }
          if (!res.write(Buffer.from(value))) {
            await new Promise<void>((resolve) => res.once('drain', resolve));
          }
        }
      };
      await pump();
    } catch (err) {
      console.error('Pixabay stream proxy error:', err);
      if (!res.headersSent) {
        res.status(502).json({ error: 'Failed to proxy media stream' });
      } else {
        res.end();
      }
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*path}', (_req, res) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Touch Cut server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Touch Cut server:', err);
  process.exit(1);
});
