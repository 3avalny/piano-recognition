import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keyboardLayout, KEYBOARD_WIDTH, KEYBOARD_HEIGHT, note } from './keyboard.js';

test('standard 88-key range, names, white gaps and black-key overlaps', () => {
  const layout = keyboardLayout();
  const byMidi = [...layout].sort((a, b) => a.midi - b.midi);
  const white = layout.slice(0, 52);
  const black = layout.slice(52);
  const octave = 'C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ');
  const expected = ['A0', 'A♯0', 'B0'];
  for (let i = 1; i <= 7; i++) expected.push(...octave.map(pitch => pitch + i));
  expected.push('C8');
  assert.deepEqual(byMidi.map(key => note(key.midi)), expected);
  assert.deepEqual(byMidi.map(key => key.midi), Array.from({ length: 88 }, (_, i) => i + 21));
  assert.equal(black.length, 36);
  const whites = new Map(white.map(key => [key.midi, key]));
  for (const [i, key] of white.entries()) {
    assert.equal(key.isWhite, true);
    assert.doesNotMatch(note(key.midi), /♯/);
    assert.equal(key.x, i * 20 + 0.5);
    assert.equal(key.width, 19);
    assert.equal(key.y + key.height, KEYBOARD_HEIGHT - 1.5);
  }
  for (const key of black) {
    assert.equal(key.isWhite, false);
    assert.match(note(key.midi), /♯/);
    const left = whites.get(key.midi - 1);
    const right = whites.get(key.midi + 1);
    assert.equal(key.x + key.width / 2, (left.x + left.width + right.x) / 2);
    assert.ok(key.x > left.x && key.x < left.x + left.width);
    assert.ok(key.x + key.width > right.x && key.x + key.width < right.x + right.width);
    assert.equal(key.y, 0);
    assert.ok(key.height < left.height);
  }
  assert.equal(white.at(-1).x + white.at(-1).width, KEYBOARD_WIDTH - 0.5);
});
