export const GITHUB_REPO = 'Mr-QT/zhouyueji';
export const APP_BUNDLE_VERSION = '1.4.0';

export interface NativeUpdateEvent {
  state:
    | 'connecting'
    | 'downloading'
    | 'downloaded'
    | 'hot_applied'
    | 'permission_required'
    | 'installer_launched'
    | 'error';
  percent: number;
  downloaded: number;
  total: number;
  message: string;
}

declare global {
  interface Window {
    ZhouYueJiNative?: {
      getVersionName: () => string;
      getNativeVersionCode?: () => number;
      downloadAndApplyHotBundle?: (urlsJson: string, targetVersion: string) => void;
      downloadAndInstall: (urlsJson: string) => void;
    };
    __onZhouYueJiUpdate?: (ev: NativeUpdateEvent) => void;
  }
}

export interface ReleaseCheckResult {
  ok: boolean;
  hasUpdate: boolean;
  updateMode: 'hot' | 'apk';
  currentVersion: string;
  latestVersion: string;
  notes: string;
  publishedAt?: string;
  directApkUrl: string;
  candidateApkUrls: string[];
  candidateBundleUrls: string[];
  errorMessage?: string;
}

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

/**
 * Returns the active running version (taking the higher of the active hot-updated JS bundle
 * version and the base native APK version).
 */
export function getCurrentAppVersion(): string {
  const bundleVer = APP_BUNDLE_VERSION.replace(/^v/i, '');
  try {
    if (window.ZhouYueJiNative && typeof window.ZhouYueJiNative.getVersionName === 'function') {
      const nativeVer = (window.ZhouYueJiNative.getVersionName() || '').replace(/^v/i, '');
      if (nativeVer && compareSemver(nativeVer, bundleVer) > 0) {
        return nativeVer;
      }
    }
  } catch {
    // ignore
  }
  return bundleVer;
}

export function getLocalNativeCode(): number {
  try {
    if (
      window.ZhouYueJiNative &&
      typeof window.ZhouYueJiNative.getNativeVersionCode === 'function'
    ) {
      return window.ZhouYueJiNative.getNativeVersionCode();
    }
  } catch {
    // ignore
  }
  return 0;
}

export function canSupportHotUpdate(minNativeCode = 4): boolean {
  const hasBridge = Boolean(
    window.ZhouYueJiNative &&
      typeof window.ZhouYueJiNative.downloadAndApplyHotBundle === 'function'
  );
  if (!hasBridge) return false;
  const localCode = getLocalNativeCode();
  return localCode >= minNativeCode;
}

