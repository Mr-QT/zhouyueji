export const GITHUB_REPO = 'Mr-QT/zhouyueji';
export const FALLBACK_VERSION = '1.1.0';

export interface NativeUpdateEvent {
  state: 'connecting' | 'downloading' | 'downloaded' | 'permission_required' | 'installer_launched' | 'error';
  percent: number;
  downloaded: number;
  total: number;
  message: string;
}

declare global {
  interface Window {
    ZhouYueJiNative?: {
      getVersionName: () => string;
      downloadAndInstall: (urlsJson: string) => void;
    };
    __onZhouYueJiUpdate?: (ev: NativeUpdateEvent) => void;
  }
}

export interface ReleaseCheckResult {
  ok: boolean;
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  notes: string;
  publishedAt?: string;
  directApkUrl: string;
  candidateUrls: string[];
  errorMessage?: string;
}

export function getCurrentAppVersion(): string {
  try {
    if (window.ZhouYueJiNative && typeof window.ZhouYueJiNative.getVersionName === 'function') {
      const v = window.ZhouYueJiNative.getVersionName();
      if (v) return v.replace(/^v/i, '');
    }
  } catch {
    // ignore
  }
  return FALLBACK_VERSION;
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

export function buildMirrorUrls(directGithubApkUrl: string): string[] {
  if (!directGithubApkUrl) return [];
  if (!directGithubApkUrl.startsWith('https://github.com/')) {
    return [directGithubApkUrl];
  }
  return [
    `https://ghfast.top/${directGithubApkUrl}`,
    `https://gh-proxy.com/${directGithubApkUrl}`,
    directGithubApkUrl,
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
    const directApkUrl =
      apkAsset?.browser_download_url ||
      `https://github.com/${GITHUB_REPO}/releases/download/v${latestVersion}/zhouyueji-v${latestVersion}.apk`;

    if (latestVersion) {
      return {
        ok: true,
        hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
        currentVersion,
        latestVersion,
        notes: rel.body || '优化体验并修复已知细节问题。',
        publishedAt: rel.published_at,
        directApkUrl,
        candidateUrls: buildMirrorUrls(directApkUrl),
      };
    }
  } catch {
    // Fall through to CDN / mirror version.json fallbacks
  }

  // 2. Fallback: version.json via fastly jsDelivr / ghfast mirror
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
      return {
        ok: true,
        hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
        currentVersion,
        latestVersion,
        notes: meta.notes || '优化体验并修复已知细节问题。',
        publishedAt: meta.publishedAt,
        directApkUrl,
        candidateUrls: buildMirrorUrls(directApkUrl),
      };
    } catch {
      // Try next endpoint
    }
  }

  return {
    ok: false,
    hasUpdate: false,
    currentVersion,
    latestVersion: currentVersion,
    notes: '',
    directApkUrl: '',
    candidateUrls: [],
    errorMessage: '无法连接更新服务器，请检查网络连接后重试',
  };
}

export function triggerInAppApkUpgrade(
  candidateUrls: string[],
  onProgress: (ev: NativeUpdateEvent) => void
): void {
  if (window.ZhouYueJiNative && typeof window.ZhouYueJiNative.downloadAndInstall === 'function') {
    window.__onZhouYueJiUpdate = onProgress;
    window.ZhouYueJiNative.downloadAndInstall(JSON.stringify(candidateUrls));
  } else if (candidateUrls.length > 0) {
    window.open(candidateUrls[0], '_blank');
  }
}
