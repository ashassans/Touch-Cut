import type { TtsVoiceName } from '../types/editor';
import { safeParseJsonResponse } from '../utils/stockCatalog';

export interface TtsNarrateResponse {
  audioBase64: string;
  mimeType: string;
  voiceName: TtsVoiceName;
  style: string;
}

export function base64ToAudioBlob(audioBase64: string, mimeType = 'audio/wav'): Blob {
  const clean = audioBase64.replace(/^data:audio\/[a-z0-9.+-]+;base64,/i, '').trim();
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/wav' });
}

export async function requestTtsNarration(params: {
  text: string;
  voiceName: TtsVoiceName;
  style: string;
}): Promise<TtsNarrateResponse> {
  const res = await fetch('/api/tts/narrate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const data = await safeParseJsonResponse<Partial<TtsNarrateResponse> & { error?: string }>(res);
  if (!data) {
    throw new Error(`AI Narrator service is unavailable (${res.status})`);
  }
  if (!res.ok) {
    throw new Error(data.error || `AI Narrator request failed (${res.status})`);
  }
  if (!data.audioBase64) {
    throw new Error('AI Narrator returned an empty audio payload.');
  }

  return {
    audioBase64: data.audioBase64,
    mimeType: data.mimeType || 'audio/wav',
    voiceName: (data.voiceName || params.voiceName) as TtsVoiceName,
    style: data.style || params.style,
  };
}
