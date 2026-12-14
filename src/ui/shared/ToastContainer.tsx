import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useToast } from '../context/ToastContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-24 right-5 z-50 flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)] pointer-events-none">
      {toasts.map((toast) => {
        const iconMap = {
          info: <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />,
          success: <CheckCircle2 className="w-4 h-4 text-[#10e8a0] shrink-0 mt-0.5" />,
          warning: <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />,
          error: <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
        };

        const borderMap = {
          info: 'border-sky-500/30',
          success: 'border-[#10e8a0]/35',
          warning: 'border-amber-500/35',
          error: 'border-rose-500/40'
        };

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-2.5 p-3 rounded-xl bg-[#171722]/95 backdrop-blur-xl border ${borderMap[toast.type]} shadow-2xl`}
          >
            {iconMap[toast.type]}
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-zinc-100 leading-snug">{toast.title}</div>
              {toast.message && (
                <div className="text-[11px] text-zinc-400 mt-0.5 leading-snug break-words">
                  {toast.message}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="text-zinc-500 hover:text-zinc-200 p-0.5 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
