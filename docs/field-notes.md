# Field notes

What using the tool on real recordings showed, with the numbers. Each entry is a
problem that is still open unless it says otherwise.

## 2026-12-22 — six Android screen recordings, 9 minutes in all

H.264 + AAC, 960x2142, 18 s to 186 s each, one person narrating. Run from a
terminal with `npm run process`, `small.en`, headless Chrome on a laptop, WebGPU.
All six produced a valid bundle: 460 frames, 111 narration segments, 145 MB.

### Frame capture is where the time goes

The 92-second recording took 186 s. From its own `debug.log`:

| Stage | Seconds | Share |
| --- | --- | --- |
| Scan for scene changes | 26 | 14% |
| Transcribe (model load included) | 13 | 7% |
| Capture 95 frames | 146 | 79% |

About 1.5 s per captured frame, against a scan that plays through the whole file
in 26 s. Capture seeks the video element to each planned time. Why each seek
costs that much is **not yet measured**; long keyframe intervals in screen
recordings are the suspect. The direction worth trying first: take the frames
during a forward pass rather than by seeking.

### Narration after a silence is dropped

- A 14-second cut that begins with about 2 s of silence and then has continuous
  speech produced **zero** segments.
- In a full recording, the sentence following a 21-second silence lost its first
  several seconds; another recording lost its final sentence. Cutting the
  stretch out and processing it alone recovered one of the two.
- The run reports success either way. Nothing in the bundle says narration is
  missing, so a reader cannot tell a quiet stretch from a dropped one.

The worker asks for 30-second chunks with a 5-second stride
(`src/audio/worker.ts`). Whether the loss is the chunking, the model's own
no-speech handling, or `normalizeSegments` is not yet established.

A cheap guard that does not need the cause: compare where the audio has energy
against where the transcript has segments, and put a warning in the bundle when
speech-shaped audio has no words.

### Phrases repeat at chunk boundaries

Seen twice in six recordings: the same clause appears at the end of one segment
and the start of the next ("…whatever, we just say chirp" / "…we just say
chirp"), and a sentence transcribed once at 00:40 and again at 00:43.

### The frame cap is reached by a three-minute recording

The 186-second recording produced exactly 120 frames, the cap. Many of them are
the same screen: a menu left open for 15 seconds was captured six times at the
2-second interval. Dropping interval frames that match the previous kept frame
would spend the cap on changes instead.

### Reading a bundle frame by frame is slow for the reader too

460 PNGs is 460 reads. For this run the frames were tiled six to a sheet by
hand, which was enough to follow every recording and cut the reads to about 40.
Contact sheets as part of the bundle, or as a step in `repo-kit`'s skill, would
make that the default.

### The terminal driver uses one fixed port

Two `npm run process` runs at once: the second fails with "Port 5198 is already
in use". It fails loudly, which is right, but the message does not say another
run is the likely cause.
