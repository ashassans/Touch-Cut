export function encodeAudioBufferToWavBlob(audioBuffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, audioBuffer.numberOfChannels);
  const sampleRate = audioBuffer.sampleRate;
  const length = audioBuffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = length * blockAlign;

  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = numChannels > 1 ? audioBuffer.getChannelData(1) : ch0;

  let offset = 44;
  for (let i = 0; i < length; i++) {
    const s0 = Math.max(-1, Math.min(1, ch0[i]));
    view.setInt16(offset, s0 < 0 ? s0 * 0x8000 : s0 * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const s1 = Math.max(-1, Math.min(1, ch1[i]));
      view.setInt16(offset, s1 < 0 ? s1 * 0x8000 : s1 * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([buffer], {type: 'audio/wav'});
}

function buildPalette256(): Uint8Array {
  const palette = new Uint8Array(256 * 3);
  let idx = 0;
  // 216 RGB cube
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        palette[idx++] = r * 51;
        palette[idx++] = g * 51;
        palette[idx++] = b * 51;
      }
    }
  }
  // 40 grayscale shades
  for (let i = 0; i < 40; i++) {
    const v = Math.round((i / 39) * 255);
    palette[idx++] = v;
    palette[idx++] = v;
    palette[idx++] = v;
  }
  return palette;
}

function quantizeRgbaToIndices(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const total = width * height;
  const out = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const max = r > g ? (r > b ? r : b) : g > b ? g : b;
    const min = r < g ? (r < b ? r : b) : g < b ? g : b;
    if (max - min <= 10) {
      const lum = (r * 77 + g * 150 + b * 29) >> 8;
      out[i] = 216 + Math.round((lum / 255) * 39);
    } else {
      const ri = Math.round(r / 51);
      const gi = Math.round(g / 51);
      const bi = Math.round(b / 51);
      out[i] = ri * 36 + gi * 6 + bi;
    }
  }
  return out;
}

function encodeLzwFrame(indices: Uint8Array): number[] {
  const minCodeSize = 8;
  const clearCode = 256;
  const eoiCode = 257;

  const bytes: number[] = [minCodeSize];
  let subBlock: number[] = [];

  let curByte = 0;
  let curBit = 0;

  const writeBits = (code: number, bitLen: number) => {
    curByte |= code << curBit;
    curBit += bitLen;
    while (curBit >= 8) {
      subBlock.push(curByte & 0xff);
      if (subBlock.length === 255) {
        bytes.push(255, ...subBlock);
        subBlock = [];
      }
      curByte >>= 8;
      curBit -= 8;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let dict = new Map<number, number>();

  const resetDict = () => {
    dict = new Map<number, number>();
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  writeBits(clearCode, codeSize);
  let prefix = indices[0] ?? 0;

  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const found = dict.get(key);
    if (found !== undefined) {
      prefix = found;
    } else {
      writeBits(prefix, codeSize);
      if (nextCode < 4096) {
        dict.set(key, nextCode++);
        if (nextCode > 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
      } else {
        writeBits(clearCode, codeSize);
        resetDict();
      }
      prefix = k;
    }
  }

  writeBits(prefix, codeSize);
  writeBits(eoiCode, codeSize);

  if (curBit > 0) {
    subBlock.push(curByte & 0xff);
  }
  if (subBlock.length > 0) {
    bytes.push(subBlock.length, ...subBlock);
  }
  bytes.push(0); // block terminator
  return bytes;
}

export class GifStreamBuilder {
  private chunks: Uint8Array[] = [];
  private width: number;
  private height: number;
  private delayCs: number;

  constructor(width: number, height: number, fps: number) {
    this.width = width;
    this.height = height;
    this.delayCs = Math.max(2, Math.round(100 / Math.max(1, fps)));
    this.writeHeader();
  }

  private writeHeader(): void {
    const palette = buildPalette256();
    const header = new Uint8Array(13 + palette.length + 19);
    // GIF89a
    header.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0);
    // Logical Screen Descriptor
    header[6] = this.width & 0xff;
    header[7] = (this.width >> 8) & 0xff;
    header[8] = this.height & 0xff;
    header[9] = (this.height >> 8) & 0xff;
    header[10] = 0xf7; // Global Color Table flag=1, color res=7, sort=0, size=7 (256)
    header[11] = 0x00; // Background color index
    header[12] = 0x00; // Pixel aspect ratio
    // Global Color Table
    header.set(palette, 13);
    // NETSCAPE2.0 looping application extension
    const extOffset = 13 + palette.length;
    header.set(
      [
        0x21, 0xff, 0x0b,
        0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
        0x03, 0x01, 0x00, 0x00, 0x00,
      ],
      extOffset
    );
    this.chunks.push(header);
  }

  public addFrame(rgba: Uint8ClampedArray): void {
    const indices = quantizeRgbaToIndices(rgba, this.width, this.height);
    const lzw = encodeLzwFrame(indices);

    // Graphic Control Extension (8 bytes) + Image Descriptor (10 bytes) + LZW data
    const frameBuf = new Uint8Array(8 + 10 + lzw.length);
    // GCE
    frameBuf[0] = 0x21;
    frameBuf[1] = 0xf9;
    frameBuf[2] = 0x04;
    frameBuf[3] = 0x04; // disposal=1 (do not dispose)
    frameBuf[4] = this.delayCs & 0xff;
    frameBuf[5] = (this.delayCs >> 8) & 0xff;
    frameBuf[6] = 0x00;
    frameBuf[7] = 0x00;
    // Image Descriptor
    frameBuf[8] = 0x2c;
    frameBuf[9] = 0x00;
    frameBuf[10] = 0x00;
    frameBuf[11] = 0x00;
    frameBuf[12] = 0x00;
    frameBuf[13] = this.width & 0xff;
    frameBuf[14] = (this.width >> 8) & 0xff;
    frameBuf[15] = this.height & 0xff;
    frameBuf[16] = (this.height >> 8) & 0xff;
    frameBuf[17] = 0x00; // no local color table
    frameBuf.set(lzw, 18);
    this.chunks.push(frameBuf);
  }

  public finish(): Blob {
    this.chunks.push(new Uint8Array([0x3b])); // GIF trailer
    return new Blob(this.chunks as unknown as BlobPart[], {type: 'image/gif'});
  }
}
