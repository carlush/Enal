import React from 'react';
import { Copy, ExternalLink, Heart, ShieldCheck, Sparkles, X } from 'lucide-react';
import { DONATION_CONFIG } from '@config/donations';
import { getPlatformBridge } from '@core';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';

interface DonationsModalProps {
  open: boolean;
  onClose: () => void;
}

export const DonationsModal: React.FC<DonationsModalProps> = ({ open, onClose }) => {
  const { pushToast } = useToast();
  const { appVersion } = useSettings();

  if (!open) return null;

  const activeLinks = DONATION_CONFIG.links.filter((link) => link.enabled);

  const handleOpenExternal = async (url: string, name: string) => {
    try {
      await getPlatformBridge().openExternal(url);
    } catch (err) {
      pushToast({
        type: 'error',
        title: `Не удалось открыть ${name}`,
        message: err instanceof Error ? err.message : 'Проверьте URL в src/config/donations.ts'
      });
    }
  };

  const handleCopy = async (url: string, name: string) => {
    try {
      await navigator.clipboard.writeText(url);
      pushToast({
        type: 'success',
        title: `Ссылка ${name} скопирована`,
        message: url
      });
    } catch {
      pushToast({ type: 'info', title: url });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Поддержать Enal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg rounded-2xl bg-[#13131d] border border-white/10 shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#10e8a0]/15 via-[#06b6d4]/5 to-transparent pointer-events-none" />

        <div className="relative p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#10e8a0]/25 to-[#06b6d4]/20 border border-[#10e8a0]/35 flex items-center justify-center">
                <Heart className="w-5 h-5 text-[#10e8a0] fill-[#10e8a0]/30" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-white">Поддержать Enal</h2>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#10e8a0]/15 text-[#10e8a0] border border-[#10e8a0]/25">
                    <Sparkles className="w-2.5 h-2.5" />
                    v{appVersion}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">{DONATION_CONFIG.tagline}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Закрыть окно"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="mt-4 text-sm text-zinc-300 leading-relaxed">
            {DONATION_CONFIG.description}
          </p>

          <div className="mt-5 grid gap-2.5">
            {activeLinks.map((item) => (
              <div
                key={item.id}
                className="group flex items-center justify-between gap-3 p-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] hover:border-white/15 transition-all"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-2.5 h-9 rounded-full shrink-0"
                    style={{ backgroundColor: item.accentHex }}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-white">{item.name}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-300">
                        {item.badge}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 truncate mt-0.5">{item.subtitle}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopy(item.url, item.name)}
                    title="Копировать ссылку"
                    className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleOpenExternal(item.url, item.name)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#10e8a0] hover:bg-[#2bf0ae] text-zinc-950 transition-colors cursor-pointer"
                  >
                    Перейти
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 pt-4 border-t border-white/[0.08] flex items-center justify-between text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#10e8a0]" />
              {DONATION_CONFIG.transparencyNote}
            </span>
            <code className="text-[10px] text-zinc-500">src/config/donations.ts</code>
          </div>
        </div>
      </div>
    </div>
  );
};
