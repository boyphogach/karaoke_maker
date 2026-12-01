# 🎤 Karaoke Maker Studio

Ứng dụng web giúp **tải video karaoke / MV từ YouTube**, **nghe thử chỉnh tone real-time** theo đúng quãng giọng của bạn, **dò tông giọng qua Micro**, **tách giọng ca sĩ bằng AI**, **tự tạo hoặc căn chuẩn chữ chạy karaoke (`.LRC`)** và **xuất video `.MP4` / `.MP3`** chất lượng cao sẵn sàng đăng lên kênh cá nhân (YouTube, Shorts, TikTok).

---

## ✨ Tính năng chính

### 1. Tải video YouTube & Nghe thử Tone Real-time
- **Nạp URL YouTube** (`youtube.com/watch?v=...`, `youtu.be/...`, Shorts) tự động tải định dạng MP4 (H.264 + AAC) và lưu cache theo `videoId`.
- **Chỉnh tone trực tiếp (`-12` đến `+12` nửa cung, bước `0.5 st`)** và **tốc độ (`0.75x – 1.25x`)** bằng Web Audio API (`soundtouchjs`) — nghe thử ngay trên trình duyệt trước khi xuất file.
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
- **Chữ chạy chuẩn Karaoke**: Hiển thị 2 dòng so le Trái/Phải mượt 60fps trên trình phát web và đốt chữ chạy từng từ (`\kf`) vào video MP4 qua bộ lọc `.ass` của FFmpeg.

### 4. Xuất MP4 / MP3 chuẩn Kênh Cá Nhân
- **Âm thanh phòng thu**: Đổi tone bằng FFmpeg `rubberband`, tuỳ chọn chuẩn hoá âm lượng **`-14 LUFS`** (`loudnorm`) chuẩn YouTube.
- **Xuất siêu tốc**: Tự động dùng `-c:v copy` giữ nguyên video gốc khi không đổi tốc độ/khung hình/chữ chạy.
- **Tuỳ biến cho kênh**: Cắt đoạn (`Trim Start/End`), xuất khung ngang **`16:9` (YouTube)** hoặc khung dọc **`9:16` (TikTok / Shorts)**, gắn **Watermark tên kênh**, hoặc xuất riêng audio **`MP3 320kbps`**.

---

## 🛠 Công nghệ sử dụng

- **Frontend**: Next.js (App Router, TypeScript), Tailwind CSS, Lucide Icons, `soundtouchjs`, `pitchy`
- **Backend**: Node.js, Express, TypeScript, `yt-dlp-wrap`, `multer`, `zod`, Server-Sent Events (SSE)
- **Media & AI Engine**: `FFmpeg` (có `librubberband`, `libass`, `libx264`), `Python 3` (`demucs`, `soundfile`, `openai-whisper`)

---

## 📁 Cấu trúc thư mục

```text
karaoke_maker/
├── frontend/                   # Next.js App (port 3000)
│   └── src/
│       ├── app/                # Trang chính & layout
│       ├── components/         # Player, ToneControl, MicPitchDetector, KaraokeCreator, ExportPanel
│       ├── hooks/              # usePitchShifter, useVocalDetector, useCoverRecorder
│       └── lib/                # API client & thuật toán phân tích Key/Pitch
├── backend/                    # Node.js API Server (port 4000)
│   ├── scripts/                # Script Python AI (separate_vocals.py, transcribe_lyrics.py)
│   └── src/
│       ├── routes/             # API video, export, history/profile/lyrics
│       └── services/           # youtube, ffmpeg, ai, lyrics, storage
└── package.json                # Root scripts chạy song song FE & BE
```

---

## ⚙️ Yêu cầu môi trường & Cài đặt

Project yêu cầu:
1. **Node.js** `>= 20` (khuyên dùng `v22 LTS`) và `npm`
2. **FFmpeg** (bản có sẵn `librubberband` và `libass`)
3. **Python** `3.10 – 3.13` *(chỉ bắt buộc nếu dùng tính năng Tách giọng AI & Tạo lời `.LRC`)*

---

