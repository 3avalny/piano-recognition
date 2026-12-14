import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, devices, firefox, webkit } from 'playwright';

const url = process.env.PIANO_TEST_URL || 'http://localhost:3000/';
const fixture = process.env.PIANO_TEST_WAV;
const configs = [
  { browser: chromium, name: 'Chromium desktop' },
  { browser: chromium, name: 'Chromium Pixel 7 emulation', device: 'Pixel 7' },
  { browser: firefox, name: 'Firefox desktop' },
  { browser: webkit, name: 'WebKit desktop' },
  { browser: webkit, name: 'WebKit iPhone 13 emulation', device: 'iPhone 13' },
  { browser: webkit, name: 'WebKit iPad Pro 11 emulation', device: 'iPad Pro 11' },
];

async function readDownload(page, button, read) {
  const downloading = page.waitForEvent('download', { timeout: 10000 });
  await page.locator(button).click();
  const download = await downloading;
  const path = await download.path();
  assert.ok(path, 'download exists');
  return read(path, download.suggestedFilename());
}

async function layout(page) {
  const keyboard = page.locator('#keyboard');
  assert.equal(await keyboard.locator('.white').count(), 52);
  assert.equal(await keyboard.locator('.black').count(), 36);
  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.equal(pageWidth, await page.evaluate(() => document.documentElement.clientWidth));
  await keyboard.locator('[data-midi="22"]').click();
  assert.equal(await page.locator('#target').textContent(), 'A♯0');
  await keyboard.locator('[data-midi="108"]').click();
  assert.equal(await page.locator('#target').textContent(), 'C8');
  await page.selectOption('#protocol', 'all');
  await page.locator('#begin').click();
  assert.equal(await page.locator('#target').textContent(), 'A0');
  await page.locator('#next').click();
  assert.equal(await page.locator('#target').textContent(), 'A♯0');
}

async function permissionRace(page) {
  await page.evaluate(() => {
    Object.defineProperty(Object.getPrototypeOf(navigator.mediaDevices), 'getUserMedia', {
      configurable: true,
      value: () => new Promise((resolve, reject) => {
        window.rejectMicrophone = () => reject(new DOMException('denied', 'NotAllowedError'));
        window.resolveMicrophone = () => resolve({
          getTracks: () => [{ stop: () => { window.lateTrackStopped = true; } }],
        });
      }),
    });
  });
  await page.locator('#start').click();
  await page.locator('#stop').click();
  await page.evaluate(() => window.resolveMicrophone());
  await page.waitForFunction(() => window.lateTrackStopped);
  assert.equal(await page.locator('#status').textContent(), 'Stopped');
  await page.locator('#start').click();
  await page.evaluate(() => window.rejectMicrophone());
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('access denied'));
  assert.equal(await page.locator('#start').isEnabled(), true);
}

async function record(page, name) {
  await page.selectOption('#protocol', 'free');
  await page.locator('#keyboard [data-midi="69"]').click();
  await page.locator('#record').check();
  const canRecord = await page.evaluate(() => typeof MediaRecorder !== 'undefined');
  await page.locator('#start').click();
  const expectedStatus = canRecord ? 'recording locally' : 'recording unavailable';
  await page.waitForFunction(text => document.querySelector('#status').textContent.includes(text), expectedStatus);
  await page.waitForFunction(() => ['#yinNote', '#mpmNote'].every(id => document.querySelector(id).textContent === 'A4'));
  await page.waitForFunction(() => Number.parseInt(document.querySelector('#count').textContent) >= 2);
  await page.waitForFunction(() => Number.parseInt(document.querySelector('#perf').textContent.split(' ')[1]) >= 18);
  await page.locator('#stop').click();
  const session = await readDownload(page, '#json', async path => JSON.parse(await readFile(path, 'utf8')));
  const csv = await readDownload(page, '#csv', path => readFile(path, 'utf8'));
  assert.equal(session.runs.length, 1);
  assert.equal(session.runs[0].targetHopMs, 50);
  assert.equal(session.frames[0].gate, -65);
  assert.ok(session.frames.length > 1);
  assert.match(csv, /"on","69","A4"/);
  assert.match(csv, /"off","69","A4"/);
  assert.ok(session.frames.every(frame => frame.runId === session.runs[0].id));
  const { recording } = session.runs[0];
  if (!canRecord) {
    assert.equal(recording.status, 'failed');
    assert.match(recording.error, /unavailable/);
    assert.equal(await page.locator('#audio').isEnabled(), false);
    console.log('  Recognition, JSON and CSV passed. MediaRecorder unavailable in this engine build.');
    return;
  }
  // If finalization is still pending, read the export again once audio is ready.
  const audio = await readDownload(page, '#audio', async (path, filename) => ({
    filename, size: (await stat(path)).size, path,
  }));
  const finalized = recording.status === 'available' ? recording : (
    await readDownload(page, '#json', async path => JSON.parse(await readFile(path, 'utf8')))
  ).runs[0].recording;
  assert.equal(finalized.status, 'available');
  assert.equal(audio.size, finalized.bytes);
  assert.equal(audio.filename, finalized.filename);
  assert.ok(audio.size > 0);
  if (process.env.PIANO_TEST_AUDIO_OUTPUT && name === 'Chromium desktop') {
    const { copyFile } = await import('node:fs/promises');
    await copyFile(audio.path, process.env.PIANO_TEST_AUDIO_OUTPUT);
  }
  const timings = session.frames.map(frame => frame.processingMs);
  const mean = timings.reduce((sum, value) => sum + value, 0) / timings.length;
  console.log(`  ${finalized.mimeType}, ${audio.size} bytes, ${session.frames.length} frames, ${mean.toFixed(1)} ms mean processing`);

  page.once('dialog', dialog => dialog.dismiss());
  await page.locator('#start').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Listening without recording');
  await page.locator('#stop').click();
  const second = await readDownload(page, '#json', async path => JSON.parse(await readFile(path, 'utf8')));
  assert.equal(second.runs.length, 2);
  assert.equal(second.runs[1].recording.status, 'skipped');
  assert.equal(second.runs[1].offset, second.runs[0].endedAt);
  assert.equal(second.runs[0].recording.filename, audio.filename);
  assert.equal(await page.locator('#audio').isEnabled(), true);
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#reset').click();
  assert.equal(await page.locator('#audio').isEnabled(), false);
  assert.equal(await page.locator('#count').textContent(), '0 events');
}

