// Coordinates describe a generic 88-key keyboard. A white-key pitch spans
// 20 SVG units. Black keys are centered at the neighboring white-key boundary.
export const FIRST_KEY = 21;
export const LAST_KEY = 108;
export const KEYBOARD_WIDTH = 1040;
export const KEYBOARD_HEIGHT = 145;

const names = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export function note(midi) {
  return Number.isInteger(midi) ? names[midi % 12] + (Math.floor(midi / 12) - 1) : '—';
}

export function keyboardLayout() {
  const white = [];
  const black = [];
  for (let midi = FIRST_KEY; midi <= LAST_KEY; midi++) {
    const boundary = white.length * 20;
    if ([1, 3, 6, 8, 10].includes(midi % 12)) {
      black.push({ midi, x: boundary - 6.5, y: 0, width: 13, height: 88, isWhite: false });
    } else {
      white.push({ midi, x: boundary + 0.5, y: 0.5, width: 19, height: 143, isWhite: true });
    }
  }
  // Draw black keys above white keys so the overlap selects the visible key.
  return [...white, ...black];
}
