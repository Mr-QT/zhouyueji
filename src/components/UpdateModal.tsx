import React, { useState } from 'react';
import { X, Download, ShieldCheck, ExternalLink, RefreshCw } from 'lucide-react';
import {
  NativeUpdateEvent,
  ReleaseCheckResult,
  triggerInAppApkUpgrade,
} from '../utils/updater';
import { useBackClose } from '../utils/backStack';

interface Props {
  release: ReleaseCheckResult | null;
  onClose: () => void;
}

export const UpdateModal: React.FC<Props> = ({ release, onClose }) => {
  const [progress, setProgress] = useState<NativeUpdateEvent | null>(null);
  const isBusy =
    progress?.state === 'connecting' || progress?.state === 'downloading';

  useBackClose(Boolean(release && release.hasUpdate && !isBusy), onClose);

  if (!release || !release.hasUpdate) return null;

  const handleStartUpgrade = () => {
    setProgress({
      state: 'connecting',
      percent: 0,
      downloaded: 0,
      total: 0,
      message: '正在智能选择最快下载节点...',
    });
    triggerInAppApkUpgrade(release.candidateUrls, (ev) => {
      setProgress(ev);
    });
  };

  const formatMB = (bytes: number) => (bytes / (1024 * 1024)).toFixed(2);

  return (
    <div
      onClick={() => {
        if (!isBusy) onClose();
      }}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-5 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between">
          <div>
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-[var(--accent)]/12 text-[var(--accent)] text-[11px] font-bold mb-1">
              发现新版本
            </span>
            <h3 className="text-lg font-extrabold">
              周月记 v{release.latestVersion}
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              当前版本 v{release.currentVersion}
            </p>
          </div>
          {!isBusy && (
            <button
              onClick={onClose}
              className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Changelog Box */}
        <div className="rounded-2xl bg-[var(--bg-subtle)] p-3.5 max-h-40 overflow-y-auto space-y-1">
          <div className="text-[11px] font-bold text-[var(--text-secondary)]">更新内容：</div>
          <div className="text-xs leading-relaxed whitespace-pre-line text-[var(--text-primary)]">
            {release.notes}
          </div>
        </div>

        {/* Lossless Overlay Upgrade Assurance */}
        <div className="flex items-center gap-2 text-[11px] text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-3 py-2 rounded-xl">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>无损覆盖安装：你的全部账单、订阅与预算将 100% 保留</span>
        </div>

        {/* Download Progress */}
        {progress && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span
                className={`font-medium ${
                  progress.state === 'error' ? 'text-rose-500' : 'text-[var(--text-secondary)]'
                }`}
              >
                {progress.message}
              </span>
              {progress.total > 0 && (
                <span className="font-bold text-[var(--accent)] shrink-0 ml-2">
                  {formatMB(progress.downloaded)}/{formatMB(progress.total)} MB
                </span>
              )}
            </div>
            {progress.state !== 'error' && (
              <div className="h-2.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
                  style={{ width: `${Math.max(5, progress.percent)}%` }}
                />
              </div>
            )}
          </div>
        )}

        {/* Action Buttons */}
        <div className="space-y-2 pt-1">
          <button
            onClick={handleStartUpgrade}
            disabled={isBusy}
            className="w-full py-3 rounded-2xl bg-[var(--accent)] disabled:opacity-60 text-white text-xs font-bold shadow-md flex items-center justify-center gap-1.5 active:scale-98 transition-all"
          >
            {isBusy ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>正在下载更新 ({progress?.percent || 0}%)...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>{progress?.state === 'error' ? '重试应用内更新' : '立即下载并覆盖更新'}</span>
              </>
            )}
          </button>

          {release.candidateUrls[0] && (
            <a
              href={release.candidateUrls[0]}
              target="_blank"
              rel="noreferrer"
              className="w-full py-2 rounded-xl text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              <span>备用：使用系统浏览器下载安装包</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
