import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X, HelpCircle } from 'lucide-react';

export type ToastVariant = 'info' | 'success' | 'error';

interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
}

interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
  resolve: (confirmed: boolean) => void;
}

export interface PromptField {
  key: string;
  label: string;
  defaultValue: string;
  type?: 'text' | 'number';
  step?: string;
  min?: string;
}

interface PromptRequest {
  title: string;
  subtitle?: string;
  fields: PromptField[];
  confirmLabel: string;
  resolve: (values: Record<string, string> | null) => void;
}

type DialogListener = {
  onToast: (t: ToastItem) => void;
  onConfirm: (req: ConfirmRequest) => void;
  onPrompt: (req: PromptRequest) => void;
};

let activeListener: DialogListener | null = null;

export function appToast(message: string, variant: ToastVariant = 'info') {
  if (!activeListener) {
    console.log(`[Toast:${variant}]`, message);
    return;
  }
  activeListener.onToast({
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    message,
    variant,
  });
}

export function appConfirm(
  message: string,
  options?: {
    title?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    danger?: boolean;
  }
): Promise<boolean> {
  if (!activeListener) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    activeListener!.onConfirm({
      title: options?.title || 'Confirmar ação',
      message,
      confirmLabel: options?.confirmLabel || 'Confirmar',
      cancelLabel: options?.cancelLabel || 'Cancelar',
      danger: Boolean(options?.danger),
      resolve,
    });
  });
}

export function appPrompt(options: {
  title: string;
  subtitle?: string;
  fields: PromptField[];
  confirmLabel?: string;
}): Promise<Record<string, string> | null> {
  if (!activeListener) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    activeListener!.onPrompt({
      title: options.title,
      subtitle: options.subtitle,
      fields: options.fields,
      confirmLabel: options.confirmLabel || 'Salvar',
      resolve,
    });
  });
}

