import React, { useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { useBackClose } from '../utils/backStack';
import { DynamicIcon } from './DynamicIcon';

export interface SelectOption {
  value: string;
  label: string;
  subLabel?: string;
  color?: string;
  icon?: string;
  badge?: string;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  title: string;
  placeholder?: string;
  triggerClassName?: string;
  compact?: boolean;
}

export const CustomSelect: React.FC<Props> = ({
  value,
  onChange,
  options,
  title,
  placeholder = '请选择',
  triggerClassName = '',
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  useBackClose(open, () => setOpen(false));

  const selected = options.find((o) => o.value === value);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`flex items-center justify-between gap-1.5 rounded-xl bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-primary)] outline-none active:scale-97 transition-transform ${
          compact ? 'px-2.5 py-1.5 shrink-0' : 'w-full min-w-0 px-3 py-2.5 rounded-2xl'
        } ${triggerClassName}`}
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          {selected?.color && !selected.icon && (
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: selected.color }}
            />
          )}
          <span className="truncate">{selected ? selected.label : placeholder}</span>
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
      </button>

      {open && (
        <div
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[72] flex items-end justify-center bg-black/45 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-[var(--bg-card)] border-t border-[var(--border-soft)] p-5 space-y-3.5 max-h-[75vh] flex flex-col shadow-2xl"
          >
            {/* Drag Handle + Title */}
            <div className="shrink-0 space-y-2.5">
              <div className="w-10 h-1 rounded-full bg-[var(--border-soft)] mx-auto" />
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold">{title}</h3>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Clean Scrollable Options List */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-1.5 pr-0.5 pb-2">
              {options.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full px-3.5 py-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] ${
                      isSelected
                        ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                        : 'border-transparent bg-[var(--bg-subtle)]/65 text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {opt.icon ? (
                        <div
                          className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0 shadow-2xs"
                          style={{ backgroundColor: opt.color || '#687CE8' }}
                        >
                          <DynamicIcon name={opt.icon} className="w-4 h-4" />
                        </div>
                      ) : opt.color ? (
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0"
                          style={{ backgroundColor: opt.color }}
                        />
                      ) : null}

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold truncate">{opt.label}</span>
                          {opt.badge && (
                            <span className="px-1.5 py-0.5 rounded-md bg-[var(--bg-card)] text-[10px] font-bold text-[var(--text-secondary)] shrink-0">
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        {opt.subLabel && (
                          <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                            {opt.subLabel}
                          </div>
                        )}
                      </div>
                    </div>

                    {isSelected && (
                      <div className="w-6 h-6 rounded-full bg-[var(--accent)] text-white flex items-center justify-center shrink-0">
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
