import React, { useMemo, useState } from 'react';
import { X, Search, Filter } from 'lucide-react';
import { AppData, Transaction } from '../types';
import { formatMoney, getUnifiedChannels } from '../utils/dateAndMoney';
import { useBackClose } from '../utils/backStack';
import { DynamicIcon } from './DynamicIcon';
import { CustomSelect } from './CustomSelect';
import { SmartScroll } from './SmartScroll';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  data: AppData;
  onEditTx: (tx: Transaction) => void;
}

export const SearchModal: React.FC<Props> = ({ isOpen, onClose, data, onEditTx }) => {
  const [keyword, setKeyword] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [pmFilter, setPmFilter] = useState<string>('all');
  useBackClose(isOpen, onClose);

  const catMap = useMemo(() => {
    return new Map(data.categories.map((c) => [c.id, c]));
  }, [data.categories]);

  const { allMap: channelMap, primaryList, secondaryBalanceList } = useMemo(
    () => getUnifiedChannels(data.paymentMethods, data.balanceAccounts),
    [data.paymentMethods, data.balanceAccounts]
  );

  const allChannels = useMemo(
    () => [...primaryList, ...secondaryBalanceList],
    [primaryList, secondaryBalanceList]
  );

  const results = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return data.transactions
      .filter((tx) => {
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (catFilter !== 'all' && tx.categoryId !== catFilter) return false;
        if (pmFilter !== 'all' && tx.paymentMethodId !== pmFilter) return false;
        if (kw) {
          const catName = catMap.get(tx.categoryId)?.name.toLowerCase() || '';
          const pmName = tx.paymentMethodId
            ? channelMap.get(tx.paymentMethodId)?.name.toLowerCase() || ''
            : '';
          const matchNote = tx.note.toLowerCase().includes(kw);
          const matchAmount = String(tx.amount).includes(kw);
          if (!matchNote && !catName.includes(kw) && !pmName.includes(kw) && !matchAmount) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => (b.date === a.date ? b.createdAt - a.createdAt : b.date.localeCompare(a.date)));
  }, [data.transactions, keyword, typeFilter, catFilter, pmFilter, catMap, channelMap]);

  const summary = useMemo(() => {
    let exp = 0;
    let inc = 0;
    results.forEach((r) => {
      if (r.type === 'expense') exp += r.amount;
      else inc += r.amount;
    });
    return { exp: Number(exp.toFixed(2)), inc: Number(inc.toFixed(2)) };
  }, [results]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--bg-page)] overflow-hidden">
      {/* Top Search Bar */}
      <div className="shrink-0 px-4 pt-4 pb-3 bg-[var(--bg-card)] border-b border-[var(--border-soft)] space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="flex-1 min-w-0 flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)]">
            <Search className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <input
              type="text"
              autoFocus
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜备注、分类、渠道（如：校园卡、猪脚饭）"
              className="w-full min-w-0 bg-transparent text-xs outline-none"
            />
            {keyword && (
              <button onClick={() => setKeyword('')} className="text-[var(--text-secondary)] shrink-0">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            onClick={onClose}
            className="px-2.5 py-2 text-xs font-semibold text-[var(--text-secondary)] shrink-0 whitespace-nowrap"
          >
            关闭
          </button>
        </div>

        {/* Multi-dimensional Filters (Custom Styled Bottom Sheets!) */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar text-xs">
          <Filter className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <CustomSelect
            compact
            title="选择收支类型"
            value={typeFilter}
            onChange={(v) => setTypeFilter(v as 'all' | 'expense' | 'income')}
            options={[
              { value: 'all', label: '全部收支' },
              { value: 'expense', label: '仅看花销', color: '#DF826C' },
              { value: 'income', label: '仅看收入', color: '#10B981' },
            ]}
          />

          <CustomSelect
            compact
            title="筛选收支分类"
            value={catFilter}
            onChange={setCatFilter}
            options={[
              { value: 'all', label: '全部分类' },
              ...data.categories.map((c) => ({
                value: c.id,
                label: c.name,
                badge: c.type === 'income' ? '收入' : undefined,
                icon: c.icon,
                color: c.color,
              })),
            ]}
          />

          <CustomSelect
            compact
            title="筛选支付/扣款渠道"
            value={pmFilter}
            onChange={setPmFilter}
            options={[
              { value: 'all', label: '全部渠道' },
              ...allChannels.map((p) => ({
                value: p.id,
                label: p.name,
                icon: p.icon,
                color: p.color,
              })),
            ]}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] pt-1">
          <span>共找到 {results.length} 笔记录</span>
          <div className="flex items-center gap-3">
            <span>
              支出合计 <strong className="text-[var(--text-primary)]">{formatMoney(summary.exp)}</strong>
            </span>
            {summary.inc > 0 && (
              <span>
                收入合计 <strong className="text-emerald-600">{formatMoney(summary.inc)}</strong>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Results List */}
      <SmartScroll className="flex-1" innerClassName="p-4 space-y-2">
        {results.length === 0 ? (
          <div className="text-center py-16 text-xs text-[var(--text-secondary)]">
            没有符合筛选条件的账单记录
          </div>
        ) : (
          results.map((tx) => {
            const cat = catMap.get(tx.categoryId);
            const ch = tx.paymentMethodId ? channelMap.get(tx.paymentMethodId) : undefined;
            return (
              <button
                key={tx.id}
                onClick={() => onEditTx(tx)}
                className="w-full p-3.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-soft)] flex items-center justify-between text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: cat?.color || '#98A0AE' }}
                  >
                    <DynamicIcon name={cat?.icon || 'MoreHorizontal'} className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold truncate">{cat?.name || '分类'}</span>
                      {ch && (
                        <span
                          className="px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0"
                          style={{ backgroundColor: `${ch.color}1C`, color: ch.color }}
                        >
                          {ch.name}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                      {tx.date} {tx.note ? `· ${tx.note}` : ''}
                    </div>
                  </div>
                </div>
                <span
                  className={`text-sm font-bold shrink-0 ml-2 ${
                    tx.type === 'income' ? 'text-emerald-600' : ''
                  }`}
                >
                  {tx.type === 'income' ? '+' : '-'}
                  {formatMoney(tx.amount)}
                </span>
              </button>
            );
          })
        )}
      </SmartScroll>
    </div>
  );
};
