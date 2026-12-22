# vid2claude

Record a bug on your phone, narrating as you go. Hand the recording to this app.
Get back a ZIP you can drop into your repository, and Claude Code will know what
you did, what you said, and what the screen showed, in order.

Claude Code cannot watch a video, and a cloud session only sees files that are
committed. This app closes that gap. It is a PWA: install it to your home
screen and it works offline. Everything runs in the browser — **the recording
never leaves the device**, there is no server and there is no account.

## Using it

1. Record with your phone's or laptop's own screen recorder. Talk while you do
   it: say what you are trying to do and what you expected.
2. Open the app, choose the file. On Android, share the recording to the
   installed app instead.
3. Wait. It samples the screen for changes, transcribes your narration on the
   device, and writes the bundle.
4. Download the ZIP and unzip it into your repository, or let the app commit it
   to a branch for you.
5. Tell Claude Code: `Read repro-2026-08-31-1412/README.md and follow it.`

Install [`repo-kit/`](repo-kit/) into the repository you are debugging so Claude
knows how to read a bundle. See that folder's README.

## From a terminal

On a laptop, with the recordings already on disk, there is no reason to click
through the page once per file. `npm run process` does it for you:

```sh
npm install
npm run process -- --out bundles recordings/*.mp4
```

Run one batch at a time; the command serves the app on a fixed port.

Each recording gets a folder under `--out` named after the recording, holding
the same files a downloaded ZIP holds, already unzipped and already checked by
the validator. The command exits non-zero if any recording produced no bundle
or an invalid one, and it never overwrites a folder that is already there.

| Option | Default | Meaning |
| --- | --- | --- |
| `--out <dir>` | required | Where the bundle folders go |
| `--model tiny.en\|base.en\|small.en` | `small.en` | Speech model. A laptop can afford the accurate one |
| `--interval <sec>` | the app's (2) | Fixed frame sampling interval |
| `--cap <n>` | the app's (120) | Most frames in one bundle |
| `--headed` | off | Show the browser while it works |

This is the app itself, not a second implementation: the command serves the
app, opens it in a browser, hands each recording to the file picker and saves
what **Download ZIP** would have saved. The run log is always included as
`debug.log`.

It needs **Google Chrome installed**. Playwright's bundled Chromium is built
without the H.264 and AAC decoders, and those are what every phone recorder
writes, so it refuses the recordings this tool exists for. The speech model is
downloaded from the Hugging Face CDN on every run: the browser profile is
thrown away when the command ends, so nothing is cached between runs.

The folder is named after the recording rather than `repro-YYYY-MM-DD-HHMM`
because that name is the minute the bundle was made, and a batch finishes
several inside one minute. The bundle's own name is still in its `README.md`.

## What comes out

```
repro-2026-08-31-1412/
  README.md          your title and summary, plus the recording's environment
  transcript.md      the narration, one timestamped line per segment
  transcript.json    the same with exact times
  manifest.json      every frame: time, why it was captured, which segment it belongs to
  frames/0001.png    screenshots, in time order
```

Frames are captured at the start of each narration segment, at each visual
change on screen, and at a fixed interval; they are PNG, longest edge 1280 px.
The full contract is in [docs/bundle-format.md](docs/bundle-format.md), and
`npm run validate-bundle -- <zip-or-folder>` checks a bundle against it.

## Why it works this way

- **No recording in the browser.** `getDisplayMedia` is unsupported in Safari on
  iOS, Chrome for Android, Firefox for Android and Samsung Internet, so a web
  page cannot capture a phone's screen. The OS recorder does that job; this app
  only processes what it produced.
- **The file picker is the primary intake.** Share-target registration is a
  Chromium-only manifest feature, so Android gets the share sheet as an
  enhancement and iOS gets the picker.
- **Transcription runs on the device.** Whisper via transformers.js, on WebGPU
  where the browser has it and WebAssembly where it does not.
- **No video in the bundle.** Claude Code reads images and text. The MP4 stays
  on your device unless you commit it yourself.

Sources for each of these, and what is verified versus assumed, are in
[docs/spikes.md](docs/spikes.md). Settings, defaults and the choices behind them
are in [docs/decisions.md](docs/decisions.md). What real recordings have shown,
including the problems still open, is in [docs/field-notes.md](docs/field-notes.md).

