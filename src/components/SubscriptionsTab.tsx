import React, { useMemo, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Edit3,
  X,
  Trash2,
  PauseCircle,
  PlayCircle,
  Ban,
  Clock,
  CheckCircle2,
  Sparkles,
  Globe,
  Calculator,
  ExternalLink,
} from 'lucide-react';
import {
  AppData,
  BillingCycle,
  CurrencyCode,
  ExchangeRateConfig,
  SubscriptionBillingMode,
  SubscriptionItem,
  SubscriptionStatus,
  SubscriptionTemplate,
} from '../types';
import {
  CURRENCY_META,
  MORANDI_PALETTE,
  SELECTABLE_ICONS,
  SUBSCRIPTION_TEMPLATES,
} from '../constants';
import {
  convertToCNY,
  fetchLiveExchangeRates,
  formatMoney,
  formatMonthYM,
  getCycleLabel,
  getMonthlyEquivalentCNY,
  getNextBillingInfo,
  openPortalUrl,
} from '../utils/dateAndMoney';
import { useBackClose } from '../utils/backStack';
import { DynamicIcon } from './DynamicIcon';

interface Props {
  data: AppData;
  onSaveSubscription: (sub: Omit<SubscriptionItem, 'id' | 'createdAt'>, existingId?: string) => void;
  onDeleteSubscription: (id: string) => void;
  onChangeStatus: (id: string, status: SubscriptionStatus) => void;
  onSettleVariableBill: (sub: SubscriptionItem, actualAmountCNY: number, noteDetail: string) => void;
  onUpdateExchangeRates: (cfg: ExchangeRateConfig) => void;
  onShowToast: (msg: string) => void;
}

