import assert from 'node:assert/strict';
import test from 'node:test';
import {
  containsBengali,
  parseKeywordPunchTokens,
  segmentOrthographicClusters,
  segmentWaveTokens,
  stripKeywordMarkers,
} from './banglaText';

test('segmentOrthographicClusters never breaks Bangla conjunct letters (যুক্তাক্ষর)', () => {
  // অসাধারণ (সা + ধা + র + ণ), বাংলাদেশের (দে + শে + র), ক্ষমা (ক্ + ষ + মা), স্বাধীনতা (স্ + ব + আ...)
  const conjunctWords = ['অসাধারণ', 'বাংলাদেশের', 'ক্ষমা', 'স্বাধীনতা', 'যুক্তাক্ষর', 'প্রতিষ্ঠান'];
  for (const word of conjunctWords) {
    const clusters = segmentOrthographicClusters(word);
    assert.equal(clusters.join(''), word);
    // Ensure NO cluster starts or ends with a hanging virama (\u09CD)
    for (const c of clusters) {
      assert.equal(c.startsWith('\u09CD'), false, `Broken leading virama in ${word}: ${c}`);
      assert.equal(c.endsWith('\u09CD'), false, `Broken trailing virama in ${word}: ${c}`);
    }
  }

  // Specifically verify ক্ + ষ + ম + া -> ক্+ষ+ম+া stays united as one cluster + ম+া (2 clusters total)
  const khoma = segmentOrthographicClusters('ক্ষমা');
  assert.equal(khoma.length, 2);
  assert.equal(khoma[0], 'ক্ষ');
  assert.equal(khoma[1], 'মা');

  // Verify স্ + ব + া stays one orthographic cluster
  const swadhinota = segmentOrthographicClusters('স্বাধীনতা');
  assert.equal(swadhinota[0], 'স্বা');
});

test('segmentWaveTokens keeps Bengali words intact instead of splitting letters', () => {
  const line = 'বাংলাদেশের *স্বাধীনতা* অসাধারণ';
  assert.equal(containsBengali(line), true);
  const tokens = segmentWaveTokens(line);
  assert.deepEqual(tokens, ['বাংলাদেশের', ' ', '*স্বাধীনতা*', ' ', 'অসাধারণ']);
});

test('parseKeywordPunchTokens and stripKeywordMarkers handle *asterisk* emphasis cleanly', () => {
  const line = 'এটি একটি *অসাধারণ* ভিডিও *টেমপ্লেট*';
  const parsed = parseKeywordPunchTokens(line);
  assert.deepEqual(parsed, [
    { text: 'এটি একটি ', isKeyword: false },
    { text: 'অসাধারণ', isKeyword: true },
    { text: ' ভিডিও ', isKeyword: false },
    { text: 'টেমপ্লেট', isKeyword: true },
  ]);
  assert.equal(stripKeywordMarkers(line), 'এটি একটি অসাধারণ ভিডিও টেমপ্লেট');
});