## Developing

```sh
npm install
npm run dev            # http://localhost:5173
npm test               # unit tests
npm run typecheck
npm run build          # dist/, a static site

npm run fixtures       # synthetic recordings with known content (needs ffmpeg, espeak-ng)
npm run spikes         # drives the real modules in a real browser, writes docs/spike-results.json
npm run check-pwa      # offline reload and the share-target endpoint, against dist/
npm run process -- --out <dir> <recording>...   # bundles from a terminal, see above
```

`npm run spikes -- --headed` shows the browser. Add `--with-transcription` to
include the model download and a full speech-to-text run.

## When something goes wrong

Every run keeps a log: what the container held, what this device can decode,
what each stage did, and exactly where it stopped. **Copy log** puts it on the
clipboard, **Download log** saves it, and a setting adds it to the bundle as
`debug.log`. Credentials are scrubbed before any of that.

**Analyse only** examines a recording without producing a bundle: container,
codecs, this device's decoding support, whether rotation was applied, seek
probes across the whole file, and whether the audio decodes. It is the thing to
run when a recording is refused, or when the file is too large to send anyone.

## When a recording is refused

Browsers report an unplayable recording as "media error 4" and nothing more.
The app reads the container itself and says which codec the file actually uses,
what this browser can decode, and what to do — with a copyable diagnostic block
behind a Details toggle.

The common case on phones is **HEVC (H.265)**: Android and iPhone recorders
offer it as "high efficiency", and many browsers cannot decode it. Re-record
with the H.264 or "more compatible" setting. The app cannot decode a codec the
browser lacks; it can only tell you which one it is.

## Deploying

`.github/workflows/pages.yml` typechecks, tests, builds, runs the PWA checks
against the built artifact, and deploys it to GitHub Pages on every push to
`main`. It also claims the publishing source: `configure-pages` runs with
`enablement: true`, which sets **Settings → Pages → Source** to GitHub Actions.

That matters more than it sounds. Left on "Deploy from a branch", GitHub
publishes the repository root, and the root `index.html` is the *source*
document — it loads `/src/main.ts`, which no browser can run. Both publishers
then race on every push, and the site flips between a working app and a blank
page depending on which finished last.

The build uses relative URLs throughout, so the app works at a domain root and
under a project subpath such as `https://<user>.github.io/vid2claude/` without
configuration. `npm run check-pwa` serves the built site under a subpath by
default for exactly that reason.

`public/.nojekyll` ships in the artifact so nothing is ever run through Jekyll,
which would drop any path beginning with an underscore. The Actions deployment
path does not run Jekyll at all, and no current asset starts with an
underscore, so today the file changes nothing — it is there so that a future
asset name, or a publishing source switched back to a branch, cannot silently
delete files from the site.

Two notes about Pages specifically:

- It cannot send `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy`
  headers, so the page is not cross-origin isolated and the WebAssembly backend
  runs single-threaded. WebGPU, the path most phones will take, is unaffected.
  A host that can set those two headers makes the WASM fallback faster.
- The app must be served over HTTPS. Service workers (offline use, the Android
  share target) and WebGPU only exist in a secure context. Turn on **Enforce
  HTTPS** in the Pages settings; if a visitor still lands on `http://`, the app
  says what it has lost instead of failing quietly.

The app is a static site: `dist/` can be served from anywhere that speaks
HTTPS. Model weights are fetched from the Hugging Face CDN on first use and
cached by transformers.js; the onnxruntime WebAssembly files are served from
this origin (`public/ort/`, populated by `scripts/copy-ort.mjs`) so no CDN is
involved at inference time. Point `VITE_HF_HOST` at a mirror to remove the CDN
entirely.

## Layout

```
src/
  intake/     file picker, drag and drop, Android share-target receiver
  video/      frame capture and scene-change detection
  audio/      MP4 to 16 kHz mono, Whisper in a worker, segment cleanup
  bundle/     frame planning, the bundle's text files, ZIP writing
  export/     download, Web Share, commit to GitHub
  ui/         the interface
public/sw.js  offline shell and the share-target endpoint
spikes/       assumption checks that run against the real modules
scripts/      the terminal driver (process.ts), the bundle validator, spike and PWA checks
repo-kit/     files to install into the repository you are debugging
```