export const AppDialogHost: React.FC = () => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmQueue, setConfirmQueue] = useState<ConfirmRequest[]>([]);
  const [promptQueue, setPromptQueue] = useState<PromptRequest[]>([]);
  const [promptValues, setPromptValues] = useState<Record<string, string>>({});

  useEffect(() => {
    activeListener = {
      onToast: (toast) => {
        setToasts((prev) => [...prev.slice(-3), toast]);
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((item) => item.id !== toast.id));
        }, 4000);
      },
      onConfirm: (req) => {
        setConfirmQueue((prev) => [...prev, req]);
      },
      onPrompt: (req) => {
        const initial: Record<string, string> = {};
        req.fields.forEach((f) => {
          initial[f.key] = f.defaultValue;
        });
        setPromptValues(initial);
        setPromptQueue((prev) => [...prev, req]);
      },
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmQueue.length > 0) {
          finishConfirm(false);
        } else if (promptQueue.length > 0) {
          finishPrompt(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      activeListener = null;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [confirmQueue.length, promptQueue.length]);

  const currentConfirm = confirmQueue[0] || null;
  const currentPrompt = !currentConfirm ? promptQueue[0] || null : null;

  const finishConfirm = (accepted: boolean) => {
    if (!currentConfirm) return;
    currentConfirm.resolve(accepted);
    setConfirmQueue((prev) => prev.slice(1));
  };

  const finishPrompt = (values: Record<string, string> | null) => {
    if (!currentPrompt) return;
    currentPrompt.resolve(values);
    const nextQueue = promptQueue.slice(1);
    setPromptQueue(nextQueue);
    if (nextQueue[0]) {
      const nextInit: Record<string, string> = {};
      nextQueue[0].fields.forEach((f) => {
        nextInit[f.key] = f.defaultValue;
      });
      setPromptValues(nextInit);
    }
  };

  return (
    <>
      {/* Non-blocking Toasts */}
      {toasts.length > 0 && (
        <div className="fixed top-[max(1rem,env(safe-area-inset-top))] right-4 z-[90] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
          {toasts.map((t) => {
            const palette =
              t.variant === 'error'
                ? 'bg-[#2a0c0a] border-[#c0261c] text-[#f2e8d2]'
                : t.variant === 'success'
                ? 'bg-[#122415] border-emerald-500/70 text-[#f2e8d2]'
                : 'bg-[#1e120d] border-[#d9ac3c] text-[#f2e8d2]';

            const Icon =
              t.variant === 'error'
                ? AlertTriangle
                : t.variant === 'success'
                ? CheckCircle2
                : Info;

            const iconColor =
              t.variant === 'error'
                ? 'text-[#f87171]'
                : t.variant === 'success'
                ? 'text-emerald-400'
                : 'text-[#d9ac3c]';

            return (
              <div
                key={t.id}
                className={`pointer-events-auto p-3.5 rounded-xl border shadow-2xl flex items-start gap-2.5 text-xs animate-fade-in backdrop-blur-md ${palette}`}
              >
                <Icon className={`w-4 h-4 flex-none mt-0.5 ${iconColor}`} />
                <span className="flex-1 leading-relaxed font-medium">{t.message}</span>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                  className="text-[#ab9a86] hover:text-white cursor-pointer flex-none"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirmation Modal */}
      {currentConfirm && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) finishConfirm(false);
          }}
          className="fixed inset-0 z-[95] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-modal-title"
            className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-sm p-5 space-y-4 shadow-2xl animate-fade-in"
          >
            <div className="flex items-start gap-3">
              <div
                className={`p-2 rounded-xl flex-none border ${
                  currentConfirm.danger
                    ? 'bg-[#c0261c]/15 border-[#c0261c]/50 text-[#f87171]'
                    : 'bg-[#d9ac3c]/15 border-[#d9ac3c]/40 text-[#d9ac3c]'
                }`}
              >
                <HelpCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 id="confirm-modal-title" className="font-cinzel text-sm font-bold text-[#d9ac3c]">
                  {currentConfirm.title}
                </h3>
                <p className="text-xs text-[#f2e8d2] leading-relaxed">{currentConfirm.message}</p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#3b1b18]">
              <button
                type="button"
                onClick={() => finishConfirm(false)}
                className="px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-xs font-semibold cursor-pointer"
              >
                {currentConfirm.cancelLabel}
              </button>
              <button
                type="button"
                onClick={() => finishConfirm(true)}
                className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                  currentConfirm.danger
                    ? 'bg-[#c0261c] hover:bg-[#a01f17] text-white'
                    : 'bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] hover:brightness-110'
                }`}
              >
                {currentConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multi-field Prompt Modal */}
      {currentPrompt && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) finishPrompt(null);
          }}
          className="fixed inset-0 z-[95] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              finishPrompt({ ...promptValues });
            }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="prompt-modal-title"
            className="bg-[#150c0c] border border-[#d9ac3c] rounded-2xl w-full max-w-sm p-5 space-y-4 shadow-2xl animate-fade-in"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#3b1b18]">
              <div>
                <h3 id="prompt-modal-title" className="font-cinzel text-sm font-bold text-[#d9ac3c]">
                  {currentPrompt.title}
                </h3>
                {currentPrompt.subtitle && (
                  <p className="text-[11px] text-[#ab9a86] mt-0.5">{currentPrompt.subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => finishPrompt(null)}
                aria-label="Fechar"
                className="text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              {currentPrompt.fields.map((field, idx) => (
                <div key={field.key}>
                  <label className="block text-xs text-[#ab9a86] mb-1 font-medium">
                    {field.label}
                  </label>
                  <input
                    type={field.type || 'text'}
                    step={field.step}
                    min={field.min}
                    value={promptValues[field.key] ?? ''}
                    autoFocus={idx === 0}
                    onChange={(e) =>
                      setPromptValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="w-full bg-[#211312] border border-[#3b1b18] focus:border-[#d9ac3c] rounded-xl px-3 py-2 text-sm text-[#f2e8d2] focus:outline-none tabular-nums"
                    required
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#3b1b18]">
              <button
                type="button"
                onClick={() => finishPrompt(null)}
                className="px-4 py-2 rounded-xl bg-[#211312] border border-[#3b1b18] text-[#ab9a86] hover:text-[#f2e8d2] text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] text-xs font-bold hover:brightness-110 cursor-pointer"
              >
                {currentPrompt.confirmLabel}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
