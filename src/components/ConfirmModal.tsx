import { AlertTriangle, Loader2 } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  secondaryActionLabel?: string;
  variant?: 'danger' | 'primary';
  busy?: boolean;
  onConfirm: () => void;
  onSecondaryAction?: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel,
  secondaryActionLabel,
  variant = 'primary',
  busy = false,
  onConfirm,
  onSecondaryAction,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#16232E]/45 px-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-[#DCE6EA] bg-white p-6 shadow-xl">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
              variant === 'danger'
                ? 'bg-[#FDF2F0] text-[#C93B2B]'
                : 'bg-[#EBF7F5] text-[#0F8C7D]'
            }`}
          >
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h3 id="confirm-modal-title" className="text-base font-semibold text-[#16232E]">
              {title}
            </h3>
            <p className="mt-1.5 text-sm leading-6 text-[#556877]">{description}</p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="inline-flex h-10 items-center rounded-lg border border-[#DCE6EA] bg-white px-4 text-sm font-medium text-[#16232E] transition-colors hover:bg-[#EFF5F7] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            Hủy
          </button>

          {secondaryActionLabel && onSecondaryAction && (
            <button
              type="button"
              disabled={busy}
              onClick={onSecondaryAction}
              className="inline-flex h-10 items-center rounded-lg border border-[#0F8C7D] bg-[#EBF7F5] px-4 text-sm font-medium text-[#0F8C7D] transition-colors hover:bg-[#D8F0EC] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {secondaryActionLabel}
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold text-white transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 ${
              variant === 'danger'
                ? 'bg-[#C93B2B] hover:bg-[#AD3022]'
                : 'bg-[#0F8C7D] hover:bg-[#0C7568]'
            }`}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