async function injectRecordedSample(page) {
  const bytes = await readFile(fixture);
  // Use the PCM samples directly. Browser codec availability is unrelated to
  // the microphone flow being tested here.
  let format, pcm;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const type = bytes.toString('ascii', offset, offset + 4);
    const length = bytes.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (type === 'fmt ') format = bytes.subarray(start, start + length);
    if (type === 'data') pcm = bytes.subarray(start, start + length);
    offset = start + length + length % 2;
  }
  assert.ok(format && pcm, 'WAV has format and data chunks');
  assert.equal(format.readUInt16LE(0), 1, 'fixture is PCM');
  assert.equal(format.readUInt16LE(2), 1, 'fixture is mono');
  assert.equal(format.readUInt16LE(14), 16, 'fixture is signed 16-bit PCM');
  const rate = format.readUInt32LE(4);
  const samples = Array.from({ length: pcm.length / 2 }, (_, i) => pcm.readInt16LE(i * 2) / 32768);
  await page.evaluate(({ rate, samples }) => {
    Object.defineProperty(Object.getPrototypeOf(navigator.mediaDevices), 'getUserMedia', {
      configurable: true,
      value: async () => {
        const Audio = window.AudioContext || window.webkitAudioContext;
        const context = new Audio();
        context.resume().catch(() => {});
        const buffer = context.createBuffer(1, samples.length, rate);
        buffer.getChannelData(0).set(samples);
        const source = context.createBufferSource();
        const destination = context.createMediaStreamDestination();
        source.buffer = buffer;
        source.loop = true;
        source.connect(destination);
        source.start();
        return destination.stream;
      },
    });
  }, { rate, samples });
}

let failed = false;
for (const { browser, name, device } of configs) {
  if (process.env.PIANO_TEST_BROWSER && !name.toLowerCase().includes(process.env.PIANO_TEST_BROWSER)) continue;
  const nativeFixture = fixture && browser === chromium;
  const args = nativeFixture ? ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
    '--use-file-for-fake-audio-capture=' + resolve(fixture)] : [];
  let instance, page;
  try {
    instance = await browser.launch({
      args, ...(browser === chromium && process.env.PIANO_CHROMIUM_PATH
        ? { executablePath: process.env.PIANO_CHROMIUM_PATH } : {}),
    });
    const context = await instance.newContext(device ? devices[device] : {});
    page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    const external = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (new URL(request.url()).origin !== new URL(url).origin) external.push(request.url());
    });
    await page.goto(url);
    await layout(page);
    if (fixture) {
      if (!nativeFixture) await injectRecordedSample(page);
      await record(page, name);
      await page.reload();
    }
    await permissionRace(page);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    console.log(name + ': passed');
  } catch (error) {
    console.error(name + ': ' + error.stack);
    if (page && !page.isClosed()) {
      const status = await page.locator('#status').textContent({ timeout: 1000 }).catch(() => '');
      if (status) console.error('  App status: ' + status);
    }
    failed = true;
  } finally {
    await instance?.close();
  }
}
if (failed) process.exitCode = 1;
