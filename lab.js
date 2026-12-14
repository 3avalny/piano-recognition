import { DEFAULT_GATE_DB, detect } from './pitch.js?v=0.2.1';
import {
  FIRST_KEY,
  LAST_KEY,
  KEYBOARD_WIDTH,
  KEYBOARD_HEIGHT,
  keyboardLayout,
  note,
} from './keyboard.js';

const $ = (id) => document.getElementById(id);
const TARGET_HOP_MS = 50;
$('gate').value = DEFAULT_GATE_DB;
$('gateValue').textContent = DEFAULT_GATE_DB + ' dBFS';

const span = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const protocols = {
  free: [],
  middle: span(60, 72),
  all: span(FIRST_KEY, LAST_KEY),
  repeat: Array(8).fill(60),
  low: span(FIRST_KEY, 35),
  high: span(96, LAST_KEY),
};
const keys = new Map();
let target = null,
  sequence = [],
  trial = -1;
let capture = null,
  recordingPending = null,
  audio = null;
let frames = [],
  events = [],
  annotations = [],
  runs = [];
let previousLevel = 0,
  lastAttack = -Infinity,
  lastFrame = 0;
let missed = 0,
  processingSum = 0,
  processingMax = 0,
  runId = 0;
let states = { yin: {}, mpm: {} };

const svgNS = 'http://www.w3.org/2000/svg';
const keyboard = $('keyboard');
keyboard.setAttribute('viewBox', `0 0 ${KEYBOARD_WIDTH} ${KEYBOARD_HEIGHT}`);
for (const { midi, x, y, width, height, isWhite } of keyboardLayout()) {
  const el = document.createElementNS(svgNS, 'rect');
  const attributes = {
    x,
    y,
    width,
    height,
    rx: isWhite ? 1 : 2,
    'data-midi': midi,
    class: (isWhite ? 'white' : 'black') + ' key',
    'aria-label': note(midi),
  };
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  el.addEventListener('click', () => {
    sequence = [];
    trial = -1;
    setTarget(midi, 'manual');
  });
  const title = document.createElementNS(svgNS, 'title');
  title.textContent = note(midi);
  el.append(title);
  keyboard.append(el);
  keys.set(midi, el);
  if (isWhite && midi % 12 === 0 && midi >= 36) {
    const label = document.createElementNS(svgNS, 'text');
    for (const [name, value] of Object.entries({
      x: x + width / 2,
      y: 135,
      'font-size': 8,
      'text-anchor': 'middle',
      fill: '#536875',
      'pointer-events': 'none',
    }))
      label.setAttribute(name, value);
    label.textContent = note(midi);
    keyboard.append(label);
  }
}

function now() {
  if (capture?.run) return capture.run.offset + (performance.now() - capture.started) / 1000;
  return runs[runs.length - 1]?.endedAt ?? 0;
}
function setTarget(m, kind) {
  target = m;
  annotations.push({
    t: now(),
    runId,
    kind,
    midi: m,
    note: note(m),
    trial: trial + 1,
    dynamic: $('dynamic').value,
  });
  $('target').textContent = note(m);
  $('trial').textContent = sequence.length
    ? 'Trial ' + (trial + 1) + ' / ' + sequence.length
    : m === null
      ? 'No target selected'
      : 'Manual annotation';
  paint(null, null);
}
function paint(y, m) {
  for (const [k, el] of keys) {
    el.classList.toggle('yin', y?.midi === k);
    el.classList.toggle('mpm', m?.midi === k);
    el.classList.toggle('target', target === k);
  }
}
$('begin').onclick = () => {
  sequence = protocols[$('protocol').value];
  trial = sequence.length ? 0 : -1;
  setTarget(sequence[0] ?? null, 'begin');
};
$('next').onclick = () => {
  if (!sequence.length) return;
  if (trial + 1 >= sequence.length) {
    sequence = [];
    trial = -1;
    setTarget(null, 'complete');
    $('trial').textContent = 'Test complete';
    return;
  }
  trial++;
  setTarget(sequence[trial], 'next');
};
$('clearTarget').onclick = () => {
  sequence = [];
  trial = -1;
  setTarget(null, 'clear');
};
$('dynamic').onchange = () =>
  annotations.push({ t: now(), runId, kind: 'dynamic', midi: target, dynamic: $('dynamic').value });
