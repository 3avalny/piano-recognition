# Piano Recognition Lab v0.2.1

An experimental, browser-based lab for comparing two monophonic pitch estimators on acoustic piano. Web Audio analysis and optional MediaRecorder capture run locally in the browser. The app has no backend, account, third-party runtime scripts or audio uploads.

## Run or publish

For local development, run `python3 -m http.server 3000` and open `http://localhost:3000/`. For other devices, use HTTPS so the browser can grant microphone access.

In GitHub **Settings → Pages**, select **Deploy from a branch**, then **main → / (root)**. The existing `.nojekyll` file lets Pages serve the static files directly. No build step or secrets are required. Use the HTTPS address shown by GitHub Pages.

## First acoustic test

1. Place the device on a stable stand about 0.5–1 m from the piano. Note the distance, device, browser and instrument.
2. Select the Middle register protocol. Keep the sustain pedal off, select mf and enable local recording if needed. Tap Start listening and grant microphone permission.
3. Tap Begin test. Play the displayed note once, hold it for about a second, release, and wait for the sound to fade. Tap Next trial and repeat through C5.
4. Stop. Export JSON, CSV and any recorded audio before reloading or replacing the recording. The JSON links the available audio filename to its capture run and records when the app requested recording start and stop.
5. Repeat in other registers, dynamics and noise conditions. Measure single notes before evaluating repetitions or pedal.

Intended notes are annotations. To measure event precision and recall, align the audio against an independently annotated reference or synchronized MIDI where available. Frame and event times are estimates. MediaRecorder start and stop requests are not sample-accurate encoder timestamps. Browser microphone processing can differ from the requested settings. Switching away from the tab stops capture. One audio file is held in tab memory. Avoid personal identifiers in session notes.

## Verification

- `npm test` runs deterministic algorithm and keyboard tests with Node.js 20 or newer. The original 352 labeled synthetic signals now pass on both engines. Additional cases cover detuning at 32 and 96 kHz, silence, DC offset, quiet and out-of-range input, and the layout of every key.
- `npm ci && npx playwright install`, then `npm run test:browser` while the server is running. The suite exercises desktop Chromium, Firefox and WebKit, and mobile viewport, user agent and touch emulation for Pixel 7, iPhone 13 and iPad Pro 11. Linux systems may also need `npx playwright install-deps`. Set `PIANO_TEST_WAV` to a local mono 16-bit PCM WAV from an A4 recording to exercise recognition and export. Chromium replays the file through its test microphone. The other engines receive a Web Audio stream replaying the WAV. Physical microphone permission, audio routing and performance on iOS and Android need device tests.
- To reproduce the offline acoustic comparison, obtain the [Salamander piano recordings used by Tone.js](https://tonejs.github.io/audio/salamander/A4.mp3). Use the original labeled files corresponding to `samples` in `test-acoustic.mjs` (e.g. `Fs7.mp3`), with no pitch shifting. Decode each with `ffmpeg -i A4.mp3 -ac 1 -ar 44100 -f f32le A4.f32`, then run `node test-acoustic.mjs <PCM folder> [gate-dBFS] [gain-dB]`. The optional gain makes it possible to test quieter copies of the same recordings. The evaluation records correct MIDI, other MIDI and missed frames separately.

### Browser results for v0.2

With the labeled acoustic A4 replayed through a test input, desktop Chromium, Chromium with Pixel 7 emulation and desktop Firefox recognized the note and exported JSON, CSV and Opus audio. Playwright's Linux WebKit also recognized A4 and exported JSON and CSV in desktop, iPhone 13 and iPad Pro 11 configurations. That WebKit build had no MediaRecorder. Physical Android, iPhone and iPad checks remain pending.

### Acoustic comparison

23 labeled single-note recordings of the sampled piano, 345 overlapping frames from the same fixed time region. Each version uses its own default gate (−55 dBFS through v0.2, −65 dBFS in v0.2.1). These are frame counts for one instrument and corpus. They do not establish live accuracy, precision/recall of note events or mobile compatibility.

| Version | YIN correct / wrong / no pitch | McLeod correct / wrong / no pitch |
| --- | ---: | ---: |
| v0.1 at `c732e73` | 312 / 2 / 31 | 302 / 1 / 42 |
| v0.2 | 311 / 4 / 30 | 302 / 1 / 42 |
| v0.2.1 | 325 / 5 / 15 | 323 / 4 / 18 |

Both engines missed all 15 C8 frames in that time region. F♯7 remains a source of octave or other pitch errors. A single recording per note and overlapping windows limit the comparison. v0.2.1 missed roughly half as many frames as v0.2 on this corpus and produced a few more wrong note labels. After applying −20 dB of digital gain to the same recordings, both estimators returned 263 correct frames in v0.2.1 versus 211 in v0.2. This tests input level on the existing recordings.

## Technical audit

- **YIN** computes the squared difference over a fixed window, then uses cumulative mean normalization and the first local trough below the threshold. The fallback requires a sufficiently deep local minimum. Frequency interpolation uses the underlying difference curve. The thresholds and fallback are lab choices. See [de Cheveigné and Kawahara, 2002](https://doi.org/10.1121/1.1458024).
- **McLeod** uses the normalized square difference function over the overlapping samples, selects one maximum per positive lobe after the initial lobe, and chooses the earliest peak meeting the relative cutoff and minimum clarity. The v0.1 decimated lag search could pick a multiple of the true period in the upper register. The shared refinement only searched around that candidate. Each engine now interpolates its own curve at native-rate lags. To bound work, both sample pairs with a stride at higher sample rates. The scores are periodicity measures. See McLeod and Wyvill, *A Smarter Way to Find Pitch* (ISMIR 2005).
- **Capture sensitivity** uses a −65 dBFS default gate and a 30 Hz high-pass to reduce rumble. The screen indicates when input is below the gate. The analysis loop targets 50 ms between frames and uses a shorter trailing window for notes from C4 upward when an estimator finds one there. Lower notes still use the full window.
- **Keyboard** covers MIDI 21–108 with 52 white and 36 black keys. Black keys layer over the matching white-key boundaries, and narrow screens scroll horizontally rather than shrinking all 88 keys into the viewport.
- **Capture and exports** handle late permission responses, stopping while permission is pending, track disconnection and recorder failures. Replacing a recording preserves the previous file until a new file is available. JSON retains per-frame data and run metadata. CSV exports note events.

The analysis still runs on the main thread. The app reports processing time and frame gaps to support measurement on real devices. Chords, attack timing, repeated-note detection, pedal, and performance across instruments and rooms remain open validation areas.
