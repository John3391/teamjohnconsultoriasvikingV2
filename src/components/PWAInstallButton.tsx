import React, { useState } from 'react';
import { Download, Smartphone, Share, PlusSquare, X, CheckCircle2, Compass } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'banner' | 'compact' | 'menu-item';
  onActionComplete?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'banner',
  onActionComplete,
}) => {
  const {
    canInstall,
    isInstalled,
    isIOS,
    isIOSNonSafari,
    isInAppBrowser,
    promptInstall,
  } = usePWAInstall();
  const [showInstructions, setShowInstructions] = useState(false);

  if (isInstalled) return null;

  const isMobileBrowser =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || isIOS);

  // Only show in compact desktop header if native prompt is actually available;
  // On mobile or banner/menu-item, show native install or clear Safari/Chrome Home Screen guide
  if (variant === 'compact' && !canInstall && !isMobileBrowser) {
    return null;
  }

  const handleClick = async () => {
    if (canInstall) {
      await promptInstall();
      onActionComplete?.();
    } else {
      setShowInstructions(true);
    }
  };

  const triggerLabel = canInstall
    ? 'Instalar App'
    : isIOS
    ? 'Adicionar à Tela Inicial'
    : 'Abrir como App';

  return (
    <>
      {variant === 'banner' ? (
        <div className="mt-4 p-3.5 rounded-xl bg-[#180f0e] border border-[#d9ac3c]/45 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#d9ac3c]/15 border border-[#d9ac3c]/40 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5 text-[#d9ac3c]" />
            </span>
            <div className="min-w-0">
              <strong className="text-xs font-bold text-[#f2e8d2] block truncate">
                {canInstall ? 'Instalar no Celular (App)' : 'Usar em Tela Cheia no Celular'}
              </strong>
              <span className="text-[11px] text-[#ab9a86] block truncate">
                {isIOS
                  ? 'Compatível com Safari no iPhone/iPad e tela cheia'
                  : 'Funciona direto no navegador ou na tela inicial do Android'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClick}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs hover:brightness-110 flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap shadow"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{canInstall ? 'Instalar' : 'Como abrir'}</span>
          </button>
        </div>
      ) : variant === 'menu-item' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[44px] rounded-xl bg-[#211312] border border-[#d9ac3c]/50 text-[#d9ac3c] hover:bg-[#d9ac3c]/15 text-xs font-bold transition-colors cursor-pointer text-left"
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span className="flex-1 truncate">{triggerLabel}</span>
          <Download className="w-3.5 h-3.5 shrink-0 opacity-80" />
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="hidden lg:flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg bg-[#211312] border border-[#d9ac3c]/60 text-[#d9ac3c] hover:bg-[#d9ac3c]/15 transition-colors text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          title="Instalar Team John como aplicativo na tela inicial"
        >
          <Download className="w-4 h-4" />
          <span>{triggerLabel}</span>
        </button>
      )}

      {/* Clean Cross-Browser Home Screen Installation Guide Modal */}
      {showInstructions && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowInstructions(false)}
        >
          <div
            className="w-full sm:max-w-md bg-[#150c0c] border-t sm:border border-[#d9ac3c] rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl pb-[max(1.25rem,env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#3b1b18] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#d9ac3c]/15 border border-[#d9ac3c]/50 flex items-center justify-center">
                  <Smartphone className="w-5 h-5 text-[#d9ac3c]" />
                </div>
                <div>
                  <h3 className="font-cinzel text-sm font-bold text-[#d9ac3c]">
                    Abrir como App no Celular
                  </h3>
                  <p className="text-[11px] text-[#ab9a86]">
                    {isIOS
                      ? isIOSNonSafari
                        ? 'iPhone / iPad · Navegador Alternativo'
                        : 'iPhone / iPad (Safari)'
                      : 'Android · Chrome / Edge'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstructions(false)}
                className="w-10 h-10 rounded-xl flex items-center justify-center text-[#ab9a86] hover:text-[#f2e8d2] cursor-pointer"
                aria-label="Fechar guia de instalação"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-3 text-xs text-[#f2e8d2]">
                {(isIOSNonSafari || isInAppBrowser) && (
                  <li className="flex items-start gap-3 p-3 rounded-xl bg-[#2a150f] border border-[#d9ac3c]/50">
                    <span className="w-6 h-6 rounded-full bg-[#d9ac3c] text-black font-bold flex items-center justify-center shrink-0">
                      <Compass className="w-3.5 h-3.5" />
                    </span>
                    <div className="space-y-1">
                      <strong className="block text-[#d9ac3c]">Dica para iPhone</strong>
                      <span className="text-[#f2e8d2]/90 block leading-relaxed">
                        Você já pode usar tudo normalmente neste navegador, mas para criar o ícone na Tela de Início no iOS, abra este link no <strong className="text-[#d9ac3c]">Safari</strong> (ou toque em Compartilhar ↑).
                      </span>
                    </div>
                  </li>
                )}

                <li className="flex items-start gap-3 p-3 rounded-xl bg-[#211312] border border-[#3b1b18]">
                  <span className="w-6 h-6 rounded-full bg-[#d9ac3c] text-black font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <div className="space-y-1">
                    <strong className="block text-[#f2e8d2]">Toque em Compartilhar</strong>
                    <span className="text-[#ab9a86] flex items-center gap-1 flex-wrap">
                      No Safari, toque no ícone <Share className="w-3.5 h-3.5 text-[#d9ac3c] inline" /> na barra inferior (ou superior no iPad).
                    </span>
                  </div>
                </li>
                <li className="flex items-start gap-3 p-3 rounded-xl bg-[#211312] border border-[#3b1b18]">
                  <span className="w-6 h-6 rounded-full bg-[#d9ac3c] text-black font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <div className="space-y-1">
                    <strong className="block text-[#f2e8d2]">Adicionar à Tela de Início</strong>
                    <span className="text-[#ab9a86] flex items-center gap-1 flex-wrap">
                      Role e selecione <PlusSquare className="w-3.5 h-3.5 text-[#d9ac3c] inline" /> <strong className="text-[#f2e8d2]">"Adicionar à Tela de Início"</strong>.
                    </span>
                  </div>
                </li>
                <li className="flex items-start gap-3 p-3 rounded-xl bg-[#211312] border border-[#3b1b18]">
                  <span className="w-6 h-6 rounded-full bg-[#d9ac3c] text-black font-bold flex items-center justify-center shrink-0">
                    3
                  </span>
                  <div className="space-y-1">
                    <strong className="block text-[#f2e8d2]">Abra pelo Ícone na Tela Inicial</strong>
                    <span className="text-[#ab9a86]">
                      Toque em "Adicionar" e o Team John abrirá em tela cheia como aplicativo nativo.
                    </span>
                  </div>
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 text-xs text-[#f2e8d2]">
                {isInAppBrowser && (
                  <li className="flex items-start gap-3 p-3 rounded-xl bg-[#2a150f] border border-[#d9ac3c]/50">
                    <span className="w-6 h-6 rounded-full bg-[#d9ac3c] text-black font-bold flex items-center justify-center shrink-0">
                      !
                    </span>
                    <div className="space-y-1">
                      <strong className="block text-[#d9ac3c]">Abra no Chrome ou Edge</strong>
                      <span className="text-[#f2e8d2]/90 block leading-relaxed">
                        Se abriu pelo WhatsApp/Instagram, toque nos 3 pontinhos (⋮) e escolha <strong className="text-[#d9ac3c]">"Abrir no Chrome"</strong> para baixar PDFs e instalar sem bloqueios.
                      </span>
                    </div>
                  </li>
                )}
                <li className="flex items-start gap-3 p-3 rounded-xl bg-[#211312] border border-[#3b1b18]">
                  <span className="w-6 h-6 rounded-full bg-[#d9ac3c] text-black font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <div>
                    <strong className="block text-[#f2e8d2]">Abra o menu do navegador (⋮)</strong>
                    <span className="text-[#ab9a86]">
                      No Chrome ou Edge, toque nos três pontinhos no canto superior direito.
                    </span>
                  </div>
                </li>
                <li className="flex items-start gap-3 p-3 rounded-xl bg-[#211312] border border-[#3b1b18]">
                  <span className="w-6 h-6 rounded-full bg-[#d9ac3c] text-black font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <div>
                    <strong className="block text-[#f2e8d2]">Instalar aplicativo / Adicionar à tela inicial</strong>
                    <span className="text-[#ab9a86]">
                      Selecione "Instalar aplicativo" para ter o ícone na sua gaveta de apps e abrir em tela cheia.
                    </span>
                  </div>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => {
                setShowInstructions(false);
                onActionComplete?.();
              }}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-gradient-to-r from-[#e8c056] to-[#b88a22] text-[#17130a] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Entendi</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