$('gate').oninput = () => {
  $('gateValue').textContent = $('gate').value + ' dBFS';
  annotations.push({ t: now(), runId, kind: 'gate', value: Number($('gate').value) });
};
function status(s, err = false) {
  $('status').textContent = s;
  $('status').classList.toggle('warning', err);
}
function show(engine, d) {
  $(engine + 'Note').textContent = d ? note(d.midi) : '—';
  $(engine + 'Info').textContent = d
    ? d.hz.toFixed(1) +
      ' Hz · MIDI ' +
      d.midi +
      ' · ' +
      (d.cents >= 0 ? '+' : '') +
      d.cents.toFixed(0) +
      ' cents · score ' +
      d.score.toFixed(2)
    : 'No reliable pitch';
}
function annotation() {
  return { intended: target, trial: trial + 1, dynamic: $('dynamic').value };
}
function addEvent(engine, kind, d, t, at = annotation()) {
  const e = {
    t,
    runId,
    engine,
    kind,
    midi: d.midi,
    note: note(d.midi),
    hz: d.hz,
    score: d.score,
    intended: at.intended,
    trial: at.trial,
    dynamic: at.dynamic,
  };
  events.push(e);
  const tr = document.createElement('tr');
  for (const v of [t.toFixed(3), engine.toUpperCase(), kind, e.note, e.hz.toFixed(1), note(e.intended)]) {
    const td = document.createElement('td');
    td.textContent = v;
    tr.append(td);
  }
  $('events').prepend(tr);
  while ($('events').children.length > 150) $('events').lastElementChild.remove();
  $('count').textContent = events.length + ' events';
}
function track(engine, frame) {
  const { t, attackCandidate } = frame;
  const d = frame[engine];
  const s = states[engine];
  if (!d) {
    s.missing = (s.missing || 0) + 1;
    s.candidate = null;
    s.stable = 0;
    if (s.missing >= 2 && s.current) {
      addEvent(engine, 'off', s.current, t, frame);
      s.current = null;
    }
    return;
  }
  s.missing = 0;
  if (s.candidate === d.midi) s.stable = (s.stable || 0) + 1;
  else {
    s.candidate = d.midi;
    s.stable = 1;
    s.candidateFrame = frame;
  }
  if (s.stable >= 2 && s.current?.midi !== d.midi) {
    const first = s.candidateFrame;
    if (s.current) addEvent(engine, 'off', s.current, first.t, first);
    s.current = d;
    s.last = t;
    addEvent(engine, 'on', first[engine], first.t, first);
  } else if (s.current?.midi === d.midi && attackCandidate && t - s.last > 0.18) {
    addEvent(engine, 'repeat?', d, t, frame);
    s.last = t;
  }
}
function draw(raw) {
  const c = $('wave'),
    g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  g.strokeStyle = '#146c66';
  g.lineWidth = 1.6;
  g.beginPath();
  for (let i = 0; i < c.width; i++) {
    const v = raw[Math.floor((i * raw.length) / c.width)] || 0,
      y = c.height / 2 - v * c.height * 0.48;
    i ? g.lineTo(i, y) : g.moveTo(i, y);
  }
  g.stroke();
}
function loop(current) {
  if (capture !== current) return;
  const { context, analyser, raw } = current;
  const tick = performance.now();
  if (context.state !== 'running') {
    current.paused = true;
    status('Audio paused. Stop and restart if it does not resume.', true);
    current.timer = setTimeout(() => loop(current), 250);
    return;
  }
  if (current.paused) {
    current.paused = false;
    listeningStatus(current);
  }
  analyser.getFloatTimeDomainData(raw);
  const t = now(),
    hop = lastFrame ? tick - lastFrame : 0;
  if (hop > 160) missed++;
  lastFrame = tick;
  const gate = Number($('gate').value);
  const d = detect(raw, context.sampleRate, gate);
  const ms = performance.now() - tick;
  processingSum += ms;
  processingMax = Math.max(processingMax, ms);
  let power = 0,
    n = Math.min(raw.length, Math.round(context.sampleRate * 0.018));
  for (let i = raw.length - n; i < raw.length; i++) power += raw[i] * raw[i];
  const lev = Math.sqrt(power / n);
  const attack = hop > 0 && lev > Math.max(0.002, previousLevel * 2.3) && t - lastAttack > 0.13;
  if (attack) lastAttack = t;
  previousLevel = lev;
  const frame = {
    t,
    runId,
    db: d.db,
    yin: d.yin,
    mpm: d.mpm,
    processingMs: ms,
    frameGapMs: hop,
    attackCandidate: !!attack,
    ...annotation(),
    gate,
  };
  frames.push(frame);
  show('yin', d.yin);
  show('mpm', d.mpm);
  paint(d.yin, d.mpm);
  let agreement = 'No reliable note';
  if (d.db < gate) agreement = 'Input below noise gate';
  else if (d.yin && d.mpm) agreement = d.yin.midi === d.mpm.midi ? 'Engines agree' : 'Engines disagree';
  else if (d.yin || d.mpm) agreement = 'One engine only';
  $('agreement').textContent = agreement;
  track('yin', frame);
  track('mpm', frame);
  $('db').textContent = d.db.toFixed(1) + ' dBFS';
  $('level').style.width = Math.max(0, Math.min(100, ((d.db + 80) / 80) * 100)) + '%';
  draw(raw);
  $('perf').textContent =
    'Frames ' +
    frames.length +
    ' · mean processing ' +
    (processingSum / frames.length).toFixed(1) +
    ' ms · max ' +
    processingMax.toFixed(1) +
    ' ms · long frame gaps ' +
    missed;
  if (frames.length >= 30000) {
    stop('Session frame limit reached. Export results.', true);
    return;
  }
  current.timer = setTimeout(() => loop(current), Math.max(10, TARGET_HOP_MS - (performance.now() - tick)));
}
function updateControls() {
  $('start').disabled = !!capture || !!recordingPending || frames.length >= 30000;
  $('stop').disabled = !capture;
  $('record').disabled = !!capture || !!recordingPending;
  $('audio').disabled = !audio || !!capture || !!recordingPending;
  $('reset').disabled = !!capture || !!recordingPending;
}

