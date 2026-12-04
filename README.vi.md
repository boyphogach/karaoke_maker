<p align="center">
  <a href="./README.md">🇺🇸 English</a> &nbsp;|&nbsp; <strong>🇻🇳 Tiếng Việt</strong>
</p>

# 🎤 Karaoke Maker Studio

Ứng dụng web & desktop (Windows, macOS, Linux) giúp **tải video karaoke / MV từ YouTube**, **nghe thử chỉnh tone real-time** theo đúng quãng giọng của bạn, **dò tông giọng qua Micro**, **tách giọng ca sĩ bằng AI**, **tự tạo hoặc căn chuẩn chữ chạy karaoke (`.LRC`)** và **xuất video `.MP4` / `.MP3`** chất lượng cao sẵn sàng đăng lên kênh cá nhân (YouTube, Shorts, TikTok).

---

## ✨ Tính năng chính

### 1. Tải video YouTube & Nghe thử Tone Real-time
- **Nạp URL YouTube** (`youtube.com/watch?v=...`, `youtu.be/...`, Shorts) tự động tải định dạng MP4 (H.264 + AAC) và lưu cache theo `videoId`.
- **Đăng nhập YouTube trong App** (Desktop) hoặc dùng `cookies.txt` để xác thực khi YouTube yêu cầu kiểm tra tài khoản.
- **Chỉnh tone trực tiếp (`-12` đến `+12` nửa cung, bước `0.5 st`)** và **tốc độ (`0.75x – 1.25x`)** bằng Web Audio API (`soundtouchjs`) — nghe thử ngay trước khi xuất file.
- **Preset nhanh**: *Nam trầm (-3)*, *Hạ nhẹ (-1)*, *Tone gốc (0)*, *Tăng nhẹ (+1)*, *Nữ cao (+2)*.
- **Lưu lịch sử bài hát**: Tự động ghi nhớ mức tone và tốc độ lần cuối bạn đã chỉnh cho từng bài.

### 2. Dò tông giọng qua Micro & Thu âm Cover
- **Dò tông giọng (`pitchy`)**: Bật Mic hát thử 5–10 giây để đo nốt nhạc theo thời gian thực, xác định quãng giọng thoải mái (`minNote – maxNote`), lưu **Profile giọng** và **tự động gợi ý số nửa cung** khớp với tông gốc (Key) của bài hát.
- **Thu âm Cover Mode**: Ghi âm giọng hát trực tiếp qua Mic khi phát nhạc, tự động trộn vào nhạc beat kèm hiệu ứng Echo nhẹ khi xuất MP4.

### 3. Biến MV ca sĩ thành Video Karaoke có chữ chạy
- **Tách giọng ca sĩ bằng AI (`Demucs` & `UVR / MDX-Net`)**: Hỗ trợ chọn giữa **`Demucs (htdemucs)`** và **`audio-separator (UVR-MDX-NET-Inst_HQ_3)`** để tách riêng nhạc beat (`no_vocals.wav`) và track giọng hát (`vocals.wav`) — tự động dùng GPU CUDA nếu có.
- **Tạo & Căn chuẩn lời Karaoke từng từ (Word-level Sync)**:
  - **Căn chuẩn theo lời có sẵn (Forced Alignment)**: Dán lời bài hát chuẩn (mỗi câu 1 dòng), AI (`Whisper`) giữ nguyên 100% chính tả và tự căn timestamp **từng từ** theo đúng nhịp ngân/ngắt của ca sĩ (xuất dạng Enhanced LRC `<mm:ss.xx>`).
  - **AI tự nghe & tạo lời**: Tự nhận diện từng từ từ giọng hát (ưu tiên track `vocals.wav` đã tách để đạt độ chính xác cao).
  - **Tìm lời đồng bộ (LRCLIB)** hoặc nạp/sửa trực tiếp file `.lrc`.
- **Chữ chạy chuẩn Karaoke**: Hiển thị 2 dòng so le Trái/Phải mượt 60fps trên trình phát và đốt chữ chạy từng từ (`\kf`) vào video MP4 qua bộ lọc `.ass` của FFmpeg.

### 4. Xuất MP4 / MP3 chuẩn Kênh Cá Nhân
- **Âm thanh phòng thu**: Đổi tone bằng FFmpeg `rubberband`, tuỳ chọn chuẩn hoá âm lượng **`-14 LUFS`** (`loudnorm`) chuẩn YouTube.
- **Xuất siêu tốc**: Tự động dùng `-c:v copy` giữ nguyên video gốc khi không đổi tốc độ/khung hình/chữ chạy.
- **Tuỳ biến cho kênh**: Cắt đoạn (`Trim Start/End`), xuất khung ngang **`16:9` (YouTube)** hoặc khung dọc **`9:16` (TikTok / Shorts)**, gắn **Watermark tên kênh / logo**, hoặc xuất riêng audio **`MP3 320kbps`**.

