import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useBackClose } from '../utils/backStack';

export interface ConfirmState {
  title: string;
  message: string;
  confirmText?: string;
  variant?: 'danger' | 'primary';
  onConfirm: () => void;
}

interface Props {
  state: ConfirmState | null;
  onClose: () => void;
}

export const ConfirmDialog: React.FC<Props> = ({ state, onClose }) => {
  useBackClose(Boolean(state), onClose);
  if (!state) return null;

  const isPrimary = state.variant === 'primary';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-5 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xs rounded-3xl bg-[var(--bg-card)] border border-[var(--border-soft)] p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
              isPrimary
                ? 'bg-[var(--accent)]/12 text-[var(--accent)]'
                : 'bg-rose-500/12 text-rose-500'
            }`}
          >
            {isPrimary ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <AlertTriangle className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold">{state.title}</h3>
            <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
              {state.message}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="py-2.5 rounded-2xl bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-primary)]"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => {
              state.onConfirm();
              onClose();
            }}
            className={`py-2.5 rounded-2xl text-white text-xs font-bold shadow-xs ${
              isPrimary ? 'bg-[var(--accent)]' : 'bg-rose-500'
            }`}
          >
            {state.confirmText || (isPrimary ? '确认修改' : '确认删除')}
          </button>
        </div>
      </div>
    </div>
  );
};
