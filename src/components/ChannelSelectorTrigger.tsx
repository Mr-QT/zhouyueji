import React, { useMemo, useState } from 'react';
import { ChevronDown, Check, Wallet, Layers, X } from 'lucide-react';
import { BalanceAccount, PaymentMethod } from '../types';
import { formatMoney, getUnifiedChannels } from '../utils/dateAndMoney';
import { useBackClose } from '../utils/backStack';
import { DynamicIcon } from './DynamicIcon';

interface Props {
  selectedId: string;
  onSelect: (channelId: string) => void;
  directMethods: PaymentMethod[];
  balanceAccounts: BalanceAccount[];
  compact?: boolean;
}

export const ChannelSelectorTrigger: React.FC<Props> = ({
  selectedId,
  onSelect,
  directMethods,
  balanceAccounts,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  useBackClose(open, () => setOpen(false));

  const { allMap, primaryList, secondaryBalanceList } = useMemo(
    () => getUnifiedChannels(directMethods, balanceAccounts),
    [directMethods, balanceAccounts]
  );

  const current = allMap.get(selectedId) || primaryList[0];

  return (
    <>
      <div className="flex items-center justify-between gap-1.5 min-w-0 flex-1">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-secondary)] shrink-0 whitespace-nowrap active:scale-95 transition-transform"
        >
          <Wallet className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
          <span>选择渠道</span>
          <ChevronDown className="w-3 h-3 shrink-0" />
        </button>

        {current && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-white shadow-2xs min-w-0 active:scale-95 transition-transform"
            style={{ backgroundColor: current.color }}
          >
            <span className="truncate">{current.name}</span>
            {!compact && current.balanceAccount && (
              <span className="text-[10px] font-medium opacity-90 shrink-0">
                ({formatMoney(current.balanceAccount.balance, current.balanceAccount.currency)})
              </span>
            )}
          </button>
        )}
      </div>

      {open && (
        <div
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[65] flex items-end justify-center bg-black/45 backdrop-blur-[2px] touch-none"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-4 max-h-[82vh] flex flex-col"
          >
            <div className="flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold">选择支付 / 扣款渠道</h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  自动记住你的选择，下次记账无需重复选
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y space-y-4 pr-0.5">
              {/* Primary Channels (校园卡 + Direct Payment Channels) */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-[var(--text-secondary)]">
                  常用渠道与校园卡
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {primaryList.map((ch) => {
                    const isSelected = current?.id === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          onSelect(ch.id);
                          setOpen(false);
                        }}
                        className={`p-3 rounded-2xl border text-left flex items-center justify-between gap-2 transition-all ${
                          isSelected
                            ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                            : 'border-[var(--border-soft)] bg-[var(--bg-subtle)]/50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
                            style={{ backgroundColor: ch.color }}
                          >
                            <DynamicIcon name={ch.icon || 'CreditCard'} className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{ch.name}</div>
                            {ch.balanceAccount ? (
                              <div className="text-[10px] text-[var(--accent)] font-semibold truncate">
                                余 {formatMoney(ch.balanceAccount.balance, ch.balanceAccount.currency)}
                              </div>
                            ) : (
                              <div className="text-[10px] text-[var(--text-secondary)]">直接支付</div>
                            )}
                          </div>
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-[var(--accent)] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Secondary Prepaid Balance Pools */}
              {secondaryBalanceList.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-secondary)]">
                    <Layers className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>预充值余额系统（消费自动扣减对应余额池）</span>
                  </div>
                  <div className="space-y-1.5">
                    {secondaryBalanceList.map((ch) => {
                      const isSelected = current?.id === ch.id;
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => {
                            onSelect(ch.id);
                            setOpen(false);
                          }}
                          className={`w-full p-3 rounded-2xl border text-left flex items-center justify-between gap-2 transition-all ${
                            isSelected
                              ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                              : 'border-[var(--border-soft)] bg-[var(--bg-subtle)]/50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
                              style={{ backgroundColor: ch.color }}
                            >
                              <DynamicIcon name={ch.icon || 'Wallet'} className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">{ch.name}</div>
                              <div className="text-[10px] text-[var(--text-secondary)]">
                                当前可用余额：
                                <strong className="text-[var(--text-primary)] ml-0.5">
                                  {formatMoney(ch.balanceAccount.balance, ch.balanceAccount.currency)}
                                </strong>
                              </div>
                            </div>
                          </div>
                          {isSelected && <Check className="w-4 h-4 text-[var(--accent)] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
