export interface KeywordPunchToken {
  text: string;
  isKeyword: boolean;
}

const BENGALI_CHAR_RE = /[\u0980-\u09FF]/;
const VIRAMA = '\u09CD';
const ZWJ = '\u200D';
const ZWNJ = '\u200C';
const BENGALI_DEPENDENT_RE = /[\u0981-\u0983\u09BC\u09BE-\u09CC\u09D7\u09E2\u09E3]/;

export function containsBengali(text: string): boolean {
  return BENGALI_CHAR_RE.test(text);
}

/**
 * Splits text into visual orthographic clusters without EVER breaking Bengali
 * conjunct letters (যুক্তাক্ষর connected via hasanta \u09CD) or trailing vowel/diacritic marks.
 */
export function segmentOrthographicClusters(text: string): string[] {
  if (!text) return [];

  const graphemes: string[] =
    typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
      ? Array.from(new Intl.Segmenter('bn', { granularity: 'grapheme' }).segment(text), (s) => s.segment)
      : Array.from(text);

  const clusters: string[] = [];
  let idx = 0;

  while (idx < graphemes.length) {
    let cluster = graphemes[idx];
    idx++;

    while (idx < graphemes.length) {
      const next = graphemes[idx];
      const endsWithJoiner =
        cluster.endsWith(VIRAMA) || cluster.endsWith(ZWJ) || cluster.endsWith(ZWNJ);
      const nextStartsJoiner =
        next.startsWith(VIRAMA) ||
        next.startsWith(ZWJ) ||
        next.startsWith(ZWNJ) ||
        BENGALI_DEPENDENT_RE.test(next[0] || '');

      if (endsWithJoiner || nextStartsJoiner) {
        cluster += next;
        idx++;
      } else {
        break;
      }
    }

    clusters.push(cluster);
  }

  return clusters;
}

/**
 * Splits a single line for wave animation. When Bengali script is present, preserves
 * whole words (including spaces) so Canvas HarfBuzz shaping renders conjuncts cleanly.
 */
export function segmentWaveTokens(line: string): string[] {
  if (!line) return [];
  if (containsBengali(line)) {
    return line.split(/(\s+)/).filter((part) => part.length > 0);
  }
  return segmentOrthographicClusters(line);
}

/**
 * Parses *asterisk*-marked keywords on a line, returning clean tokens with asterisk markers removed.
 * Supports multi-word spans (*like this*) and single words (*অসাধারণ*).
 */
export function parseKeywordPunchTokens(line: string): KeywordPunchToken[] {
  if (!line) return [];
  const regex = /\*([^*\n]+?)\*/g;
  const result: KeywordPunchToken[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      const plain = line.slice(lastIdx, match.index);
      if (plain.length > 0) {
        result.push({ text: plain, isKeyword: false });
      }
    }
    const inner = match[1];
    if (inner.trim().length > 0) {
      result.push({ text: inner, isKeyword: true });
    }
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < line.length) {
    const tail = line.slice(lastIdx);
    if (tail.length > 0) {
      result.push({ text: tail, isKeyword: false });
    }
  }

  return result;
}

export function stripKeywordMarkers(text: string): string {
  if (!text) return '';
  return text.replace(/\*([^*\n]+?)\*/g, '$1');
}
