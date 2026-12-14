import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detect } from './pitch.js';

function tone(midi, rate, { harmonics = false, cents = 0, dc = 0, gain = 0.25, phase = 0 } = {}) {
  const step = 2 * Math.PI * 440 * 2 ** ((midi + cents / 100 - 69) / 12) / rate;
  const size = 2 ** Math.ceil(Math.log2(rate * 0.17));
  return Float32Array.from({ length: size }, (_, i) => {
    const angle = i * step + phase;
    const partials = harmonics ? .09 * Math.sin(2 * angle) + .035 * Math.sin(3 * angle) : 0;
    return dc + gain * Math.sin(angle) + partials;
  });
}

test('all 88 notes at 44.1 and 48 kHz with and without harmonics (352 synthetic signals)', () => {
  for (const rate of [44100, 48000]) {
    for (const harmonics of [false, true]) {
      for (let midi = 21; midi <= 108; midi++) {
        const result = detect(tone(midi, rate, { harmonics }), rate);
        const label = `MIDI ${midi} at ${rate} Hz, harmonics=${harmonics}`;
        for (const engine of ['yin', 'mpm']) {
          assert.equal(result[engine]?.midi, midi, `${engine}: ${label}`);
          assert.ok(Math.abs(result[engine].cents) < 12, `${engine} cents: ${label}`);
          assert.ok(result[engine].score >= 0 && result[engine].score <= 1);
        }
      }
    }
  }
});

test('low and high register at other sample rates, with tuning offset and DC', () => {
  for (const rate of [32000, 96000]) {
    for (const midi of [21, 22, 45, 69, 96, 107, 108]) {
      for (const cents of [-20, 20]) {
        const { yin, mpm } = detect(tone(midi, rate, { cents, dc: 0.15, phase: 1.3 }), rate);
        for (const result of [yin, mpm]) {
          assert.equal(result?.midi, midi, `${rate} Hz, MIDI ${midi}, ${cents} cents`);
          assert.ok(Math.abs(result.cents - cents) < 10);
        }
      }
    }
  }
});

test('silence, constant offset, quiet inputs, short buffers and out-of-range tones', () => {
  for (const signal of [
    new Float32Array(8192),
    new Float32Array(8192).fill(0.3),
    tone(69, 48000, { gain: 0.0001 }),
    new Float32Array([1, 0, 1]),
    tone(20, 48000),
    tone(109, 48000),
  ]) {
    const result = detect(signal, 48000);
    assert.equal(result.yin, null);
    assert.equal(result.mpm, null);
    assert.ok(Number.isFinite(result.db));
  }
});

test('default gate retains a quiet pitched signal and still allows a stricter gate', () => {
  const signal = tone(69, 48000, { gain: 0.001 });
  const lowerGate = detect(signal, 48000);
  assert.equal(lowerGate.yin?.midi, 69);
  assert.equal(lowerGate.mpm?.midi, 69);
  const higherGate = detect(signal, 48000, -55);
  assert.equal(higherGate.yin, null);
  assert.equal(higherGate.mpm, null);
});

test('midrange estimators follow the latest pitch in a window with two successive notes', () => {
  const rate = 48000;
  const signal = tone(60, rate);
  signal.set(tone(62, rate).subarray(0, signal.length / 2), signal.length / 2);
  const { yin, mpm } = detect(signal, rate);
  assert.equal(yin?.midi, 62);
  assert.equal(mpm?.midi, 62);
});