function release(current) {
  clearTimeout(current.timer);
  current.stream?.getTracks().forEach((track) => track.stop());
  if (current.context && current.context.state !== 'closed') current.context.close().catch(() => {});
}

function listeningStatus(current) {
  if (current.run.recording?.status === 'skipped') status('Listening without recording');
  else if (current.recording?.error) status('Listening — ' + current.recording.error, true);
  else if (current.recording) status('Listening · recording locally');
  else status('Listening');
}

function finishRecording(recording, error) {
  if (recording.finished) return;
  recording.finished = true;
  clearTimeout(recording.timeout);
  const { meta, chunks, recorder, owner } = recording;
  const mime = chunks[0]?.type || recorder?.mimeType || 'application/octet-stream';
  const blob = error ? null : new Blob(chunks, { type: mime });
  recording.chunks = [];
  if (!blob?.size) {
    recording.error = error || 'Recording produced no audio';
    Object.assign(meta, { status: 'failed', error: recording.error });
    if (capture === owner) listeningStatus(owner);
    else status(recording.stopMessage + ' · ' + recording.error, true);
  } else {
    const extensions = {
      'audio/mp4': 'm4a',
      'video/mp4': 'mp4',
      'audio/ogg': 'ogg',
      'audio/webm': 'webm',
      'audio/wav': 'wav',
      'audio/x-wav': 'wav',
      'audio/aac': 'aac',
    };
    const ext = extensions[blob.type.split(';')[0]] || 'audio';
    const filename =
      'piano-audio-run-' + owner.run.id + '-' + owner.run.startedISO.replace(/[:.]/g, '-') + '.' + ext;
    if (audio) audio.meta.status = 'replaced';
    Object.assign(meta, { status: 'available', mimeType: blob.type, bytes: blob.size, filename });
    audio = { blob, meta };
  }
  if (recordingPending === recording) recordingPending = null;
  updateControls();
}

