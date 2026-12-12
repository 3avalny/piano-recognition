# Piano Recognition Lab v0.1

Experimental, browser-based, monophonic piano recognition laboratory. No backend, third-party scripts, login, or audio uploads. Two independent pitch criteria (YIN and McLeod/NSDF) share input preparation and local frequency refinement. Browser compatibility and acoustic accuracy remain unverified.

## Publish

In repository Settings → Pages, choose Deploy from a branch → main → / (root) → Save. Open the HTTPS site shown by GitHub Pages, preferably directly in Safari or Chrome.

## First acoustic test

1. Place the device on a stable stand about 0.5–1 m from the piano. Note the distance and instrument.
2. Select the Middle register protocol. Keep the sustain pedal off. Select mf and optionally enable local recording before Start listening. Grant microphone permission.
3. Tap Begin test. Play the displayed note once, hold approximately one second, release, allow the sound to fade, then tap Next trial. Repeat through C5.
4. Stop. Export JSON, CSV and, if recorded, audio. Export before reloading or beginning another audio recording.
5. Run subsequent sessions for other registers, dynamics, repetition and ambient noise. Clear the session only after exporting.

Intended notes are annotations, not independently verified ground truth. For rigorous evaluation, pair the audio with simultaneous MIDI from a digital piano or manually annotated audio; distinguish note precision/recall from agreement between engines. The event timestamps are frame-based approximations, and repeat? events are experimental. Recording is optional, held in tab memory, and only exported by the user. The browser may apply signal processing even when the application requests that it be disabled. Browser tab visibility is required; switching away stops listening. One audio recording is retained at a time. Do not enter personal or student-identifying information in exports.

## Synthetic smoke test

Run `node test-pitch.mjs`. The same algorithm was evaluated in JavaScript on 352 synthetic signals: all 88 equal-tempered pitches at 44.1 and 48 kHz, pure tones and tones with two added harmonics. YIN: 352/352; MPM: 351/352 (B7 was read as B6 at 44.1 kHz with harmonics). This is not a measured acoustic piano accuracy result. Chords, real attacks, timing, pedal, background noise, and browser performance are not validated.

## Design

- index.html: UI, Web Audio capture, SVG keyboard, frame/event log, optional MediaRecorder and exports.
- pitch.js: pitch estimators.
- test-pitch.mjs: deterministic synthetic smoke test.

No polyphonic recognition, student assessment, or game logic yet. The analysis loop runs on the main browser thread in this initial version; move to a worker/audio pipeline after measuring device performance. No claim of universal device support.