export const SubscriptionsTab: React.FC<Props> = ({
  data,
  onSaveSubscription,
  onDeleteSubscription,
  onChangeStatus,
  onSettleVariableBill,
  onUpdateExchangeRates,
  onShowToast,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | SubscriptionStatus>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSub, setEditingSub] = useState<SubscriptionItem | null>(null);
  const [isRateModalOpen, setIsRateModalOpen] = useState(false);
  const [settlingSub, setSettlingSub] = useState<SubscriptionItem | null>(null);
  const [refreshingRates, setRefreshingRates] = useState(false);

  useBackClose(isModalOpen, () => setIsModalOpen(false));
  useBackClose(isRateModalOpen, () => setIsRateModalOpen(false));
  useBackClose(Boolean(settlingSub), () => setSettlingSub(null));

  // Add/Edit Modal form state
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('Sparkles');
  const [color, setColor] = useState('#687CE8');
  const [billingMode, setBillingMode] = useState<SubscriptionBillingMode>('fixed');
  const [amountStr, setAmountStr] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('CNY');
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [billingDay, setBillingDay] = useState<number>(1);
  const [startMonth, setStartMonth] = useState<string>(formatMonthYM(new Date()));
  const [paymentMethodId, setPaymentMethodId] = useState<string>('pm_wechat');
  const [status, setStatus] = useState<SubscriptionStatus>('active');
  const [note, setNote] = useState('');
  const [portalUrl, setPortalUrl] = useState('');
  const [freeQuotaStr, setFreeQuotaStr] = useState('');
  const [unitPriceStr, setUnitPriceStr] = useState('');
  const [unitName, setUnitName] = useState('小时');

  // Variable Settlement Modal state
  const [settleUsageStr, setSettleUsageStr] = useState('');
  const [settleFreeStr, setSettleFreeStr] = useState('0');
  const [settlePriceStr, setSettlePriceStr] = useState('0');
  const [settleAmountStr, setSettleAmountStr] = useState('');

  // Manual rate edit state
  const [draftRates, setDraftRates] = useState<Record<CurrencyCode, string>>({
    CNY: '1',
    USD: String(data.exchangeRates.ratesToCNY.USD),
    HKD: String(data.exchangeRates.ratesToCNY.HKD),
    EUR: String(data.exchangeRates.ratesToCNY.EUR),
    JPY: String(data.exchangeRates.ratesToCNY.JPY),
    GBP: String(data.exchangeRates.ratesToCNY.GBP),
  });

  const rates = data.exchangeRates.ratesToCNY;

  const activeSubs = useMemo(
    () => data.subscriptions.filter((s) => s.status === 'active'),
    [data.subscriptions]
  );

  const monthlyFixedTotal = useMemo(() => {
    const sum = activeSubs
      .filter((s) => s.billingMode !== 'variable')
      .reduce((acc, s) => acc + getMonthlyEquivalentCNY(s, rates), 0);
    return Number(sum.toFixed(2));
  }, [activeSubs, rates]);

  const variableCount = useMemo(
    () => activeSubs.filter((s) => s.billingMode === 'variable').length,
    [activeSubs]
  );

  const yearlyFixedTotal = useMemo(
    () => Number((monthlyFixedTotal * 12).toFixed(2)),
    [monthlyFixedTotal]
  );

  const filteredSubs = useMemo(() => {
    const list =
      statusFilter === 'all'
        ? data.subscriptions
        : data.subscriptions.filter((s) => s.status === statusFilter);
    return [...list].sort((a, b) => {
      if (a.status === 'active' && b.status !== 'active') return -1;
      if (a.status !== 'active' && b.status === 'active') return 1;
      const na = getNextBillingInfo(a).daysLeft;
      const nb = getNextBillingInfo(b).daysLeft;
      return na - nb;
    });
  }, [data.subscriptions, statusFilter]);

  const openNewModal = (tpl?: SubscriptionTemplate) => {
    setEditingSub(null);
    if (tpl) {
      setName(tpl.name);
      setIcon(tpl.icon);
      setColor(tpl.color);
      setBillingMode(tpl.billingMode || 'fixed');
      setAmountStr(tpl.defaultAmount > 0 ? String(tpl.defaultAmount) : '');
      setCurrency(tpl.currency);
      setCycle(tpl.cycle);
      setBillingDay(tpl.billingMode === 'variable' ? 28 : new Date().getDate());
      setStartMonth(formatMonthYM(new Date()));
      setPaymentMethodId(
        tpl.portalUrl?.includes('scu.edu.cn')
          ? 'pm_campus'
          : tpl.currency === 'CNY'
          ? 'pm_wechat'
          : 'pm_visa'
      );
      setStatus('active');
      setNote(tpl.note);
      setPortalUrl(tpl.portalUrl || '');
      setFreeQuotaStr(tpl.freeQuota !== undefined ? String(tpl.freeQuota) : '');
      setUnitPriceStr(tpl.unitPrice !== undefined ? String(tpl.unitPrice) : '');
      setUnitName(tpl.unitName || '小时');
    } else {
      setName('');
      setIcon('Sparkles');
      setColor('#687CE8');
      setBillingMode('fixed');
      setAmountStr('');
      setCurrency('CNY');
      setCycle('monthly');
      setBillingDay(new Date().getDate());
      setStartMonth(formatMonthYM(new Date()));
      setPaymentMethodId(data.paymentMethods[0]?.id || '');
      setStatus('active');
      setNote('');
      setPortalUrl('');
      setFreeQuotaStr('');
      setUnitPriceStr('');
      setUnitName('小时');
    }
    setIsModalOpen(true);
  };

  const openEditModal = (sub: SubscriptionItem) => {
    setEditingSub(sub);
    setName(sub.name);
    setIcon(sub.icon);
    setColor(sub.color);
    setBillingMode(sub.billingMode || 'fixed');
    setAmountStr(sub.amount > 0 ? String(sub.amount) : '');
    setCurrency(sub.currency);
    setCycle(sub.cycle);
    setBillingDay(sub.billingDay);
    setStartMonth(sub.startMonth || formatMonthYM(new Date()));
    setPaymentMethodId(sub.paymentMethodId || '');
    setStatus(sub.status);
    setNote(sub.note || '');
    setPortalUrl(sub.portalUrl || '');
    setFreeQuotaStr(sub.freeQuota !== undefined ? String(sub.freeQuota) : '');
    setUnitPriceStr(sub.unitPrice !== undefined ? String(sub.unitPrice) : '');
    setUnitName(sub.unitName || '小时');
    setIsModalOpen(true);
  };

  const openSettleModal = (sub: SubscriptionItem) => {
    setSettlingSub(sub);
    setSettleUsageStr('');
    setSettleFreeStr(String(sub.freeQuota ?? 0));
    setSettlePriceStr(String(sub.unitPrice ?? 0));
    setSettleAmountStr('');
  };

  const handleUsageInputChange = (usageVal: string, freeVal: string, priceVal: string) => {
    setSettleUsageStr(usageVal);
    setSettleFreeStr(freeVal);
    setSettlePriceStr(priceVal);
    const u = parseFloat(usageVal);
    const f = parseFloat(freeVal) || 0;
    const p = parseFloat(priceVal) || 0;
    if (!isNaN(u) && p > 0) {
      const overage = Math.max(0, u - f);
      const fee = Number((overage * p).toFixed(2));
      setSettleAmountStr(String(fee));
    }
  };

  const handleConfirmSettle = (zeroOverage = false) => {
    if (!settlingSub) return;
    if (zeroOverage) {
      onSettleVariableBill(settlingSub, 0, '本期未超免费额度 (0元)');
      setSettlingSub(null);
      return;
    }
    const amt = parseFloat(settleAmountStr);
    if (isNaN(amt) || amt < 0) return;
    const u = parseFloat(settleUsageStr);
    const f = parseFloat(settleFreeStr) || 0;
    const detail =
      !isNaN(u) && u > 0
        ? `总用${u}${settlingSub.unitName || ''}，超额${Math.max(0, Number((u - f).toFixed(1)))}${settlingSub.unitName || ''}`
        : '按量实付结算';
    onSettleVariableBill(settlingSub, Number(amt.toFixed(2)), detail);
    setSettlingSub(null);
  };

  const handleSaveSub = () => {
    const val = parseFloat(amountStr) || 0;
    if (!name.trim()) return;
    if (billingMode === 'fixed' && val <= 0) return;

    onSaveSubscription(
      {
        name: name.trim(),
        icon,
        color,
        billingMode,
        amount: Number(Math.max(0, val).toFixed(2)),
        currency: billingMode === 'variable' ? 'CNY' : currency,
        cycle: billingMode === 'variable' ? 'monthly' : cycle,
        billingDay: Math.min(31, Math.max(1, Number(billingDay) || 1)),
        startMonth: startMonth || formatMonthYM(new Date()),
        paymentMethodId: paymentMethodId || undefined,
        categoryId: 'exp_subscription',
        status,
        note: note.trim(),
        portalUrl: billingMode === 'variable' && portalUrl.trim() ? portalUrl.trim() : undefined,
        freeQuota:
          billingMode === 'variable' && freeQuotaStr !== '' ? Number(freeQuotaStr) : undefined,
        unitPrice:
          billingMode === 'variable' && unitPriceStr !== '' ? Number(unitPriceStr) : undefined,
        unitName: billingMode === 'variable' ? unitName.trim() || '小时' : undefined,
      },
      editingSub?.id
    );
    setIsModalOpen(false);
  };

  const handleRefreshLiveRates = async () => {
    setRefreshingRates(true);
    const res = await fetchLiveExchangeRates(data.exchangeRates, false);
    onUpdateExchangeRates(res.config);
    setDraftRates({
      CNY: '1',
      USD: String(res.config.ratesToCNY.USD),
      HKD: String(res.config.ratesToCNY.HKD),
      EUR: String(res.config.ratesToCNY.EUR),
      JPY: String(res.config.ratesToCNY.JPY),
      GBP: String(res.config.ratesToCNY.GBP),
    });
    setRefreshingRates(false);
    onShowToast(res.message);
  };

  const openRateEditor = () => {
    setDraftRates({
      CNY: '1',
      USD: String(rates.USD),
      HKD: String(rates.HKD),
      EUR: String(rates.EUR),
      JPY: String(rates.JPY),
      GBP: String(rates.GBP),
    });
    setIsRateModalOpen(true);
  };

  const handleSaveManualRates = () => {
    const nextRates: Record<CurrencyCode, number> = { ...rates, CNY: 1 };
    const overrides: Partial<Record<CurrencyCode, boolean>> = {
      ...data.exchangeRates.manualOverrides,
    };
    (['USD', 'HKD', 'EUR', 'JPY', 'GBP'] as CurrencyCode[]).forEach((code) => {
      const parsed = parseFloat(draftRates[code]);
      if (!isNaN(parsed) && parsed > 0) {
        if (parsed !== rates[code]) overrides[code] = true;
        nextRates[code] = parsed;
      }
    });
    onUpdateExchangeRates({
      ratesToCNY: nextRates,
      lastUpdated: `${data.exchangeRates.lastUpdated.split(' ')[0]} (含手动微调)`,
      manualOverrides: overrides,
    });
    setIsRateModalOpen(false);
    onShowToast('汇率微调已保存，外币订阅已重新折算');
  };

  const currentYM = formatMonthYM(new Date());

  return (
    <div className="pb-28 px-4 pt-3 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight">周期扣费与校园网</h1>
          <p className="text-xs text-[var(--text-secondary)]">固定订阅到期自动入账 · 校园网/水电按量结算</p>
        </div>
        <button
          onClick={() => openNewModal()}
          className="flex items-center gap-1 px-3.5 py-2 rounded-2xl bg-[var(--accent)] text-white text-xs font-semibold shadow-sm active:scale-95 transition-transform"
        >
          <Plus className="w-4 h-4" />
          <span>新增项目</span>
        </button>
      </div>

      {/* Summary Hero Card */}
      <div className="rounded-3xl bg-gradient-to-br from-[#5B6EE1] to-[#7B8CE8] text-white p-5 shadow-md space-y-4">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-xs text-white/80">每月固定订阅总额（不含按量浮动项）</div>
            <div className="text-3xl font-extrabold tracking-tight mt-1">
              {formatMoney(monthlyFixedTotal)}
              <span className="text-xs font-normal text-white/80 ml-1">/ 月</span>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-white/18 text-[11px] font-medium backdrop-blur-xs">
            固定 {activeSubs.length - variableCount} · 按量 {variableCount}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/15 text-xs">
          <div className="bg-white/12 rounded-2xl px-3 py-2">
            <div className="text-white/75 text-[11px]">年度固定支出预估</div>
            <div className="font-bold text-sm mt-0.5">{formatMoney(yearlyFixedTotal)} / 年</div>
          </div>
          <div className="bg-white/12 rounded-2xl px-3 py-2 flex items-center justify-between">
            <div>
              <div className="text-white/75 text-[11px]">美元参考汇率</div>
              <div className="font-bold text-sm mt-0.5">1 USD ≈ ¥{rates.USD}</div>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={handleRefreshLiveRates}
                disabled={refreshingRates}
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 transition-colors"
                title="联网更新汇率"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingRates ? 'animate-spin' : ''}`} />
              </button>
              <button
                onClick={openRateEditor}
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 transition-colors"
                title="手动微调汇率"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Preset Templates Bar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-xs font-semibold text-[var(--text-secondary)]">热门模板（含川大校园网按量计费）</span>
          <button
            onClick={openRateEditor}
            className="text-[11px] text-[var(--accent)] flex items-center gap-1 font-medium"
          >
            <Globe className="w-3 h-3" />
            <span>多币种汇率微调</span>
          </button>
        </div>
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {SUBSCRIPTION_TEMPLATES.map((tpl) => (
            <button
              key={tpl.name}
              onClick={() => openNewModal(tpl)}
              className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-soft)] shrink-0 shadow-2xs active:scale-95 transition-transform"
            >
              <div
                className="w-7 h-7 rounded-xl flex items-center justify-center text-white"
                style={{ backgroundColor: tpl.color }}
              >
                <DynamicIcon name={tpl.icon} className="w-4 h-4" />
              </div>
              <div className="text-left">
                <div className="text-xs font-semibold leading-tight">{tpl.name}</div>
                <div className="text-[10px] text-[var(--text-secondary)]">
                  {tpl.billingMode === 'variable'
                    ? `超额 ¥${tpl.unitPrice}/${tpl.unitName}`
                    : `${CURRENCY_META[tpl.currency].symbol}${tpl.defaultAmount}/${getCycleLabel(
                        tpl.cycle
                      ).slice(1)}`}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-1.5">
        {(
          [
            { key: 'all', label: `全部 (${data.subscriptions.length})` },
            { key: 'active', label: '生效中' },
            { key: 'paused', label: '已暂停' },
            { key: 'cancelled', label: '已取消' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            onClick={() => setStatusFilter(tab.key)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
              statusFilter === tab.key
                ? 'bg-[var(--accent)] text-white shadow-xs'
                : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-soft)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Subscription Cards */}
      {filteredSubs.length === 0 ? (
        <div className="rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-7 text-center space-y-2.5">
          <div className="w-11 h-11 rounded-2xl bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center mx-auto">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="text-sm font-semibold">暂无周期扣费项目</div>
          <p className="text-xs text-[var(--text-secondary)]">
            点击上方「川大校园网（按量）」「Gemini Pro」「话费」等模板可一键添加。
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredSubs.map((sub) => {
            const isVar = sub.billingMode === 'variable';
            const cnyFull = convertToCNY(sub.amount, sub.currency, rates);
            const monthlyEq = getMonthlyEquivalentCNY(sub, rates);
            const nextInfo = getNextBillingInfo(sub);
            const pm = data.paymentMethods.find((p) => p.id === sub.paymentMethodId);
            const periodKey = `${sub.id}_${currentYM}`;
            const billedThisMonth = data.processedBillingKeys.includes(periodKey);
            const settledTx = isVar
              ? data.transactions.find((t) => t.billingPeriodKey === periodKey)
              : undefined;

            return (
              <div
                key={sub.id}
                onClick={() => openEditModal(sub)}
                className={`rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-4 shadow-2xs transition-opacity cursor-pointer ${
                  sub.status !== 'active' ? 'opacity-65' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-xs"
                      style={{ backgroundColor: sub.color }}
                    >
                      <DynamicIcon name={sub.icon} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-sm truncate">{sub.name}</span>
                        {isVar ? (
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-bold shrink-0">
                            按量浮动
                          </span>
                        ) : (
                          sub.status === 'active' && (
                            <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold shrink-0">
                              生效中
                            </span>
                          )
                        )}
                      </div>

                      <div className="flex items-center flex-wrap gap-1.5 mt-1 text-[11px] text-[var(--text-secondary)]">
                        <span>
                          {isVar
                            ? `每月 ${sub.billingDay} 号核对${
                                sub.freeQuota ? ` · 免${sub.freeQuota}${sub.unitName || ''}` : ''
                              }`
                            : `${getCycleLabel(sub.cycle)} · 每期 ${sub.billingDay} 号`}
                        </span>
                        {pm && (
                          <span
                            className="px-1.5 py-0.2 rounded text-[10px] font-medium"
                            style={{ backgroundColor: `${pm.color}1C`, color: pm.color }}
                          >
                            {pm.name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Price Column */}
                  <div className="text-right shrink-0">
                    {isVar ? (
                      <>
                        <div className="text-sm font-extrabold text-[var(--text-primary)]">
                          {settledTx
                            ? `本月 ¥${settledTx.amount}`
                            : billedThisMonth
                            ? '本月 ¥0'
                            : '按实结算'}
                        </div>
                        {sub.unitPrice ? (
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            超额 ¥{sub.unitPrice}/{sub.unitName || '单位'}
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <>
                        <div className="text-base font-extrabold">
                          {CURRENCY_META[sub.currency].symbol}
                          {sub.amount}
                          <span className="text-[11px] font-normal text-[var(--text-secondary)]">
                            /{getCycleLabel(sub.cycle).slice(1)}
                          </span>
                        </div>
                        {sub.currency !== 'CNY' && (
                          <div className="text-[11px] text-[var(--accent)] font-medium">
                            ≈ {formatMoney(cnyFull)}
                          </div>
                        )}
                        {sub.cycle !== 'monthly' && (
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            月均 {formatMoney(monthlyEq)}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Bottom Status & Action Footer */}
                <div
                  className="mt-3 pt-2.5 border-t border-[var(--border-soft)] flex items-center justify-between gap-2 text-xs"
                  onClick={(e) => e.stopPropagation()}
                >
                  {isVar && sub.status === 'active' ? (
                    <>
                      <div className="flex items-center gap-1.5 text-[11px] min-w-0">
                        {billedThisMonth ? (
                          <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold whitespace-nowrap">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            {settledTx ? `本期已入账 ¥${settledTx.amount}` : '本期未超额 (¥0)'}
                          </span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400 font-medium truncate">
                            待核对本月实际用量扣费
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {sub.portalUrl && (
                          <button
                            onClick={() => openPortalUrl(sub.portalUrl!, `${sub.name} · 自助查账`)}
                            className="px-2.5 py-1 rounded-lg bg-[var(--accent)]/12 text-[var(--accent)] text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span>查校园网</span>
                          </button>
                        )}
                        <button
                          onClick={() => openSettleModal(sub)}
                          className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shadow-2xs"
                        >
                          <Calculator className="w-3 h-3 shrink-0" />
                          <span>{billedThisMonth ? '重填本期' : '结算本期'}</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)] min-w-0">
                        {sub.status === 'active' ? (
                          <>
                            <span className="flex items-center gap-1 whitespace-nowrap">
                              <Clock className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                              {nextInfo.daysLeft === 0
                                ? '今天扣费'
                                : `${nextInfo.daysLeft}天后扣费 (${nextInfo.nextDateStr.slice(5)})`}
                            </span>
                            {billedThisMonth && (
                              <span className="flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-medium whitespace-nowrap shrink-0">
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                已入账
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="truncate">{sub.note || '当前不计入自动扣费'}</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {sub.status !== 'active' && (
                          <button
                            onClick={() => onChangeStatus(sub.id, 'active')}
                            className="px-2 py-1 rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                          >
                            <PlayCircle className="w-3 h-3 shrink-0" />
                            恢复
                          </button>
                        )}
                        {sub.status === 'active' && (
                          <button
                            onClick={() => onChangeStatus(sub.id, 'paused')}
                            className="px-2 py-1 rounded-lg bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                          >
                            <PauseCircle className="w-3 h-3 shrink-0" />
                            暂停
                          </button>
                        )}
                        {sub.status !== 'cancelled' && (
                          <button
                            onClick={() => onChangeStatus(sub.id, 'cancelled')}
                            className="px-2 py-1 rounded-lg bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-[11px] font-medium flex items-center gap-1 whitespace-nowrap"
                          >
                            <Ban className="w-3 h-3 shrink-0" />
                            取消
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Variable Usage Bill Settlement Modal (e.g. SCU Campus Network) */}
      {settlingSub && (
        <div
          onClick={() => setSettlingSub(null)}
          className="fixed inset-0 z-[57] flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">结算本月 · {settlingSub.name}</h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  结算月份：{currentYM}（按实际超额扣费入账）
                </p>
              </div>
              <button
                onClick={() => setSettlingSub(null)}
                className="p-1.5 rounded-full text-[var(--text-secondary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {settlingSub.portalUrl && (
              <button
                onClick={() =>
                  openPortalUrl(settlingSub.portalUrl!, `${settlingSub.name} · 自助查账`)
                }
                className="w-full py-2.5 px-3 rounded-2xl bg-[var(--accent)]/12 text-[var(--accent)] text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>在内置窗口打开川大校园网自服务查本月时长/扣费</span>
              </button>
            )}

            {/* Overage Usage Calculator */}
            <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)]/70 space-y-2.5">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <Calculator className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>超额用量换算器（输入总用量自动算钱）</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <label className="text-[10px] text-[var(--text-secondary)] block mb-1">
                    本月总用 ({settlingSub.unitName || '小时'})
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={settleUsageStr}
                    onChange={(e) =>
                      handleUsageInputChange(e.target.value, settleFreeStr, settlePriceStr)
                    }
                    placeholder="如 125"
                    className="w-full px-2.5 py-2 rounded-xl bg-[var(--bg-card)] font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-secondary)] block mb-1">
                    免费额度 ({settlingSub.unitName || '小时'})
                  </label>
                  <input
                    type="number"
                    value={settleFreeStr}
                    onChange={(e) =>
                      handleUsageInputChange(settleUsageStr, e.target.value, settlePriceStr)
                    }
                    className="w-full px-2.5 py-2 rounded-xl bg-[var(--bg-card)] font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-secondary)] block mb-1">
                    超额单价 (¥)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={settlePriceStr}
                    onChange={(e) =>
                      handleUsageInputChange(settleUsageStr, settleFreeStr, e.target.value)
                    }
                    className="w-full px-2.5 py-2 rounded-xl bg-[var(--bg-card)] font-semibold outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Direct Actual Fee Input */}
            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                本月实际应扣金额 (¥，也可直接手填查到的扣费)
              </label>
              <input
                type="number"
                step="0.01"
                value={settleAmountStr}
                onChange={(e) => setSettleAmountStr(e.target.value)}
                placeholder="输入本月实际扣费金额"
                className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-base font-extrabold outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={() => handleConfirmSettle(true)}
                className="py-3 rounded-2xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 text-xs font-bold"
              >
                本月未超额 (0元免扣)
              </button>
              <button
                onClick={() => handleConfirmSettle(false)}
                disabled={settleAmountStr === '' || isNaN(parseFloat(settleAmountStr))}
                className="py-3 rounded-2xl bg-[var(--accent)] disabled:opacity-40 text-white text-xs font-bold shadow-sm"
              >
                记入本月账单
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Subscription Modal */}
      {isModalOpen && (
        <div
          onClick={() => setIsModalOpen(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{editingSub ? '编辑周期项目' : '新增订阅 / 按量费用'}</h3>
              <div className="flex items-center gap-1.5">
                {editingSub && (
                  <button
                    onClick={() => {
                      onDeleteSubscription(editingSub.id);
                      setIsModalOpen(false);
                    }}
                    className="p-2 rounded-full text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="p-2 rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Fixed vs Variable Mode Switcher */}
            <div className="grid grid-cols-2 rounded-2xl bg-[var(--bg-subtle)] p-1 text-xs">
              <button
                onClick={() => setBillingMode('fixed')}
                className={`py-2 rounded-xl font-bold transition-all ${
                  billingMode === 'fixed'
                    ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                固定金额自动扣费
              </button>
              <button
                onClick={() => setBillingMode('variable')}
                className={`py-2 rounded-xl font-bold transition-all ${
                  billingMode === 'variable'
                    ? 'bg-[var(--bg-card)] text-amber-600 dark:text-amber-400 shadow-2xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                按量浮动 (校园网/水电)
              </button>
            </div>

            {/* Name & Icon preview */}
            <div className="flex items-center gap-3">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-sm"
                style={{ backgroundColor: color }}
              >
                <DynamicIcon name={icon} className="w-6 h-6" />
              </div>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  billingMode === 'variable'
                    ? '名称（如：川大校园网、寝室电费）'
                    : '订阅名称（如 Gemini Pro、话费月租）'
                }
                className="flex-1 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-sm font-semibold outline-none"
              />
            </div>

            {billingMode === 'fixed' ? (
              <>
                <div className="grid grid-cols-5 gap-2">
                  <div className="col-span-3">
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      扣费金额
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={amountStr}
                      onChange={(e) => setAmountStr(e.target.value)}
                      placeholder="19.99"
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-sm font-bold outline-none"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      计价币种
                    </label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                      className="w-full px-3 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-sm font-semibold outline-none"
                    >
                      {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                        <option key={code} value={code}>
                          {CURRENCY_META[code].flag} {code}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {currency !== 'CNY' && parseFloat(amountStr) > 0 && (
                  <div className="text-xs text-[var(--accent)] bg-[var(--accent)]/10 px-3 py-2 rounded-xl flex items-center justify-between">
                    <span>
                      按当前汇率 (1 {currency} = ¥{rates[currency]}) 折算：
                      <strong>
                        {formatMoney(convertToCNY(parseFloat(amountStr), currency, rates))}
                      </strong>
                    </span>
                    <button onClick={openRateEditor} className="underline font-semibold">
                      微调汇率
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      扣费周期
                    </label>
                    <div className="grid grid-cols-3 rounded-2xl bg-[var(--bg-subtle)] p-1">
                      {(['monthly', 'quarterly', 'yearly'] as BillingCycle[]).map((c) => (
                        <button
                          key={c}
                          onClick={() => setCycle(c)}
                          className={`py-1.5 rounded-xl text-xs font-semibold transition-all ${
                            cycle === c
                              ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-2xs'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {c === 'monthly' ? '月付' : c === 'quarterly' ? '季付' : '年付'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      每期扣费日 (1-31号)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={billingDay}
                      onChange={(e) => setBillingDay(Number(e.target.value))}
                      className="w-full px-3.5 py-2 rounded-2xl bg-[var(--bg-subtle)] text-sm font-semibold outline-none"
                    />
                  </div>
                </div>
              </>
            ) : (
              /* Variable Usage Configuration Fields */
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      免费额度
                    </label>
                    <input
                      type="number"
                      value={freeQuotaStr}
                      onChange={(e) => setFreeQuotaStr(e.target.value)}
                      placeholder="如 90"
                      className="w-full px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-xs font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      超额单价 (¥)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={unitPriceStr}
                      onChange={(e) => setUnitPriceStr(e.target.value)}
                      placeholder="如 0.2"
                      className="w-full px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-xs font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      计量单位
                    </label>
                    <input
                      type="text"
                      value={unitName}
                      onChange={(e) => setUnitName(e.target.value)}
                      placeholder="小时/度/GB"
                      className="w-full px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-xs font-bold outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      每月核对日 (1-31号)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={billingDay}
                      onChange={(e) => setBillingDay(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-xs font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[var(--text-secondary)] block mb-1">
                      自助查账网址 (可选)
                    </label>
                    <input
                      type="url"
                      value={portalUrl}
                      onChange={(e) => setPortalUrl(e.target.value)}
                      placeholder="https://serv.scu.edu.cn/"
                      className="w-full px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] text-xs outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Payment Method */}
            <div>
              <label className="text-[11px] text-[var(--text-secondary)] block mb-1.5">
                绑定扣费渠道标签
              </label>
              <div className="flex flex-wrap gap-1.5">
                {data.paymentMethods.map((pm) => (
                  <button
                    key={pm.id}
                    onClick={() => setPaymentMethodId(pm.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
                      paymentMethodId === pm.id
                        ? 'text-white shadow-xs'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                    }`}
                    style={paymentMethodId === pm.id ? { backgroundColor: pm.color } : undefined}
                  >
                    {pm.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Color & Icon Picker */}
            <div className="space-y-2">
              <label className="text-[11px] text-[var(--text-secondary)] block">卡片配色与图标</label>
              <div className="flex gap-2 overflow-x-auto no-scrollbar py-0.5">
                {MORANDI_PALETTE.map((c) => (
                  <button
                    key={c}
                    onClick={() => setColor(c)}
                    className={`w-6 h-6 rounded-full shrink-0 transition-transform ${
                      color === c ? 'scale-125 ring-2 ring-offset-2 ring-[var(--accent)]' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-1">
                {SELECTABLE_ICONS.slice(0, 20).map((ic) => (
                  <button
                    key={ic}
                    onClick={() => setIcon(ic)}
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      icon === ic
                        ? 'bg-[var(--accent)] text-white'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <DynamicIcon name={ic} className="w-4 h-4" />
                  </button>
                ))}
              </div>
            </div>

            {/* Note */}
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="备注说明"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-xs outline-none"
            />

            <button
              onClick={handleSaveSub}
              disabled={!name.trim() || (billingMode === 'fixed' && !parseFloat(amountStr))}
              className="w-full py-3 rounded-2xl bg-[var(--accent)] disabled:opacity-40 text-white font-bold text-sm shadow-md active:scale-98 transition-all"
            >
              {editingSub ? '保存修改' : billingMode === 'variable' ? '添加按量浮动项目' : '添加固定订阅'}
            </button>
          </div>
        </div>
      )}

      {/* Multi-Currency Exchange Rate Modal */}
      {isRateModalOpen && (
        <div
          onClick={() => setIsRateModalOpen(false)}
          className="fixed inset-0 z-[56] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">外币汇率设置</h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  上次更新：{data.exchangeRates.lastUpdated}
                </p>
              </div>
              <button
                onClick={() => setIsRateModalOpen(false)}
                className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <button
              onClick={handleRefreshLiveRates}
              disabled={refreshingRates}
              className="w-full py-2.5 rounded-2xl bg-[var(--accent)]/12 text-[var(--accent)] text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingRates ? 'animate-spin' : ''}`} />
              <span>联网拉取今日实时汇率</span>
            </button>

            <div className="space-y-2.5">
              {(['USD', 'HKD', 'EUR', 'JPY', 'GBP'] as CurrencyCode[]).map((code) => (
                <div key={code} className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold">
                    {CURRENCY_META[code].flag} 1 {code} =
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[var(--text-secondary)]">¥</span>
                    <input
                      type="number"
                      step="0.001"
                      value={draftRates[code]}
                      onChange={(e) =>
                        setDraftRates((prev) => ({ ...prev, [code]: e.target.value }))
                      }
                      className="w-24 px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] text-right font-bold outline-none"
                    />
                  </div>
                </div>
              ))}
            </div>

            <button
              onClick={handleSaveManualRates}
              className="w-full py-2.5 rounded-2xl bg-[var(--accent)] text-white text-xs font-bold shadow-sm"
            >
              保存汇率
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