function beginRecording(current) {
  const meta = (current.run.recording = { status: 'recording', requestedAt: now() });
  const recording = (current.recording = {
    owner: current,
    meta,
    chunks: [],
    stopMessage: 'Stopped',
  });
  try {
    if (typeof MediaRecorder === 'undefined') throw Error('Audio recording unavailable in this browser');
    const recorder = (recording.recorder = new MediaRecorder(current.stream));
    recorder.ondataavailable = (event) => {
      if (!recording.finished && event.data.size) recording.chunks.push(event.data);
    };
    recorder.onstop = () => finishRecording(recording);
    recorder.onerror = (event) => finishRecording(recording, event.error?.message || 'Recording failed');
    recorder.start(1000);
  } catch (error) {
    finishRecording(recording, error.message);
  }
}

async function start() {
  if (capture || recordingPending || frames.length >= 30000) return;
  const recordRequested = $('record').checked;
  const replaceAudio =
    !audio ||
    !recordRequested ||
    confirm('Replace the previous audio recording? Export it first if needed.');
  const current = (capture = {});
  updateControls();
  status('Requesting microphone…');
  try {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw Error('Microphone requires HTTPS and a supported browser.');
    }
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) throw Error('Web Audio is not available.');
    const context = (current.context = new Audio());
    // Invoke resume and getUserMedia in the button gesture. Some browsers
    // resolve a suspended context only after microphone permission is granted.
    const resuming = context.resume();
    resuming.catch(() => {});
    current.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: { ideal: 1 },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    });
    if (capture !== current) {
      release(current);
      return;
    }
    const track = current.stream.getAudioTracks()[0];
    if (!track || track.readyState === 'ended') throw Error('Microphone disconnected');
    track.addEventListener('ended', () => {
      if (capture === current) stop('Microphone disconnected', true);
    });
    await resuming;
    if (capture !== current) return;
    const source = context.createMediaStreamSource(current.stream);
    const analyser = (current.analyser = context.createAnalyser());
    analyser.fftSize = Math.min(32768, 2 ** Math.ceil(Math.log2(context.sampleRate * 0.17)));
    current.raw = new Float32Array(analyser.fftSize);
    source.connect(analyser);
    const silent = context.createGain();
    silent.gain.value = 0;
    analyser.connect(silent);
    silent.connect(context.destination);

    const offset = runs[runs.length - 1]?.endedAt ?? 0;
    current.started = performance.now();
    const run = (current.run = {
      offset,
      id: ++runId,
      sampleRate: context.sampleRate,
      frameSize: analyser.fftSize,
      targetHopMs: TARGET_HOP_MS,
      settings: track.getSettings?.() || {},
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      startedISO: new Date().toISOString(),
      recordRequested,
    });
    runs.push(run);
    $('device').textContent =
      'Sample rate ' + context.sampleRate + ' Hz · ' + (track.label || 'Microphone');
    states = { yin: {}, mpm: {} };
    lastFrame = 0;
    previousLevel = 0;
    lastAttack = -Infinity;
    annotations.push({ t: now(), runId, kind: 'run-start', midi: target });
    if (recordRequested && replaceAudio) beginRecording(current);
    else if (recordRequested) run.recording = { status: 'skipped' };
    listeningStatus(current);
    loop(current);
  } catch (error) {
    if (capture !== current) return;
    const message =
      error.name === 'NotAllowedError'
        ? 'Microphone access denied. Allow it in browser settings.'
        : error.message;
    stop(message, true);
  }
}

