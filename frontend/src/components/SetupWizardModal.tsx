'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  KeyRound,
  Loader2,
  RefreshCw,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import {
  fetchSetupStatus,
  fetchYoutubeAuthSettings,
  saveYoutubeAuthSettings,
  setupEventsUrl,
  startSetupInstall,
} from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { SetupInstallOptions, SetupJob, SetupStatus } from '@/types';

interface SetupWizardModalProps {
  open: boolean;
  status: SetupStatus | null;
  onClose: () => void;
  onStatusUpdated: (next: SetupStatus) => void;
}

interface KaraokeDesktopBridge {
  isDesktop?: boolean;
  openYoutubeLogin?: () => Promise<{ cookiesText: string; count: number }>;
}

function formatPlatform(platform: string, arch: string): string {
  const osLabel =
    platform === 'win32'
      ? 'Windows'
      : platform === 'darwin'
      ? 'macOS'
      : platform === 'linux'
      ? 'Linux'
      : platform;
  return `${osLabel} (${arch})`;
}

export function SetupWizardModal({
  open,
  status,
  onClose,
  onStatusUpdated,
}: SetupWizardModalProps) {
  const { tr } = useI18n();
  const [installFfmpeg, setInstallFfmpeg] = useState(false);
  const [installYtDlp, setInstallYtDlp] = useState(false);
  const [installAiCore, setInstallAiCore] = useState(true);
  const [installDemucs, setInstallDemucs] = useState(true);
  const [installMdx, setInstallMdx] = useState(false);
  const [useCuda, setUseCuda] = useState(false);

  const [job, setJob] = useState<SetupJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [ytAuthMode, setYtAuthMode] = useState<'none' | 'browser' | 'cookies_file'>('none');
  const [ytBrowser, setYtBrowser] = useState('chrome');
  const [ytCookiesText, setYtCookiesText] = useState('');
  const [ytHasCookiesFile, setYtHasCookiesFile] = useState(false);
  const [ytSaving, setYtSaving] = useState(false);
  const [ytLoggingIn, setYtLoggingIn] = useState(false);
  const [ytSavedMsg, setYtSavedMsg] = useState<string | null>(null);
  const [hasDesktopLogin, setHasDesktopLogin] = useState(false);

  useEffect(() => {
    const bridge = (window as unknown as { karaokeDesktop?: KaraokeDesktopBridge }).karaokeDesktop;
    setHasDesktopLogin(Boolean(bridge?.openYoutubeLogin));
  }, []);

  const logEndRef = useRef<HTMLDivElement | null>(null);
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!open) return;
    void fetchYoutubeAuthSettings()
      .then((res) => {
        setYtAuthMode(res.mode);
        if (res.browser) setYtBrowser(res.browser);
        setYtHasCookiesFile(Boolean(res.hasCookiesFile));
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!status) return;
    const needFf =
      !status.items.ffmpeg.installed ||
      !status.items.ffmpeg.hasRubberband ||
      !status.items.ffmpeg.hasLibass ||
      !status.items.ffprobe.installed;
    setInstallFfmpeg(needFf);
    setInstallYtDlp(!status.items.ytDlp.installed || !status.items.deno.installed);
    setInstallAiCore(!status.items.whisper.installed || !status.items.librosa.installed);
    setInstallDemucs(!status.items.demucs.installed);
    setInstallMdx(!status.items.audioSeparator.installed);
    setUseCuda(status.hasNvidiaGpu && status.platform !== 'darwin');
  }, [status]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [job?.logs.length]);

  useEffect(() => {
    return () => {
      esRef.current?.close();
    };
  }, []);

  if (!open) return null;

  const isRunning = job?.status === 'queued' || job?.status === 'running';

  const handleRefresh = async () => {
    setIsRefreshing(true);
    setError(null);
    try {
      const next = await fetchSetupStatus();
      onStatusUpdated(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kiểm tra trạng thái');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleStartInstall = async () => {
    setError(null);
    const options: SetupInstallOptions = {
      installFfmpeg,
      installYtDlp,
      updateYtDlp: installYtDlp && Boolean(status?.items.ytDlp.installed),
      installAiCore,
      installDemucs,
      installMdx,
      useCuda,
    };

    try {
      const { job: created } = await startSetupInstall(options);
      setJob(created);

      esRef.current?.close();
      const es = new EventSource(setupEventsUrl(created.id));
      esRef.current = es;

      es.onmessage = async (ev) => {
        try {
          const updated = JSON.parse(ev.data) as SetupJob;
          setJob(updated);
          if (updated.status === 'completed' || updated.status === 'failed') {
            es.close();
            if (updated.status === 'completed') {
              const next = await fetchSetupStatus().catch(() => null);
              if (next) onStatusUpdated(next);
            } else if (updated.error) {
              setError(updated.error);
            }
          }
        } catch {
          // ignore malformed SSE chunk
        }
      };

      es.onerror = () => {
        es.close();
      };
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể bắt đầu cài đặt');
    }
  };

  const ffmpegOk =
    Boolean(status?.items.ffmpeg.installed) &&
    Boolean(status?.items.ffmpeg.hasRubberband) &&
    Boolean(status?.items.ffmpeg.hasLibass) &&
    Boolean(status?.items.ffprobe.installed);

  const nothingSelected =
    !installFfmpeg && !installYtDlp && !installAiCore && !installDemucs && !installMdx;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Cài đặt môi trường & gói cần thiết"
    >
      <div className="w-full max-w-2xl bg-[#1B1B30] border border-[#312E81] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#312E81]/60 flex items-center justify-between bg-[#0F0F23]/60">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#4338CA]/30 border border-[#4338CA]/60 flex items-center justify-center">
              <Wrench className="w-4 h-4 text-[#22C55E]" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">
                {tr('Cài đặt môi trường & Gói cần thiết', 'Environment & Dependency Setup')}
              </h2>
              <p className="text-xs text-[#94A3B8]">
                {status
                  ? `${formatPlatform(status.platform, status.arch)} • ${
                      status.hasNvidiaGpu
                        ? tr('Phát hiện GPU NVIDIA CUDA', 'NVIDIA CUDA GPU detected')
                        : tr('Chế độ CPU / Apple', 'CPU / Apple mode')
                    }`
                  : tr('Đang kiểm tra hệ thống...', 'Checking system...')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRunning || isRefreshing}
              title="Kiểm tra lại"
              className="p-2 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#312E81]/40 disabled:opacity-40 transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={isRunning}
              title="Đóng"
              className="p-2 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#312E81]/40 disabled:opacity-40 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-sm">
          {!status?.coreReady && (
            <div className="p-3.5 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/40 text-xs text-[#FCD34D] flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                App cần <strong>FFmpeg (có Rubberband &amp; libass)</strong> và{' '}
                <strong>yt-dlp</strong> để tải video YouTube, đổi tone và xuất file MP4/MP3.
              </span>
            </div>
          )}

          {/* Core Tools */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
              {tr('1. Công cụ lõi (Bắt buộc)', '1. Core Tools (Required)')}
            </h3>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#0F0F23] border border-[#312E81]/60 cursor-pointer hover:border-[#4338CA]">
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={installFfmpeg}
                  disabled={isRunning}
                  onChange={(e) => setInstallFfmpeg(e.target.checked)}
                  className="accent-[#22C55E] w-4 h-4"
                />
                <div>
                  <div className="font-medium text-[#F8FAFC]">FFmpeg &amp; FFprobe</div>
                  <div className="text-xs text-[#94A3B8]">
                    Xử lý video, đổi tone (rubberband) &amp; đốt chữ chạy karaoke (libass)
                  </div>
                </div>
              </div>
              <StatusBadge ok={ffmpegOk} labelOk="Sẵn sàng" labelMissing="Thiếu / Chưa đủ" />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#0F0F23] border border-[#312E81]/60 cursor-pointer hover:border-[#4338CA]">
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={installYtDlp}
                  disabled={isRunning}
                  onChange={(e) => setInstallYtDlp(e.target.checked)}
                  className="accent-[#22C55E] w-4 h-4"
                />
                <div>
                  <div className="font-medium text-[#F8FAFC]">yt-dlp &amp; Deno JS Runtime</div>
                  <div className="text-xs text-[#94A3B8]">
                    Tải video YouTube ổn định trên mọi máy (tick để cài mới hoặc cập nhật)
                  </div>
                </div>
              </div>
              <StatusBadge
                ok={Boolean(status?.items.ytDlp.installed && status?.items.deno.installed)}
                labelOk="Đã cài"
                labelMissing="Chưa đủ"
              />
            </label>
          </div>

          {/* AI Engine */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
              {tr(
                '2. AI Engine (Tuỳ chọn — Tự tạo Python venv độc lập)',
                '2. AI Engine (Optional — Isolated Python venv)'
              )}
            </h3>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#0F0F23] border border-[#312E81]/60 cursor-pointer hover:border-[#4338CA]">
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={installAiCore}
                  disabled={isRunning}
                  onChange={(e) => setInstallAiCore(e.target.checked)}
                  className="accent-[#22C55E] w-4 h-4"
                />
                <div>
                  <div className="font-medium text-[#F8FAFC]">
                    AI Tạo lời &amp; Dò tone (Whisper + Librosa)
                  </div>
                  <div className="text-xs text-[#94A3B8]">
                    Tự nghe giọng hát, căn chữ từng từ (.LRC) và dò tông gốc bài hát
                  </div>
                </div>
              </div>
              <StatusBadge
                ok={Boolean(status?.items.whisper.installed && status?.items.librosa.installed)}
                labelOk="Đã cài"
                labelMissing="Chưa cài"
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#0F0F23] border border-[#312E81]/60 cursor-pointer hover:border-[#4338CA]">
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={installDemucs}
                  disabled={isRunning}
                  onChange={(e) => setInstallDemucs(e.target.checked)}
                  className="accent-[#22C55E] w-4 h-4"
                />
                <div>
                  <div className="font-medium text-[#F8FAFC]">AI Tách giọng Demucs</div>
                  <div className="text-xs text-[#94A3B8]">
                    Tách beat và track giọng hát riêng biệt từ MV ca sĩ
                  </div>
                </div>
              </div>
              <StatusBadge
                ok={Boolean(status?.items.demucs.installed)}
                labelOk="Đã cài"
                labelMissing="Chưa cài"
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#0F0F23] border border-[#312E81]/60 cursor-pointer hover:border-[#4338CA]">
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={installMdx}
                  disabled={isRunning}
                  onChange={(e) => setInstallMdx(e.target.checked)}
                  className="accent-[#22C55E] w-4 h-4"
                />
                <div>
                  <div className="font-medium text-[#F8FAFC]">AI Tách giọng UVR / MDX-Net</div>
                  <div className="text-xs text-[#94A3B8]">
                    Tách beat sạch giọng chất lượng phòng thu (audio-separator)
                  </div>
                </div>
              </div>
              <StatusBadge
                ok={Boolean(status?.items.audioSeparator.installed)}
                labelOk="Đã cài"
                labelMissing="Chưa cài"
              />
            </label>

            {status?.platform !== 'darwin' && (
              <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#0F0F23]/60 border border-[#312E81]/40 text-xs text-[#CBD5E1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useCuda}
                  disabled={isRunning}
                  onChange={(e) => setUseCuda(e.target.checked)}
                  className="accent-[#22C55E] w-3.5 h-3.5"
                />
                <Cpu className="w-3.5 h-3.5 text-[#22C55E]" />
                <span>
                  Cài PyTorch NVIDIA CUDA (chạy AI nhanh hơn 5–15x nếu có card NVIDIA, tải nặng hơn)
                </span>
              </label>
            )}
          </div>

          {/* YouTube Auth */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8] flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#22C55E]" />
              <span>
                {tr(
                  '3. Xác thực YouTube (Nếu bị báo "Sign in to confirm you\'re not a bot")',
                  '3. YouTube Auth (If prompted "Sign in to confirm you\'re not a bot")'
                )}
              </span>
            </h3>

            <div className="p-3.5 rounded-xl bg-[#0F0F23] border border-[#312E81]/60 space-y-3 text-xs">
              {hasDesktopLogin && (
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/30">
                  <span className="text-[#CBD5E1]">
                    Khuyên dùng trên Desktop: Đăng nhập trực tiếp trong app (tránh lỗi Chrome/Edge khoá cookie trên Windows).
                  </span>
                  <button
                    type="button"
                    disabled={ytLoggingIn || ytSaving}
                    onClick={async () => {
                      const bridge = (window as unknown as { karaokeDesktop?: KaraokeDesktopBridge })
                        .karaokeDesktop;
                      if (!bridge?.openYoutubeLogin) return;
                      setYtLoggingIn(true);
                      setYtSavedMsg(null);
                      setError(null);
                      try {
                        const res = await bridge.openYoutubeLogin();
                        if (res.cookiesText.trim() && res.count > 0) {
                          const saved = await saveYoutubeAuthSettings({
                            mode: 'cookies_file',
                            browser: ytBrowser,
                            cookiesText: res.cookiesText,
                          });
                          setYtAuthMode('cookies_file');
                          setYtCookiesText('');
                          setYtHasCookiesFile(Boolean(saved.hasCookiesFile));
                          setYtSavedMsg(`Đã lưu ${res.count} cookies YouTube từ cửa sổ đăng nhập!`);
                        } else {
                          setError('Chưa thu được cookie YouTube. Hãy đăng nhập xong rồi mới đóng cửa sổ.');
                        }
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Đăng nhập YouTube thất bại');
                      } finally {
                        setYtLoggingIn(false);
                      }
                    }}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-[#0F0F23] font-semibold disabled:opacity-50 transition cursor-pointer"
                  >
                    {ytLoggingIn
                      ? tr('Đang chờ đăng nhập...', 'Waiting for login...')
                      : tr('Đăng nhập YouTube trong App', 'Sign in to YouTube in App')}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    { id: 'none', label: 'Không dùng Cookies' },
                    { id: 'browser', label: 'Lấy từ trình duyệt' },
                    { id: 'cookies_file', label: 'Dán file cookies.txt' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setYtAuthMode(opt.id);
                      setYtSavedMsg(null);
                    }}
                    className={`px-3 py-2 rounded-lg border text-left font-medium transition cursor-pointer ${
                      ytAuthMode === opt.id
                        ? 'bg-[#22C55E]/15 border-[#22C55E] text-[#22C55E]'
                        : 'bg-[#1B1B30] border-[#312E81]/60 text-[#94A3B8] hover:text-[#F8FAFC]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {ytAuthMode === 'browser' && (
                <div className="space-y-1.5">
                  <label className="block text-[#94A3B8]">
                    Chọn trình duyệt đã đăng nhập YouTube (lưu ý: trên Windows nên đóng trình duyệt trước khi tải nếu bị khoá DB):
                  </label>
                  <select
                    value={ytBrowser}
                    onChange={(e) => setYtBrowser(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#1B1B30] border border-[#312E81] text-[#F8FAFC] outline-none"
                  >
                    <option value="chrome">Google Chrome</option>
                    <option value="edge">Microsoft Edge</option>
                    <option value="firefox">Mozilla Firefox</option>
                    <option value="brave">Brave</option>
                    <option value="opera">Opera</option>
                    <option value="vivaldi">Vivaldi</option>
                    {status?.platform === 'darwin' && <option value="safari">Safari</option>}
                  </select>
                </div>
              )}

              {ytAuthMode === 'cookies_file' && (
                <div className="space-y-1.5">
                  <label className="block text-[#94A3B8]">
                    Dán nội dung file <code className="text-[#F8FAFC]">cookies.txt</code> (định dạng Netscape xuất từ trình duyệt đã đăng nhập YouTube):
                    {ytHasCookiesFile && !ytCookiesText && (
                      <span className="ml-2 text-[#22C55E]">(Đã có cookies.txt lưu sẵn)</span>
                    )}
                  </label>
                  <textarea
                    rows={3}
                    value={ytCookiesText}
                    onChange={(e) => setYtCookiesText(e.target.value)}
                    placeholder="# Netscape HTTP Cookie File..."
                    className="w-full px-3 py-2 rounded-lg bg-[#1B1B30] border border-[#312E81] text-[#F8FAFC] font-mono text-[11px] outline-none"
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[#22C55E]">{ytSavedMsg || ''}</span>
                <button
                  type="button"
                  disabled={ytSaving}
                  onClick={async () => {
                    setYtSaving(true);
                    setYtSavedMsg(null);
                    setError(null);
                    try {
                      const saved = await saveYoutubeAuthSettings({
                        mode: ytAuthMode,
                        browser: ytBrowser,
                        cookiesText:
                          ytAuthMode === 'cookies_file' && ytCookiesText.trim()
                            ? ytCookiesText
                            : undefined,
                      });
                      setYtHasCookiesFile(Boolean(saved.hasCookiesFile));
                      setYtSavedMsg('Đã lưu cấu hình YouTube!');
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : 'Không thể lưu cấu hình YouTube'
                      );
                    } finally {
                      setYtSaving(false);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[#312E81] hover:bg-[#4338CA] text-[#F8FAFC] font-medium disabled:opacity-50 transition cursor-pointer"
                >
                  {ytSaving ? 'Đang lưu...' : 'Lưu cấu hình YouTube'}
                </button>
              </div>
            </div>
          </div>

          {/* Progress & Logs */}
          {job && (
            <div className="p-4 rounded-xl bg-[#0F0F23] border border-[#312E81] space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#F8FAFC] flex items-center gap-2">
                  {isRunning && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#22C55E]" />}
                  {job.status === 'completed' && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E]" />
                  )}
                  {job.message}
                </span>
                <span className="text-[#22C55E] font-mono">{job.progress}%</span>
              </div>

              <div className="h-2 rounded-full bg-[#1B1B30] overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    job.status === 'failed' ? 'bg-[#EF4444]' : 'bg-[#22C55E]'
                  }`}
                  style={{ width: `${job.progress}%` }}
                />
              </div>

              {job.logs.length > 0 && (
                <div className="mt-2 p-2.5 rounded-lg bg-black/50 border border-[#312E81]/40 max-h-36 overflow-y-auto font-mono text-[11px] text-[#94A3B8] space-y-0.5">
                  <div className="flex items-center gap-1.5 text-[#64748B] mb-1">
                    <Terminal className="w-3 h-3" />
                    <span>Chi tiết tiến trình</span>
                  </div>
                  {job.logs.map((line, i) => (
                    <div key={i} className="break-all">
                      {line}
                    </div>
                  ))}
                  <div ref={logEndRef} />
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/40 text-xs text-[#EF4444]">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#312E81]/60 bg-[#0F0F23]/60 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isRunning}
            className="px-4 py-2 rounded-xl text-xs font-medium text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#312E81]/40 disabled:opacity-40 transition cursor-pointer"
          >
            {status?.coreReady ? tr('Đóng', 'Close') : tr('Để sau', 'Later')}
          </button>

          <button
            type="button"
            onClick={handleStartInstall}
            disabled={isRunning || nothingSelected}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-[#22C55E] hover:bg-[#16A34A] text-[#0F0F23] flex items-center gap-2 disabled:opacity-40 transition cursor-pointer"
          >
            {isRunning ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {tr('Đang cài đặt...', 'Installing...')}
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                {tr('Cài đặt các gói đã chọn', 'Install Selected Packages')}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function StatusBadge({
  ok,
  labelOk,
  labelMissing,
}: {
  ok: boolean;
  labelOk: string;
  labelMissing: string;
}) {
  return ok ? (
    <span className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/30">
      {labelOk}
    </span>
  ) : (
    <span className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#F59E0B]/15 text-[#FCD34D] border border-[#F59E0B]/30">
      {labelMissing}
    </span>
  );
}