### 5. Ứng dụng Desktop đa nền tảng & Trình cài đặt gói (Setup Wizard)
- Đóng gói bằng **Electron** cho **Windows** (`.exe`), **Linux** (`.AppImage`, `.deb`), và **macOS** (`.dmg`, `.zip`).
- Tích hợp sẵn **Setup Wizard** ngay trong app: tự động kiểm tra và tải `FFmpeg` (có `librubberband` & `libass`), `yt-dlp`, `Deno` JS Runtime, và tạo môi trường Python độc lập (`uv` + `ai-venv`) để cài `Whisper`, `Librosa`, `Demucs`, `audio-separator` (hỗ trợ CPU hoặc GPU NVIDIA CUDA).
- Hỗ trợ chuyển đổi ngôn ngữ **Tiếng Việt / English** trực tiếp trên giao diện.

---

## 🛠 Công nghệ sử dụng

- **Desktop**: Electron, `electron-builder`, GitHub Actions CI/CD
- **Frontend**: Next.js (App Router, TypeScript), Tailwind CSS, Lucide Icons, `soundtouchjs`, `pitchy`
- **Backend**: Node.js, Express, TypeScript, `yt-dlp-wrap`, `multer`, `zod`, `opentype.js`, Server-Sent Events (SSE)
- **Media & AI Engine**: `FFmpeg` (có `librubberband`, `libass`, `libx264`), `Deno`, `uv`, `Python 3.12` (`demucs`, `audio-separator`, `openai-whisper`, `librosa`, `soundfile`)

---

## 📁 Cấu trúc thư mục

```text
karaoke_maker/
├── desktop/                    # Electron shell & cấu hình đóng gói Win/Linux/macOS
├── frontend/                   # Next.js App (web dev port 3000 / static export cho desktop)
│   └── src/
│       ├── app/                # Trang chính & layout
│       ├── components/         # Player, ToneControl, MicPitchDetector, KaraokeCreator, ExportPanel, SetupWizard
│       ├── hooks/              # usePitchShifter, useVocalDetector, useCoverRecorder
│       └── lib/                # API client, i18n & thuật toán phân tích Key/Pitch
├── backend/                    # Node.js API Server (port 4000 hoặc port động trên desktop)
│   ├── scripts/                # Script Python AI (detect_key.py, separate_vocals*.py, transcribe_lyrics.py)
│   └── src/
│       ├── routes/             # API video, export, setup, history/profile/lyrics
│       └── services/           # youtube, ffmpeg, ai, setup, lyrics, storage, watermark
└── package.json                # Root scripts chạy FE, BE & Desktop
```

---

## 🖥 Chạy & Đóng gói Desktop App

### Chạy thử Desktop App ở chế độ phát triển
```bash
npm run install:all
npm run build:desktop
npm run desktop:dev
```
Khi app mở lên, bấm **Môi trường (Setup)** ở góc trên để tự động cài đặt `FFmpeg`, `yt-dlp`, `Deno` và các gói AI nếu cần.

### Đóng gói cho Windows / Linux / macOS
- **Local**: `npm run desktop:dist` (đóng gói cho hệ điều hành đang dùng vào `desktop/release/`).
- **Đa nền tảng (CI/CD)**: Đẩy tag `v*` lên GitHub hoặc chạy workflow **`Build Desktop Apps (Win / Linux / macOS)`** trong tab **Actions** để tải bộ cài cho cả 3 hệ điều hành.

---

## 🌐 Cài đặt & Chạy chế độ Web Dev

Yêu cầu: **Node.js `>= 20`** (`v22 LTS`), **FFmpeg** (có `librubberband` và `libass`), **Deno** (cho `yt-dlp`), và **Python 3.10–3.13** *(tuỳ chọn cho tính năng AI)*.

```bash
git clone -b uat https://github.com/nguyentronghieu061197/karaoke_maker.git
cd karaoke_maker
npm run install:all
npm run dev
```
- **Frontend**: `http://localhost:3000`
- **Backend API**: `http://localhost:4000`

---

## 🎬 Hướng dẫn: Chuyển bài hát gốc trên YouTube thành Karaoke

1. **Nạp bài hát**: Dán link YouTube của bản gốc có lời rồi tải video.
2. **Tách giọng ca sĩ**: Chọn engine **Demucs (htdemucs)** hoặc **UVR / MDX-Net** và bấm tách giọng.
3. **Tạo lời `.LRC`**: Dán lời chuẩn để AI căn timestamp từng từ (chính xác nhất), để AI tự nghe, hoặc tìm trên LRCLIB.
4. **Chỉnh tone**: Kéo thanh tone (`-12` đến `+12` nửa cung) hoặc bật Micro để dò tông giọng.
5. **Nghe thử**: Kiểm tra lời chạy 2 dòng so le và nhịp nhạc.
6. **Xuất file**: Chọn khung `16:9` hoặc `9:16`, bật `-14 LUFS`, thêm watermark/background nếu muốn và xuất **MP4** hoặc **MP3 320kbps**.