function stop(message = 'Stopped', warning = false) {
  const current = capture;
  if (!current) return;
  const t = now();
  const { run, recording } = current;
  capture = null;
  status(message, warning);
  if (run) {
    for (const engine of ['yin', 'mpm']) {
      if (states[engine].current) addEvent(engine, 'off', states[engine].current, t);
    }
    run.endedAt = t;
    annotations.push({ t, runId, kind: 'run-stop' });
  }
  if (recording && !recording.finished) {
    recordingPending = recording;
    recording.stopMessage = message;
    recording.meta.stopRequestedAt = t;
    recording.timeout = setTimeout(() => finishRecording(recording, 'Recording did not finish'), 5000);
    try {
      if (recording.recorder.state !== 'inactive') recording.recorder.stop();
    } catch (error) {
      finishRecording(recording, error.message);
    }
  }
  release(current);
  updateControls();
  show('yin', null);
  show('mpm', null);
  paint(null, null);
  $('db').textContent = '— dBFS';
  $('level').style.width = '0%';
  draw([]);
  $('agreement').textContent = 'Stopped';
}

$('start').onclick = start;
$('stop').onclick = () => stop();
function save(blob, name) {
  const u = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = u;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 30000);
}
function orderedEvents() {
  return [...events].sort((a, b) => a.t - b.t);
}
function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}
$('json').onclick = () =>
  save(
    new Blob(
      [
        JSON.stringify({
          version: '0.2.1',
          exportedAt: new Date().toISOString(),
          instrument: $('instrument').value,
          notes: $('notes').value,
          device: {
            userAgent: navigator.userAgent,
            platform: navigator.platform,
            screen: [screen.width, screen.height],
            devicePixelRatio: devicePixelRatio,
          },
          runs,
          annotations,
          events: orderedEvents(),
          frames,
          limitations: [
            'monophonic only',
            'intended notes are not ground truth',
            'event timing is frame-based',
            'scores are algorithm periodicity, not calibrated probabilities',
          ],
        }),
      ],
      { type: 'application/json' }
    ),
    'piano-lab-' + stamp() + '.json'
  );
$('csv').onclick = () => {
  const cols = [
    't',
    'runId',
    'engine',
    'kind',
    'midi',
    'note',
    'hz',
    'score',
    'intended',
    'trial',
    'dynamic',
  ];
  const esc = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  save(
    new Blob(
      [cols.join(',') + '\n' + orderedEvents().map((e) => cols.map((c) => esc(e[c])).join(',')).join('\n')],
      { type: 'text/csv;charset=utf-8' }
    ),
    'piano-events-' + stamp() + '.csv'
  );
};
$('audio').onclick = () => {
  if (audio) save(audio.blob, audio.meta.filename);
};
$('reset').onclick = () => {
  if (capture || recordingPending) return;
  if (!confirm('Clear all session data and audio? Export anything you want to keep first.')) return;
  frames = [];
  events = [];
  annotations = [];
  runs = [];
  audio = null;
  runId = 0;
  missed = 0;
  processingSum = 0;
  processingMax = 0;
  $('events').replaceChildren();
  $('count').textContent = '0 events';
  $('perf').textContent = 'Processing statistics appear after starting.';
  $('device').textContent = 'Microphone permission is required. Use Safari or Chrome over HTTPS.';
  $('agreement').textContent = 'No signal';
  sequence = [];
  trial = -1;
  setTarget(null, 'reset');
  status('Ready');
  updateControls();
};

function stopWhenHidden() {
  if (capture) stop('Stopped because the tab was hidden. Export or restart.', true);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopWhenHidden();
});
window.addEventListener('pagehide', stopWhenHidden);
