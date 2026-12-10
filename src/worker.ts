import {
  cfHandleNarrateTts,
  cfHandlePixabayStream,
  cfHandlePixabayVideos,
  cfHandleTranscribeCaptions,
  type CfEnv,
} from './server/cfHandlers';

interface WorkerEnv extends CfEnv {
  ASSETS?: { fetch(request: Request): Promise<Response> };
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/api/health') {
      return new Response(
        JSON.stringify({ ok: true, service: 'touch-cut', runtime: 'cloudflare-workers' }),
        {
          status: 200,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
          },
        }
      );
    }

    if (pathname === '/api/pixabay/videos') {
      return cfHandlePixabayVideos(request, env);
    }

    if (pathname === '/api/pixabay/stream') {
      return cfHandlePixabayStream(request);
    }

    if (pathname === '/api/captions/transcribe') {
      return cfHandleTranscribeCaptions(request, env);
    }

    if (pathname === '/api/tts/narrate') {
      return cfHandleNarrateTts(request, env);
    }

    if (pathname.startsWith('/api/')) {
      return new Response(JSON.stringify({ error: 'API endpoint not found' }), {
        status: 404,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not found', { status: 404 });
  },
};
