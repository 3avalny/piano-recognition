// Monophonic estimators using the YIN difference function and McLeod's NSDF.
const MIN_MIDI = 21;
const MAX_MIDI = 108;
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

export function detect(raw, rate, gate = -55) {
  let sum = 0;
  for (const sample of raw) sum += sample;
  const mean = sum / raw.length;
  let power = 0;
  for (const sample of raw) power += (sample - mean) ** 2;
  const rms = raw.length ? Math.sqrt(power / raw.length) : 0;
  const db = 20 * Math.log10(rms + 1e-12);
  const empty = { db, yin: null, mpm: null };
  const lastLag = Math.min(Math.ceil(rate / 24) + 1, Math.floor(raw.length / 2));
  if (db < gate || !Number.isFinite(db) || !Number.isFinite(rate) || lastLag < 4) return empty;

  const centered = Float64Array.from(raw, sample => sample - mean);
  const cmnd = new Float64Array(lastLag + 1);
  const differences = new Float64Array(lastLag + 1);
  const nsdf = new Float64Array(lastLag + 1);
  cmnd[0] = 1;
  nsdf[0] = 1;
  const window = raw.length - lastLag;
  let cumulative = 0;
  // Search native-rate lags. Sampling every few pairs reduces work without
  // quantizing the period to a lower-rate grid or filtering away high notes.
  const stride = Math.max(1, Math.floor(rate / 22000));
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
    for (let i = Math.ceil(window / stride) * stride; i < overlap; i += stride) {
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