export function buildMirrorUrls(directGithubUrl: string): string[] {
  if (!directGithubUrl) return [];
  if (!directGithubUrl.startsWith('https://github.com/')) {
    return [directGithubUrl];
  }
  return [
    `https://ghfast.top/${directGithubUrl}`,
    `https://gh-proxy.com/${directGithubUrl}`,
    directGithubUrl,
  ];
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 7000): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function checkAppUpdate(): Promise<ReleaseCheckResult> {
  const currentVersion = getCurrentAppVersion();

  // 1. Primary: GitHub Official Releases API
  try {
    const rel = await fetchJsonWithTimeout(
      `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`,
      7500
    );
    const latestVersion = String(rel.tag_name || rel.name || '').replace(/^v/i, '');
    const assets: any[] = Array.isArray(rel.assets) ? rel.assets : [];
    const apkAsset = assets.find((a) => String(a.name || '').toLowerCase().endsWith('.apk'));
    const zipAsset = assets.find((a) => String(a.name || '').toLowerCase().endsWith('.zip'));

    const directApkUrl =
      apkAsset?.browser_download_url ||
      `https://github.com/${GITHUB_REPO}/releases/download/v${latestVersion}/zhouyueji-v${latestVersion}.apk`;

    const directBundleUrl =
      zipAsset?.browser_download_url ||
      `https://github.com/${GITHUB_REPO}/releases/download/v${latestVersion}/web-bundle-v${latestVersion}.zip`;

    // Parse optional [minNativeCode:N] marker in release notes if present, default 4
    const codeMatch = String(rel.body || '').match(/\[minNativeCode:(\d+)\]/);
    const minNativeCode = codeMatch ? parseInt(codeMatch[1], 10) : 4;

    if (latestVersion) {
      const useHot = Boolean(zipAsset) && canSupportHotUpdate(minNativeCode);
      return {
        ok: true,
        hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
        updateMode: useHot ? 'hot' : 'apk',
        currentVersion,
        latestVersion,
        notes: String(rel.body || '优化体验并修复已知细节问题。').replace(/\[minNativeCode:\d+\]/g, '').trim(),
        publishedAt: rel.published_at,
        directApkUrl,
        candidateApkUrls: buildMirrorUrls(directApkUrl),
        candidateBundleUrls: zipAsset ? buildMirrorUrls(directBundleUrl) : [],
      };
    }
  } catch {
    // Fall through to CDN / mirror version.json fallbacks
  }

  // 2. Fallback: version.json via ghfast mirror / fastly jsDelivr
  const fallbackEndpoints = [
    `https://ghfast.top/https://raw.githubusercontent.com/${GITHUB_REPO}/main/version.json?t=${Date.now()}`,
    `https://fastly.jsdelivr.net/gh/${GITHUB_REPO}@main/version.json?t=${Date.now()}`,
  ];

  for (const endpoint of fallbackEndpoints) {
    try {
      const meta = await fetchJsonWithTimeout(endpoint, 6500);
      const latestVersion = String(meta.version || '').replace(/^v/i, '');
      if (!latestVersion) continue;
      const directApkUrl =
        meta.apkUrl ||
        `https://github.com/${GITHUB_REPO}/releases/download/v${latestVersion}/zhouyueji-v${latestVersion}.apk`;
      const directBundleUrl =
        meta.bundleUrl ||
        `https://github.com/${GITHUB_REPO}/releases/download/v${latestVersion}/web-bundle-v${latestVersion}.zip`;
      const minNativeCode = Number(meta.minNativeCode || 4);
      const useHot = canSupportHotUpdate(minNativeCode);

      return {
        ok: true,
        hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
        updateMode: useHot ? 'hot' : 'apk',
        currentVersion,
        latestVersion,
        notes: meta.notes || '优化体验并修复已知细节问题。',
        publishedAt: meta.publishedAt,
        directApkUrl,
        candidateApkUrls: buildMirrorUrls(directApkUrl),
        candidateBundleUrls: buildMirrorUrls(directBundleUrl),
      };
    } catch {
      // Try next endpoint
    }
  }

  return {
    ok: false,
    hasUpdate: false,
    updateMode: 'hot',
    currentVersion,
    latestVersion: currentVersion,
    notes: '',
    directApkUrl: '',
    candidateApkUrls: [],
    candidateBundleUrls: [],
    errorMessage: '无法连接更新服务器，请检查网络连接后重试',
  };
}

export function triggerSmartAppUpgrade(
  release: ReleaseCheckResult,
  onProgress: (ev: NativeUpdateEvent) => void
): void {
  window.__onZhouYueJiUpdate = onProgress;

  if (
    release.updateMode === 'hot' &&
    release.candidateBundleUrls.length > 0 &&
    window.ZhouYueJiNative?.downloadAndApplyHotBundle
  ) {
    window.ZhouYueJiNative.downloadAndApplyHotBundle(
      JSON.stringify(release.candidateBundleUrls),
      release.latestVersion
    );
    return;
  }

  if (window.ZhouYueJiNative && typeof window.ZhouYueJiNative.downloadAndInstall === 'function') {
    window.ZhouYueJiNative.downloadAndInstall(JSON.stringify(release.candidateApkUrls));
  } else if (release.candidateApkUrls.length > 0) {
    window.open(release.candidateApkUrls[0], '_blank');
  }
}
