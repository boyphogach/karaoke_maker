'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Mic2, Music4, PlayCircle, Sliders, Stamp, Type, Wand2, Wrench } from 'lucide-react';
import { ExportPanel } from '@/components/ExportPanel';
import { DEFAULT_BACKGROUND, type BackgroundState } from '@/lib/background';
import { KaraokeCreatorPanel } from '@/components/KaraokeCreatorPanel';
import { KaraokePlayer } from '@/components/KaraokePlayer';
import { MicPitchDetector } from '@/components/MicPitchDetector';
import { ToneControlPanel } from '@/components/ToneControlPanel';
import { UrlInputBar } from '@/components/UrlInputBar';
import { SetupWizardModal } from '@/components/SetupWizardModal';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { useI18n } from '@/lib/i18n';
import { useCoverRecorder } from '@/hooks/useCoverRecorder';
import { usePitchShifter } from '@/hooks/usePitchShifter';
import { LyricStylePanel } from '@/components/LyricStylePanel';
import { WatermarkPanel } from '@/components/WatermarkPanel';
import {
  DEFAULT_WATERMARK,
  loadWatermark,
  saveWatermark,
  type WatermarkStyle,
} from '@/lib/watermark';
import {
  DEFAULT_LYRIC_STYLE,
  loadLyricStyle,
  saveLyricStyle,
  type LyricStyle,
} from '@/lib/lyricStyle';
import type { DetectedKey } from '@/lib/music';
import {
  fetchHistory,
  fetchSetupStatus,
  fetchSongKey,
  fetchVocalProfile,
  getAiStatus,
  loadYoutubeVideo,
  resolveBackendUrl,
  saveVocalProfile,
} from '@/lib/api';
import type { LoadedVideo, SetupStatus, SongHistoryItem, VocalProfile } from '@/types';

type TabId = 'tone' | 'beat' | 'lyrics' | 'watermark' | 'export';

const TABS: { id: TabId; label: string; Icon: typeof Sliders }[] = [
  { id: 'tone', label: 'Chỉnh tone', Icon: Sliders },
  { id: 'beat', label: 'Tách beat & tạo lời', Icon: Wand2 },
  { id: 'lyrics', label: 'Chỉnh lời', Icon: Type },
  { id: 'watermark', label: 'Watermark', Icon: Stamp },
  { id: 'export', label: 'Xuất', Icon: Download },
];

