<p align="center">
  <strong>🇺🇸 English</strong> &nbsp;|&nbsp; <a href="./README.vi.md">🇻🇳 Tiếng Việt</a>
</p>

# 🎤 Karaoke Maker Studio

A cross-platform **Web & Desktop (Windows, macOS, Linux)** application to **download karaoke/music videos from YouTube**, **preview real-time pitch & tempo shifting**, **match your vocal range via Microphone**, **separate vocals with AI**, **generate or force-align word-level `.LRC` karaoke lyrics**, and **export studio-ready `.MP4` / `.MP3` files** for YouTube, Shorts, and TikTok.

---

## ✨ Key Features

### 1. YouTube Video Loader & Real-Time Pitch Shifting
- **Load YouTube URLs** (`youtube.com/watch?v=...`, `youtu.be/...`, Shorts) in H.264 + AAC MP4 format with local caching by `videoId`.
- **In-App YouTube Sign-In** (Desktop) or `cookies.txt` support for authenticated downloads when YouTube prompts for account verification.
- **Real-time Pitch (`-12` to `+12` semitones, `0.5 st` step) & Tempo (`0.75x – 1.25x`)** powered by Web Audio API (`soundtouchjs`).
- **Quick Presets**: *Deep Male (-3)*, *Slight Down (-1)*, *Original Key (0)*, *Slight Up (+1)*, *High Female (+2)*.
- **Song History**: Automatically remembers your last pitch and tempo settings for each song.

### 2. Mic Vocal Range Detector & Cover Recording
- **Pitch Detection (`pitchy`)**: Sing into your Mic for 5–10 seconds to measure your comfortable vocal range (`minNote – maxNote`), save a **Vocal Profile**, and get an **automatic semitone recommendation** matched to the song's key.
- **Cover Recording Mode**: Record your voice live over the track and automatically mix it with subtle Echo when exporting to MP4.

### 3. Turn Singer MVs into Animated Karaoke Videos
- **AI Vocal Removal (`Demucs` & `UVR / MDX-Net`)**: Choose between **`Demucs (htdemucs)`** and **`audio-separator (UVR-MDX-NET-Inst_HQ_3)`** to split instrumental (`no_vocals.wav`) and vocal (`vocals.wav`) stems — automatically accelerated with NVIDIA CUDA when available.
- **Word-Level Karaoke Lyrics (`.LRC`)**:
  - **Forced Alignment**: Paste accurate lyrics (one line per sentence) and `Whisper` preserves 100% of your spelling while aligning **word-level** timestamps (`<mm:ss.xx>`).
  - **AI Transcription**: Automatically transcribe lyrics from the separated `vocals.wav` stem.
  - **Synced Lyrics Search (LRCLIB)** or direct `.lrc` editing.
- **Smooth Karaoke Subtitles**: Dual-line alternating Left/Right display at 60fps in the player and word-by-word (`\kf`) `.ass` subtitle burn-in via FFmpeg.

### 4. Studio-Grade MP4 / MP3 Export
- **Studio Audio**: Pitch shifting via FFmpeg `rubberband` with optional **`-14 LUFS`** loudness normalization (`loudnorm`).
- **Fast Stream Copy**: Automatically uses `-c:v copy` when video frames, speed, and subtitles don't require re-encoding.
- **Creator Customization**: Trim Start/End, **`16:9` (YouTube)** or **`9:16` (TikTok / Shorts)** aspect ratios, custom **Channel Watermark / Logo**, custom background image, or audio-only **`MP3 320kbps`** export.

### 5. Cross-Platform Desktop App & Built-In Setup Wizard
- Packaged with **Electron** for **Windows** (`.exe`), **Linux** (`.AppImage`, `.deb`), and **macOS** (`.dmg`, `.zip`).
- **Built-In Setup Wizard**: Automatically detects and installs `FFmpeg` (with `librubberband` & `libass`), `yt-dlp`, `Deno` JS Runtime, and an isolated Python 3.12 environment (`uv` + `ai-venv`) for `Whisper`, `Librosa`, `Demucs`, and `audio-separator` (CPU or NVIDIA CUDA).
- **Bilingual UI**: Switch between **English** and **Tiếng Việt** directly from the header.

