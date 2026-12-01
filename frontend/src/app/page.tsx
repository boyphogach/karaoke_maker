'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic2, Music4, PlayCircle, Sliders } from 'lucide-react';
import { ExportPanel } from '@/components/ExportPanel';
import { KaraokeCreatorPanel } from '@/components/KaraokeCreatorPanel';
import { KaraokePlayer } from '@/components/KaraokePlayer';
import { MicPitchDetector } from '@/components/MicPitchDetector';
import { ToneControlPanel } from '@/components/ToneControlPanel';
import { UrlInputBar } from '@/components/UrlInputBar';
import { useCoverRecorder } from '@/hooks/useCoverRecorder';
import { usePitchShifter } from '@/hooks/usePitchShifter';
import {
  fetchHistory,
  fetchVocalProfile,
  getAiStatus,
  loadYoutubeVideo,
  resolveBackendUrl,
  saveVocalProfile,
} from '@/lib/api';
import type { LoadedVideo, SongHistoryItem, VocalProfile } from '@/types';

export default function HomePage() {
  const [video, setVideo] = useState<LoadedVideo | null>(null);
  const [isLoadingVideo, setIsLoadingVideo] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [semitones, setSemitones] = useState(0);
  const [tempo, setTempo] = useState(1);
  const [volume, setVolume] = useState(1);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  const [useVocalRemoved, setUseVocalRemoved] = useState(false);
  const [lrcContent, setLrcContent] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [watermarkText, setWatermarkText] = useState('');

  const [history, setHistory] = useState<SongHistoryItem[]>([]);
  const [savedProfile, setSavedProfile] = useState<VocalProfile | null>(null);
  const [demucsAvailable, setDemucsAvailable] = useState(false);
  const [audioSeparatorAvailable, setAudioSeparatorAvailable] = useState(false);
  const [whisperAvailable, setWhisperAvailable] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const coverRecorder = useCoverRecorder();

  useEffect(() => {
    void fetchHistory().then(setHistory).catch(() => {});
    void fetchVocalProfile().then(setSavedProfile).catch(() => {});
    void getAiStatus()
      .then((res) => {
        setDemucsAvailable(res.demucsAvailable);
        setAudioSeparatorAvailable(res.audioSeparatorAvailable);
        setWhisperAvailable(res.whisperAvailable);
      })
      .catch(() => {});
  }, []);

  const handleLoadUrl = useCallback(async (url: string, presetTone?: number, presetTempo?: number) => {
    setIsLoadingVideo(true);
    setLoadError(null);
    try {
      const loaded = await loadYoutubeVideo(url);
      setVideo(loaded);
      setSemitones(presetTone ?? 0);
      setTempo(presetTempo ?? 1);
      setTrimStart(0);
      setTrimEnd(Math.ceil(loaded.duration || 0));
      setUseVocalRemoved(false);
      setLrcContent('');
      coverRecorder.clearRecording();
      void fetchHistory().then(setHistory).catch(() => {});
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Không thể tải video YouTube');
    } finally {
      setIsLoadingVideo(false);
    }
  }, [coverRecorder]);

  const handleBeatReady = useCallback(() => {
    setVideo((prev) =>
      prev
        ? {
            ...prev,
            hasVocalRemoved: true,
            beatUrl: `/api/videos/${prev.id}/beat`,
          }
        : null
    );
  }, []);

  const audioSourceUrl = video
    ? useVocalRemoved && video.beatUrl
      ? resolveBackendUrl(video.beatUrl)
      : resolveBackendUrl(video.streamUrl)
    : null;

  const pitchEnabled = semitones !== 0 || tempo !== 1 || useVocalRemoved;

  const { isDecoding, detectedKey } = usePitchShifter({
    videoRef,
    audioSourceUrl,
    semitones,
    tempo,
    volume,
    enabled: pitchEnabled,
  });

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b border-[#312E81]/60 bg-[#0F0F23]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#4338CA] to-[#22C55E] flex items-center justify-center shadow-lg shadow-[#22C55E]/20">
              <Mic2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl tracking-wide text-[#F8FAFC]">
                Karaoke Maker Studio
              </h1>
              <p className="text-[11px] text-[#94A3B8] hidden sm:block">
                Chỉnh tone YouTube real-time • Dò tông giọng Mic • Tách giọng AI • Xuất MP4
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
            {savedProfile && (
              <span className="px-3 py-1 rounded-full bg-[#1B1B30] border border-[#312E81] text-[#F8FAFC]">
                Giọng: <strong className="text-[#22C55E]">{savedProfile.centerNote}</strong>
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        <UrlInputBar
          onLoadUrl={(u) => handleLoadUrl(u)}
          isLoading={isLoadingVideo}
          history={history}
          onSelectHistory={(item) =>
            handleLoadUrl(item.youtubeUrl, item.lastSemitones, item.lastTempo)
          }
        />

        {loadError && (
          <div className="p-4 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/40 text-sm text-[#EF4444]">
            {loadError}
          </div>
        )}

        {!video ? (
          <div className="bg-[#1B1B30] border border-[#312E81] rounded-2xl p-8 sm:p-12 text-center space-y-6">
            <div className="w-16 h-16 rounded-2xl bg-[#4338CA]/20 border border-[#4338CA]/50 flex items-center justify-center mx-auto">
              <Music4 className="w-8 h-8 text-[#22C55E]" />
            </div>
            <div className="max-w-xl mx-auto space-y-2">
              <h2 className="text-2xl text-[#F8FAFC]">
                Hát đúng tone, xuất video chuẩn kênh cá nhân
              </h2>
              <p className="text-sm text-[#94A3B8]">
                Dán link video karaoke hoặc MV YouTube ở trên để bắt đầu. Bạn có thể nghe thử khi tăng/giảm tone ngay lập tức, dùng Mic dò tông giọng, tách giọng AI hoặc thu âm Cover rồi xuất ra MP4.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl mx-auto pt-2 text-left">
              <div className="p-4 rounded-xl bg-[#0F0F23] border border-[#312E81]/60">
                <PlayCircle className="w-5 h-5 text-[#22C55E] mb-2" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">1. Nạp link YouTube</h3>
                <p className="text-xs text-[#94A3B8] mt-1">
                  Hỗ trợ video karaoke, lyric video và MV ca nhạc chuẩn H.264.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#0F0F23] border border-[#312E81]/60">
                <Sliders className="w-5 h-5 text-[#22C55E] mb-2" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">2. Dò giọng & Chỉnh tone</h3>
                <p className="text-xs text-[#94A3B8] mt-1">
                  Tăng/giảm -12 đến +12 nửa cung real-time hoặc bật Mic để gợi ý tone tự động.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#0F0F23] border border-[#312E81]/60">
                <Mic2 className="w-5 h-5 text-[#22C55E] mb-2" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">3. Tách giọng & Xuất MP4</h3>
                <p className="text-xs text-[#94A3B8] mt-1">
                  Chuẩn hoá -14 LUFS, gắn watermark, chữ chạy LRC và tải MP4/MP3.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Player + Karaoke Creator + Export */}
            <div className="lg:col-span-7 space-y-6">
              <KaraokePlayer
                video={video}
                videoRef={videoRef}
                streamSrc={resolveBackendUrl(video.streamUrl)}
                semitones={semitones}
                tempo={tempo}
                useVocalRemoved={useVocalRemoved}
                isDecodingAudio={isDecoding}
                detectedKey={detectedKey}
                lrcContent={lrcContent}
                aspectRatio={aspectRatio}
                watermarkText={watermarkText}
                onTimeUpdate={setCurrentTime}
              />

              <KaraokeCreatorPanel
                video={video}
                demucsAvailable={demucsAvailable}
                audioSeparatorAvailable={audioSeparatorAvailable}
                whisperAvailable={whisperAvailable}
                useVocalRemoved={useVocalRemoved}
                onToggleVocalRemoved={setUseVocalRemoved}
                onBeatReady={handleBeatReady}
                lrcContent={lrcContent}
                onLrcChange={setLrcContent}
              />
            </div>

            {/* Right Column: Tone Controls + Mic Detector + Export */}
            <div className="lg:col-span-5 space-y-6">
              <ToneControlPanel
                semitones={semitones}
                onSemitonesChange={setSemitones}
                tempo={tempo}
                onTempoChange={setTempo}
                volume={volume}
                onVolumeChange={setVolume}
                trimStart={trimStart}
                trimEnd={trimEnd}
                duration={video.duration}
                currentTime={currentTime}
                onTrimChange={(s, e) => {
                  setTrimStart(s);
                  setTrimEnd(e);
                }}
              />

              <MicPitchDetector
                detectedKey={detectedKey}
                savedProfile={savedProfile}
                onSaveProfile={async (p) => {
                  const saved = await saveVocalProfile(p);
                  setSavedProfile(saved);
                }}
                onApplySuggestedTone={setSemitones}
                coverRecorder={coverRecorder}
              />

              <ExportPanel
                video={video}
                semitones={semitones}
                tempo={tempo}
                trimStart={trimStart}
                trimEnd={trimEnd}
                useVocalRemoved={useVocalRemoved}
                lrcContent={lrcContent}
                aspectRatio={aspectRatio}
                onAspectRatioChange={setAspectRatio}
                watermarkText={watermarkText}
                onWatermarkChange={setWatermarkText}
                coverAudioFilename={coverRecorder.uploadedFilename}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
