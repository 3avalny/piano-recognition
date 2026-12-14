// Monophonic estimators using the YIN difference function and McLeod's NSDF.
export const DEFAULT_GATE_DB = -65;

const MIN_MIDI = 21;
const MAX_MIDI = 108;
const FAST_MIN_MIDI = 60;
const RUMBLE_CUTOFF_HZ = 30;
const YIN_THRESHOLD = 0.18;
const YIN_FALLBACK_THRESHOLD = 0.25;
const MPM_RELATIVE_THRESHOLD = 0.88;
const MPM_MIN_CLARITY = 0.65;

function interpolate(values, lag) {
  const left = values[lag - 1];
  const center = values[lag];
  const right = values[lag + 1];
  const curvature = left - 2 * center + right;
  if (Math.abs(curvature) < 1e-12) return lag;
  const offset = 0.5 * (left - right) / curvature;
  return lag + Math.max(-0.5, Math.min(0.5, offset));
}

function yinMinimum(curve) {
  let fallback = 0;
  for (let lag = 2; lag < curve.length - 1; lag++) {
    if (curve[lag] > curve[lag - 1] || curve[lag] >= curve[lag + 1]) continue;
    if (curve[lag] < YIN_THRESHOLD) return lag;
    if (!fallback || curve[lag] < curve[fallback]) fallback = lag;
  }
  return curve[fallback] < YIN_FALLBACK_THRESHOLD ? fallback : 0;
}

function mpmMaximum(curve) {
  const peaks = [];
  let pastInitialLobe = false;
  let peak = 0;
  for (let lag = 1; lag < curve.length; lag++) {
    if (curve[lag] <= 0) {
      if (peak) peaks.push(peak);
      peak = 0;
      pastInitialLobe = true;
    } else if (pastInitialLobe && curve[lag] > curve[peak || lag - 1]) {
      peak = lag;
    }
  }
  // The last positive lobe may extend past the search limit. Use it only
  // when we have samples on both sides of its maximum.
  if (peak && peak < curve.length - 1) peaks.push(peak);
  const highest = peaks.reduce((max, lag) => Math.max(max, curve[lag]), 0);
  return peaks.find(lag => curve[lag] >= Math.max(MPM_MIN_CLARITY, highest * MPM_RELATIVE_THRESHOLD)) || 0;
}

function estimate(curve, lag, rate, score, algorithm) {
  if (!lag) return null;
  const hz = rate / interpolate(curve, lag);
  const pitch = 69 + 12 * Math.log2(hz / 440);
  const midi = Math.round(pitch);
  if (midi < MIN_MIDI || midi > MAX_MIDI) return null;
  return { hz, midi, cents: 100 * (pitch - midi), score, algorithm };
}

// Second-order Butterworth high-pass. Reduce microphone rumble while keeping
// the cutoff near the bottom of the piano range. A steady input starts at zero.
function removeRumble(raw, rate) {
  const omega = 2 * Math.PI * RUMBLE_CUTOFF_HZ / rate;
  const cosine = Math.cos(omega);
  const divisor = 1 + Math.sin(omega) / Math.SQRT2;
  const b = (1 + cosine) / (2 * divisor);
  const a1 = -2 * cosine / divisor;
  const a2 = 2 / divisor - 1;
  const filtered = new Float64Array(raw.length);
  let x1 = raw[0];
  let x2 = x1;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < raw.length; i++) {
    const sample = raw[i];
    const output = b * (sample - 2 * x1 + x2) - a1 * y1 - a2 * y2;
    filtered[i] = output;
    x2 = x1;
    x1 = sample;
    y2 = y1;
    y1 = output;
  }
  return filtered;
}

function detectWindow(raw, rate, gate) {
  const empty = { db: -240, yin: null, mpm: null };
  const lastLag = Math.min(Math.ceil(rate / 24) + 1, Math.floor(raw.length / 2));
  if (!Number.isFinite(rate) || lastLag < 4) return empty;
  const centered = removeRumble(raw, rate);
  let sum = 0;
  for (const sample of centered) sum += sample;
  const mean = sum / centered.length;
  let power = 0;
  for (let i = 0; i < centered.length; i++) {
    centered[i] -= mean;
    power += centered[i] ** 2;
  }
  const db = 20 * Math.log10(Math.sqrt(power / centered.length) + 1e-12);
  if (!Number.isFinite(db)) return empty;
  if (db < gate) return { ...empty, db };

  const cmnd = new Float64Array(lastLag + 1);
  const differences = new Float64Array(lastLag + 1);
  const nsdf = new Float64Array(lastLag + 1);
  cmnd[0] = 1;
  nsdf[0] = 1;
  const window = raw.length - lastLag;
  // Search native-rate lags. Sampling every few pairs reduces work without
  // quantizing the period to a lower-rate grid or filtering away high notes.
  const stride = Math.max(1, Math.floor(rate / 22000));
  const tailStart = Math.ceil(window / stride) * stride;
  let cumulative = 0;
  for (let lag = 1; lag <= lastLag; lag++) {
    let difference = 0;
    let cross = 0;
    let energy = 0;
    const overlap = raw.length - lag;
    for (let i = 0; i < window; i += stride) {
      const a = centered[i];
      const b = centered[i + lag];
      difference += (a - b) ** 2;
      cross += a * b;
      energy += a * a + b * b;
    }
    for (let i = tailStart; i < overlap; i += stride) {
      const a = centered[i];
      const b = centered[i + lag];
      cross += a * b;
      energy += a * a + b * b;
    }
    differences[lag] = difference;
    cumulative += difference;
    cmnd[lag] = cumulative ? difference * lag / cumulative : 1;
    nsdf[lag] = energy ? 2 * cross / energy : 0;
  }

  const yinLag = yinMinimum(cmnd);
  const mpmLag = mpmMaximum(nsdf);
  return {
    db,
    yin: estimate(differences, yinLag, rate, 1 - cmnd[yinLag], 'YIN'),
    mpm: estimate(nsdf, mpmLag, rate, nsdf[mpmLag], 'MPM'),
  };
}

// Two consecutive short windows can separate fast successive notes. Bass
// still gets the longer window it needs. Choose the window per estimator.
export function detect(raw, rate, gate = DEFAULT_GATE_DB) {
  const fastSize = 2 ** Math.ceil(Math.log2(rate * 0.085));
  if (!Number.isFinite(fastSize) || raw.length <= fastSize) return detectWindow(raw, rate, gate);
  const recent = raw.subarray ? raw.subarray(raw.length - fastSize) : raw.slice(-fastSize);
  const fast = detectWindow(recent, rate, gate);
  const yin = fast.yin?.midi >= FAST_MIN_MIDI ? fast.yin : null;
  const mpm = fast.mpm?.midi >= FAST_MIN_MIDI ? fast.mpm : null;
  if (yin && mpm) return fast;

  const full = detectWindow(raw, rate, gate);
  return {
    db: Math.max(fast.db, full.db),
    yin: yin ?? full.yin,
    mpm: mpm ?? full.mpm,
  };
}