---

## 🛠 Tech Stack

- **Desktop**: Electron, `electron-builder`, GitHub Actions CI/CD
- **Frontend**: Next.js (App Router, TypeScript), Tailwind CSS, Lucide Icons, `soundtouchjs`, `pitchy`
- **Backend**: Node.js, Express, TypeScript, `yt-dlp-wrap`, `multer`, `zod`, `opentype.js`, Server-Sent Events (SSE)
- **Media & AI Engine**: `FFmpeg` (`librubberband`, `libass`, `libx264`), `Deno`, `uv`, `Python 3.12` (`demucs`, `audio-separator`, `openai-whisper`, `librosa`, `soundfile`)

---

## 📁 Project Structure

```text
karaoke_maker/
├── desktop/                    # Electron shell & Win/Linux/macOS packaging config
├── frontend/                   # Next.js App (web dev port 3000 / static export for desktop)
│   └── src/
│       ├── app/                # Main page & layout
│       ├── components/         # Player, ToneControl, MicPitchDetector, KaraokeCreator, ExportPanel, SetupWizard
│       ├── hooks/              # usePitchShifter, useVocalDetector, useCoverRecorder
│       └── lib/                # API client, i18n & key/pitch analysis helpers
├── backend/                    # Node.js API Server (port 4000 or dynamic port on desktop)
│   ├── scripts/                # Python AI scripts (detect_key.py, separate_vocals*.py, transcribe_lyrics.py)
│   └── src/
│       ├── routes/             # Video, export, setup, and user/lyrics endpoints
│       └── services/           # youtube, ffmpeg, ai, setup, lyrics, storage, watermark
└── package.json                # Root workspace scripts for FE, BE & Desktop
```

---

## 🖥 Desktop App Development & Packaging

### Run Desktop App in Dev Mode
```bash
npm run install:all
npm run build:desktop
npm run desktop:dev
```
Once launched, click **Setup** in the top-right header to automatically install `FFmpeg`, `yt-dlp`, `Deno`, and optional AI libraries.

### Build Installers for Windows / Linux / macOS
- **Local**: `npm run desktop:dist` (builds for your current OS into `desktop/release/`).
- **Cross-Platform (CI/CD)**: Push a `v*` tag to GitHub or trigger **`Build Desktop Apps (Win / Linux / macOS)`** in the **Actions** tab to download installers for all 3 operating systems.

---

## 🌐 Web Development Setup

Requirements: **Node.js `>= 20`** (`v22 LTS`), **FFmpeg** (with `librubberband` and `libass`), **Deno** (for `yt-dlp`), and **Python 3.10–3.13** *(optional for AI features)*.

```bash
git clone -b uat https://github.com/nguyentronghieu061197/karaoke_maker.git
cd karaoke_maker
npm run install:all
npm run dev
```
- **Frontend**: `http://localhost:3000`
- **Backend API**: `http://localhost:4000`

---

## 🎬 Quick Guide: Turn a YouTube Song into Karaoke

1. **Load a Track**: Paste a YouTube link of the original song/MV and load it.
2. **Separate Vocals**: Pick **Demucs (htdemucs)** or **UVR / MDX-Net** to generate clean instrumental and vocal stems.
3. **Create `.LRC` Lyrics**: Paste accurate lyrics for word-level forced alignment, auto-transcribe with Whisper, or search LRCLIB.
4. **Match Your Key**: Adjust pitch (`-12` to `+12` semitones) or use your Mic to detect your vocal range.
5. **Preview**: Play back the video and verify dual-line word-by-word lyrics sync.
6. **Export**: Choose `16:9` or `9:16`, enable `-14 LUFS`, add watermark/background, and export **MP4** or **MP3 320kbps**.
