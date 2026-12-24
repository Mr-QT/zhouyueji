import { CurrencyCode } from '../types';

export interface DeepSeekBalanceInfo {
  currency: CurrencyCode;
  totalBalance: number;
  grantedBalance: number;
  toppedUpBalance: number;
  isAvailable: boolean;
}

/**
 * Queries official DeepSeek Open Platform API: GET https://api.deepseek.com/user/balance
 */
export async function fetchDeepSeekOpenPlatformBalance(
  apiKey: string
): Promise<{ ok: boolean; data?: DeepSeekBalanceInfo; error?: string }> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return { ok: false, error: '请先输入 DeepSeek API Key' };
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch('https://api.deepseek.com/user/balance', {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${trimmed}`,
      },
      signal: ctrl.signal,
    });

    if (res.status === 401) {
      return { ok: false, error: 'API Key 无效或已过期 (401)' };
    }
    if (!res.ok) {
      return { ok: false, error: `接口返回异常 (HTTP ${res.status})` };
    }

    const json = await res.json();
    const infos: any[] = Array.isArray(json?.balance_infos) ? json.balance_infos : [];
    if (infos.length === 0) {
      return { ok: false, error: '未获取到余额信息' };
    }

    // Prefer CNY balance entry if present, otherwise first entry (e.g. USD)
    const cnyEntry = infos.find((x) => x.currency === 'CNY') || infos[0];
    const currency: CurrencyCode = cnyEntry.currency === 'USD' ? 'USD' : 'CNY';

    return {
      ok: true,
      data: {
        currency,
        totalBalance: Number(parseFloat(cnyEntry.total_balance || '0').toFixed(2)),
        grantedBalance: Number(parseFloat(cnyEntry.granted_balance || '0').toFixed(2)),
        toppedUpBalance: Number(parseFloat(cnyEntry.topped_up_balance || '0').toFixed(2)),
        isAvailable: Boolean(json?.is_available),
      },
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.name === 'AbortError' ? '连接 DeepSeek 平台超时' : '网络请求失败，请检查网络连接',
    };
  } finally {
    clearTimeout(timer);
  }
}
