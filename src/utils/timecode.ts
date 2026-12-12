export function formatTimecode(seconds: number, includeTenths = true): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return includeTenths ? `${mm}:${ss}.${tenths}` : `${mm}:${ss}`;
}

export interface RulerTick {
  time: number;
  major: boolean;
  label: string;
}

export function generateRulerTicks(totalDuration: number, pixelsPerSecond: number): RulerTick[] {
  const step =
    pixelsPerSecond >= 90
      ? 0.5
      : pixelsPerSecond >= 45
        ? 1
        : pixelsPerSecond >= 20
          ? 2
          : 5;

  const majorEvery = step === 0.5 ? 2 : step === 1 ? 5 : step === 2 ? 5 : 2;
  const maxTime = Math.max(12, Math.ceil(totalDuration + 4));
  const ticks: RulerTick[] = [];

  const count = Math.floor(maxTime / step);
  for (let i = 0; i <= count; i++) {
    const time = Number((i * step).toFixed(3));
    const major = i % majorEvery === 0;
    ticks.push({
      time,
      major,
      label: major ? formatTimecode(time, false) : '',
    });
  }
  return ticks;
}

export function getCanvasDimensions(aspectRatio: '9:16' | '16:9' | '1:1' | '4:5'): {
  width: number;
  height: number;
} {
  switch (aspectRatio) {
    case '9:16':
      return { width: 720, height: 1280 };
    case '16:9':
      return { width: 1280, height: 720 };
    case '1:1':
      return { width: 1080, height: 1080 };
    case '4:5':
      return { width: 864, height: 1080 };
  }
}

export function getExportDimensions(
  aspectRatio: '9:16' | '16:9' | '1:1' | '4:5',
  resolution: '720p' | '1080p' | '4k' = '1080p'
): { width: number; height: number } {
  const shortSide = resolution === '720p' ? 720 : resolution === '4k' ? 2160 : 1080;
  let ratioW = 9;
  let ratioH = 16;
  if (aspectRatio === '16:9') {
    ratioW = 16;
    ratioH = 9;
  } else if (aspectRatio === '1:1') {
    ratioW = 1;
    ratioH = 1;
  } else if (aspectRatio === '4:5') {
    ratioW = 4;
    ratioH = 5;
  }

  const rawW = aspectRatio === '16:9' ? (shortSide * ratioW) / ratioH : shortSide;
  const rawH = aspectRatio === '16:9' ? shortSide : (shortSide * ratioH) / ratioW;
  return {
    width: Math.max(2, Math.round(rawW / 2) * 2),
    height: Math.max(2, Math.round(rawH / 2) * 2),
  };
}