### 1. Cài đặt công cụ hệ thống theo từng Hệ điều hành

#### 🪟 Windows
1. **Cài Node.js & Python**: Tải bản LTS tại [nodejs.org](https://nodejs.org/) và [python.org](https://www.python.org/) (khi cài Python nhớ tick **Add python.exe to PATH**).
2. **Cài FFmpeg** (chọn bản `full` hoặc `essentials` có `rubberband` & `libass` — khuyến nghị `gyan.dev`):
   ```powershell
   winget install Gyan.FFmpeg
   ```
   *(Sau khi cài, mở lại terminal mới và kiểm tra bằng `ffmpeg -version`).*
3. **Cài thư viện AI Python** *(tuỳ chọn cho tách giọng & tạo `.LRC`)*:
   ```powershell
   pip install demucs soundfile openai-whisper "audio-separator[cpu]"
   ```
   *(Nếu máy có GPU NVIDIA CUDA như GTX 1660 Super, cài thêm `audio-separator[gpu]` và PyTorch bản CUDA để chạy nhanh gấp 5–15 lần).*

#### 🍎 macOS
1. **Cài Homebrew** (nếu chưa có) tại [brew.sh](https://brew.sh/).
2. **Cài Node.js, Python & FFmpeg**:
   ```bash
   brew install node python@3.12 ffmpeg
   ```
   *(Kiểm tra `ffmpeg -filters | grep rubberband` để đảm bảo FFmpeg hỗ trợ `rubberband`).*
3. **Cài thư viện AI Python** *(khuyên dùng virtualenv để tránh lỗi PEP 668 trên macOS)*:
   ```bash
   python3 -m venv ~/.venvs/karaoke
   source ~/.venvs/karaoke/bin/activate
   pip install demucs soundfile openai-whisper
   ```
   *(Lưu ý: Kích hoạt virtualenv này trước khi chạy `npm run dev` để backend tìm thấy `python` có `demucs` và `whisper`).*

#### 🐧 Linux (Ubuntu / Debian)
1. **Cài Node.js `v22`**:
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
   sudo apt-get install -y nodejs
   ```
2. **Cài FFmpeg & Python**:
   ```bash
   sudo apt-get update
   sudo apt-get install -y ffmpeg librubberband2 libass9 python3 python3-pip python3-venv
   ```
3. **Cài thư viện AI Python**:
   ```bash
   python3 -m venv ~/.venvs/karaoke
   source ~/.venvs/karaoke/bin/activate
   pip install demucs soundfile openai-whisper
   ```

---

### 2. Cài đặt dependencies & Chạy dự án

Clone repo và chuyển sang nhánh `uat`:
```bash
git clone -b uat https://github.com/nguyentronghieu061197/karaoke_maker.git
cd karaoke_maker
```

Cài đặt toàn bộ packages cho Root, Frontend và Backend:
```bash
npm run install:all
```

Chạy chế độ phát triển (khởi động đồng thời Frontend + Backend):
```bash
npm run dev
```
- **Frontend**: `http://localhost:3000`
- **Backend API**: `http://localhost:4000`

Build production (kiểm tra TypeScript & Next.js):
```bash
npm run build
```

---

## 💡 Lưu ý khi sử dụng
- **Lần đầu tải video YouTube**: Backend sẽ tự động tải `yt-dlp` vào `backend/bin/`. Nếu mạng chậm, lần đầu có thể mất thêm vài giây.
- **Lần đầu chạy Tách giọng AI (`Demucs`) hoặc Tạo lời (`Whisper`)**: Python sẽ tải weights model về cache cục bộ (`~/.cache/`). Từ lần thứ 2 trở đi sẽ chạy trực tiếp không cần tải lại.
- **Quyền Micro trên trình duyệt**: Tính năng *Dò tông giọng* và *Thu âm Cover* yêu cầu cấp quyền Micro cho `localhost:3000`.
- **Dọn dẹp file tạm**: File xuất (`.mp4`/`.mp3`) và bản thu Cover trong `backend/storage/` được tự động dọn định kỳ nếu quá 12 giờ.
