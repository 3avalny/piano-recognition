// Offline evaluation of the original, nominally labeled Salamander samples.
// Input is mono 44.1 kHz little-endian float32 PCM decoded from the source MP3s.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_GATE_DB, detect } from './pitch.js';

const directory = process.argv[2];
const gate = process.argv[3] === undefined ? DEFAULT_GATE_DB : Number(process.argv[3]);
const gainDb = process.argv[4] === undefined ? 0 : Number(process.argv[4]);
if (!directory || !Number.isFinite(gate) || !Number.isFinite(gainDb)) {
  throw Error('Usage: node test-acoustic.mjs <PCM folder> [gate-dBFS] [gain-dB]');
}
const gain = 10 ** (gainDb / 20);

const rate = 44100;
const size = 8192;
const samples = ['A0', 'C1', 'Fs1', 'A1', 'C2', 'Fs2', 'A2', 'C3', 'Fs3', 'A3',
  'C4', 'Fs4', 'A4', 'C5', 'Fs5', 'A5', 'C6', 'Fs6', 'A6', 'C7', 'Fs7', 'A7', 'C8'];
const pitchClasses = { C: 0, Fs: 6, A: 9 };
const totals = { yin: { correct: 0, wrong: 0, none: 0 }, mpm: { correct: 0, wrong: 0, none: 0 } };
const rows = [];
for (const name of samples) {
  const bytes = await readFile(join(directory, name + '.f32'));
  const pcm = new Float32Array(bytes.length / 4);
  for (let i = 0; i < pcm.length; i++) pcm[i] = bytes.readFloatLE(i * 4) * gain;
  const midi = 12 * (Number(name.at(-1)) + 1) + pitchClasses[name.slice(0, -1)];
  const row = { sample: name, frames: 0, yin: {}, mpm: {} };
  // Measure fixed windows 0.15–1.0 s after file start, without selecting
  // frames based on how either algorithm classifies them.
  for (let start = Math.round(rate * .15); start + size <= Math.min(rate, pcm.length); start += 2048) {
    const result = detect(pcm.subarray(start, start + size), rate, gate);
    row.frames++;
    for (const engine of ['yin', 'mpm']) {
      const label = result[engine]?.midi ?? 'none';
      row[engine][label] = (row[engine][label] || 0) + 1;
      const outcome = label === midi ? 'correct' : label === 'none' ? 'none' : 'wrong';
      totals[engine][outcome]++;
    }
  }
  if (!row.frames) throw Error('Sample too short for evaluation: ' + name);
  if (row.yin[midi] !== row.frames || row.mpm[midi] !== row.frames) rows.push(row);
}
console.log(JSON.stringify({ samples: samples.length, gate, gainDb, totals, exceptions: rows }, null, 2));
