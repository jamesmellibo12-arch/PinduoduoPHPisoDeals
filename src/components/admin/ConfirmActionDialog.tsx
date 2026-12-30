import { AlertTriangle, X } from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';

interface ConfirmActionDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmActionDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmActionDialogProps) {
  useBackNavigation(open && !busy, onCancel);

  if (!open) return null;

  return (
    <div
      className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-[70] flex items-end justify-center bg-black/55 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full rounded-t-2xl border border-[#E3DDD9] bg-white p-5 pb-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
                destructive
                  ? 'border-[#F2CFD4] bg-[#FDF2F3] text-[#B8142C]'
                  : 'border-[#E8DAC0] bg-[#FAF5EA] text-[#A97E2F]'
              }`}
            >
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h3 id="confirm-dialog-title" className="font-display text-[16px] font-bold text-[#1A1615]">
                {title}
              </h3>
              <p className="mt-1 text-[13px] leading-relaxed text-[#5E5552]">{description}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#5E5552] hover:bg-[#F5F3F1] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex flex-col-reverse gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[44px] rounded-xl border border-[#DDD6D2] bg-white px-4 text-[13px] font-semibold text-[#1A1615] hover:bg-[#F5F3F1] disabled:opacity-50 cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm()}
            className={`min-h-[44px] rounded-xl px-4 text-[13px] font-semibold text-white disabled:opacity-60 transition-colors cursor-pointer ${
              destructive
                ? 'bg-[#B8142C] hover:bg-[#990F23]'
                : 'bg-[#191615] hover:bg-[#2F2927]'
            }`}
          >
            {busy ? 'Processing…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