export default function HomePage() {
  const { tr } = useI18n();
  const [activeTab, setActiveTab] = useState<TabId>('tone');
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
  const [background, setBackground] = useState<BackgroundState>(DEFAULT_BACKGROUND);
  const [watermark, setWatermark] = useState<WatermarkStyle>(DEFAULT_WATERMARK);
  const [watermarkLoaded, setWatermarkLoaded] = useState(false);
  useEffect(() => {
    setWatermark(loadWatermark());
    setWatermarkLoaded(true);
  }, []);
  useEffect(() => {
    if (watermarkLoaded) saveWatermark(watermark);
  }, [watermark, watermarkLoaded]);
  const [lyricStyle, setLyricStyle] = useState<LyricStyle>(DEFAULT_LYRIC_STYLE);
  const [lyricStyleLoaded, setLyricStyleLoaded] = useState(false);

  // localStorage only exists in the browser, so load the saved style after mount
  useEffect(() => {
    setLyricStyle(loadLyricStyle());
    setLyricStyleLoaded(true);
  }, []);
  useEffect(() => {
    if (lyricStyleLoaded) saveLyricStyle(lyricStyle);
  }, [lyricStyle, lyricStyleLoaded]);

  const [history, setHistory] = useState<SongHistoryItem[]>([]);
  const [savedProfile, setSavedProfile] = useState<VocalProfile | null>(null);
  const [demucsAvailable, setDemucsAvailable] = useState(false);
  const [audioSeparatorAvailable, setAudioSeparatorAvailable] = useState(false);
  const [whisperAvailable, setWhisperAvailable] = useState(false);
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);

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
    void fetchSetupStatus()
      .then((res) => {
        setSetupStatus(res);
        if (!res.coreReady) {
          setSetupOpen(true);
        }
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

  // Backend (librosa) key is more accurate; the in-browser estimate is only a fallback.
  const [serverKey, setServerKey] = useState<DetectedKey | null>(null);
  const videoId = video?.id ?? null;
  useEffect(() => {
    setServerKey(null);
    if (!videoId) return;
    let cancelled = false;
    void fetchSongKey(videoId)
      .then((k) => {
        if (!cancelled) setServerKey(k);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [videoId]);

  const { isDecoding, detectedKey: browserKey } = usePitchShifter({
    videoRef,
    audioSourceUrl,
    semitones,
    tempo,
    volume,
    enabled: pitchEnabled,
  });
  const detectedKey = serverKey ?? browserKey;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b border-[#312E81]/60 bg-[#0F0F23]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-16 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#4338CA] to-[#22C55E] flex items-center justify-center shadow-lg shadow-[#22C55E]/20">
              <Mic2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl tracking-wide text-[#F8FAFC]">
                Karaoke Maker Studio
              </h1>
              <p className="text-[11px] text-[#94A3B8] hidden sm:block">
                {tr(
                  'Chỉnh tone YouTube real-time • Dò tông giọng Mic • Tách giọng AI • Xuất MP4',
                  'Real-time YouTube Pitch Shifter • Mic Pitch Matcher • AI Vocal Remover • MP4 Export'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#94A3B8]">
            {savedProfile && (
              <span className="hidden lg:inline px-3 py-1 rounded-full bg-[#1B1B30] border border-[#312E81] text-[#F8FAFC]">
                {tr('Giọng:', 'Voice:')} <strong className="text-[#22C55E]">{savedProfile.centerNote}</strong>
              </span>
            )}
            <UrlInputBar
              onLoadUrl={(u) => handleLoadUrl(u)}
              isLoading={isLoadingVideo}
              history={history}
              onSelectHistory={(item) =>
                handleLoadUrl(item.youtubeUrl, item.lastSemitones, item.lastTempo)
              }
            />
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              title={tr('Cài đặt môi trường & gói cần thiết', 'Environment & Dependency Setup')}
              className="relative shrink-0 h-10 px-3 rounded-xl bg-[#1B1B30] border border-[#312E81] hover:border-[#4338CA] text-[#F8FAFC] flex items-center gap-1.5 transition cursor-pointer"
            >
              <Wrench className="w-4 h-4 text-[#22C55E]" />
              <span className="hidden md:inline text-xs font-medium">{tr('Môi trường', 'Setup')}</span>
              {setupStatus && !setupStatus.coreReady && (
                <span
                  className="w-2 h-2 rounded-full bg-[#F59E0B]"
                  aria-label={tr('Thiếu công cụ lõi', 'Missing core tools')}
                />
              )}
            </button>
            <LanguageSwitcher />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">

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
                {tr('Hát đúng tone, xuất video chuẩn kênh cá nhân', 'Sing in your key, export studio-ready videos')}
              </h2>
              <p className="text-sm text-[#94A3B8]">
                {tr(
                  'Dán link video karaoke hoặc MV YouTube ở trên để bắt đầu. Bạn có thể nghe thử khi tăng/giảm tone ngay lập tức, dùng Mic dò tông giọng, tách giọng AI hoặc thu âm Cover rồi xuất ra MP4.',
                  'Paste a YouTube karaoke or MV link above to begin. Preview pitch & tempo in real time, match your vocal range via Mic, remove vocals with AI, or record a Cover and export to MP4.'
                )}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl mx-auto pt-2 text-left">
              <div className="p-4 rounded-xl bg-[#0F0F23] border border-[#312E81]/60">
                <PlayCircle className="w-5 h-5 text-[#22C55E] mb-2" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">
                  {tr('1. Nạp link YouTube', '1. Load YouTube Link')}
                </h3>
                <p className="text-xs text-[#94A3B8] mt-1">
                  {tr(
                    'Hỗ trợ video karaoke, lyric video và MV ca nhạc chuẩn H.264.',
                    'Supports karaoke videos, lyric videos, and H.264 music videos.'
                  )}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#0F0F23] border border-[#312E81]/60">
                <Sliders className="w-5 h-5 text-[#22C55E] mb-2" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">
                  {tr('2. Dò giọng & Chỉnh tone', '2. Match Voice & Pitch')}
                </h3>
                <p className="text-xs text-[#94A3B8] mt-1">
                  {tr(
                    'Tăng/giảm -12 đến +12 nửa cung real-time hoặc bật Mic để gợi ý tone tự động.',
                    'Shift -12 to +12 semitones in real time or use your Mic to auto-suggest the best key.'
                  )}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#0F0F23] border border-[#312E81]/60">
                <Mic2 className="w-5 h-5 text-[#22C55E] mb-2" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">
                  {tr('3. Tách giọng & Xuất MP4', '3. Remove Vocals & Export')}
                </h3>
                <p className="text-xs text-[#94A3B8] mt-1">
                  {tr(
                    'Chuẩn hoá -14 LUFS, gắn watermark, chữ chạy LRC và tải MP4/MP3.',
                    'Normalize to -14 LUFS, add watermark, animated LRC lyrics, and export MP4/MP3.'
                  )}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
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
              watermark={watermark}
              background={background}
              lyricStyle={lyricStyle}
              onTimeUpdate={setCurrentTime}
            />

            {/* Feature tabs. Every panel stays mounted (just hidden) so running jobs and mic state survive tab switches. */}
            <div>
              <div
                role="tablist"
                aria-label="Chức năng"
                className="flex gap-1 overflow-x-auto border-b border-[#312E81]/60"
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                  const i = TABS.findIndex((t) => t.id === activeTab);
                  const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
                  setActiveTab(next.id);
                  document.getElementById(`tab-${next.id}`)?.focus();
                }}
              >
                {TABS.map(({ id, label, Icon }) => {
                  const selected = activeTab === id;
                  const tabLabel =
                    id === 'tone'
                      ? tr('Chỉnh tone', 'Pitch & Tempo')
                      : id === 'beat'
                      ? tr('Tách beat & tạo lời', 'Vocals & Lyrics')
                      : id === 'lyrics'
                      ? tr('Chỉnh lời', 'Lyric Style')
                      : id === 'watermark'
                      ? 'Watermark'
                      : tr('Xuất', 'Export');
                  return (
                    <button
                      key={id}
                      id={`tab-${id}`}
                      role="tab"
                      type="button"
                      aria-selected={selected}
                      aria-controls={`panel-${id}`}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => setActiveTab(id)}
                      className={`shrink-0 px-4 h-11 text-sm font-medium flex items-center gap-2 border-b-2 -mb-px transition cursor-pointer ${
                        selected
                          ? 'border-[#22C55E] text-[#F8FAFC]'
                          : 'border-transparent text-[#94A3B8] hover:text-[#F8FAFC]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${selected ? 'text-[#22C55E]' : ''}`} />
                      {tabLabel || label}
                    </button>
                  );
                })}
              </div>

              <div className="pt-6">
                <div
                  role="tabpanel"
                  id="panel-tone"
                  aria-labelledby="tab-tone"
                  hidden={activeTab !== 'tone'}
                  className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start"
                >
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
                </div>

                <div
                  role="tabpanel"
                  id="panel-beat"
                  aria-labelledby="tab-beat"
                  hidden={activeTab !== 'beat'}
                  className="w-full"
                >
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

                <div
                  role="tabpanel"
                  id="panel-lyrics"
                  aria-labelledby="tab-lyrics"
                  hidden={activeTab !== 'lyrics'}
                  className="w-full"
                >
                  <LyricStylePanel style={lyricStyle} onChange={setLyricStyle} />
                </div>

                <div
                  role="tabpanel"
                  id="panel-watermark"
                  aria-labelledby="tab-watermark"
                  hidden={activeTab !== 'watermark'}
                  className="w-full"
                >
                  <WatermarkPanel style={watermark} onChange={setWatermark} aspectRatio={aspectRatio} />
                </div>

                <div
                  role="tabpanel"
                  id="panel-export"
                  aria-labelledby="tab-export"
                  hidden={activeTab !== 'export'}
                  className="w-full"
                >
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
                    watermark={watermark}
                    background={background}
                    onBackgroundChange={setBackground}
                    lyricStyle={lyricStyle}
                    coverAudioFilename={coverRecorder.uploadedFilename}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <SetupWizardModal
        open={setupOpen}
        status={setupStatus}
        onClose={() => setSetupOpen(false)}
        onStatusUpdated={(next) => {
          setSetupStatus(next);
          setDemucsAvailable(next.items.demucs.installed);
          setAudioSeparatorAvailable(next.items.audioSeparator.installed);
          setWhisperAvailable(next.items.whisper.installed);
        }}
      />
    </div>
  );
}
