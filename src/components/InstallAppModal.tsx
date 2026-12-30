import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import type { ShopProfileData } from '../data/catalog';
import { getAppDownloadUrl, usePWAInstall } from '../hooks/usePWAInstall';
import {
  getBrowserNotificationState,
  isGeneralPushLocallySubscribed,
  subscribeGeneralAnnouncementsPush,
} from '../utils/browserNotifications';

interface InstallAppModalProps {
  open: boolean;
  onClose: () => void;
  shopProfile: ShopProfileData;
  highlightNotifications?: boolean;
  onOpenFullDownloadPage?: () => void;
  onPushSubscribed?: () => void;
}

export function InstallAppModal({
  open,
  onClose,
  shopProfile,
  highlightNotifications = false,
  onOpenFullDownloadPage,
  onPushSubscribed,
}: InstallAppModalProps) {
  const { isInstallable, isInstalled, isIOS, platform, inAppBrowser, install } = usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const [installFeedback, setInstallFeedback] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [guideTab, setGuideTab] = useState<'android' | 'ios'>(() => (isIOS ? 'ios' : 'android'));
  const [pushSubscribed, setPushSubscribed] = useState(() => isGeneralPushLocallySubscribed());
  const [pushBusy, setPushBusy] = useState(false);
  const [pushFeedback, setPushFeedback] = useState('');

  useEffect(() => {
    if (!open) return;
    setGuideTab(isIOS ? 'ios' : 'android');
    setPushSubscribed(isGeneralPushLocallySubscribed());
    setInstallFeedback('');
    setPushFeedback('');
  }, [open, isIOS]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const downloadUrl = getAppDownloadUrl();
  const notifState = getBrowserNotificationState();

  const handleNativeInstall = async () => {
    setInstalling(true);
    setInstallFeedback('');
    try {
      const accepted = await install();
      if (accepted) {
        setInstallFeedback(
          'Aplicativo instalado! Abra pelo ícone na tela inicial para receber notificações com máxima confiabilidade.'
        );
      } else {
        setInstallFeedback(
          'Você pode instalar a qualquer momento pelo menu do navegador abaixo.'
        );
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleCopyDownloadLink = async () => {
    try {
      await navigator.clipboard.writeText(downloadUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setInstallFeedback(`Copie o link: ${downloadUrl}`);
    }
  };

  const handleEnablePushInsideModal = async () => {
    setPushBusy(true);
    setPushFeedback('');
    try {
      const res = await subscribeGeneralAnnouncementsPush();
      setPushFeedback(res.feedback);
      if (res.ok) {
        setPushSubscribed(true);
        onPushSubscribed?.();
      }
    } finally {
      setPushBusy(false);
    }
  };

  const inAppLabel =
    inAppBrowser === 'instagram'
      ? 'Instagram'
      : inAppBrowser === 'facebook'
      ? 'Facebook'
      : inAppBrowser === 'whatsapp'
      ? 'WhatsApp'
      : null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-app-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl border border-[#E5E7EB]"
          >
            {/* Mobile sheet grab handle */}
            <div className="sm:hidden pt-3 pb-1 flex justify-center">
              <span className="w-10 h-1.5 rounded-full bg-[#D4D4D8]" aria-hidden="true" />
            </div>

            {/* Header */}
            <div className="px-5 pt-4 pb-3.5 border-b border-[#F0F1F3] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-[#111215] p-1 shrink-0 overflow-hidden shadow-xs">
                  <img
                    src={shopProfile.logoImage}
                    alt={`Ícone ${shopProfile.brandName}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain rounded-lg bg-white"
                  />
                </div>
                <div className="min-w-0">
                  <h2
                    id="install-app-modal-title"
                    className="font-display text-base font-bold text-[#111215] truncate"
                  >
                    {isInstalled ? 'Aplicativo instalado' : `Baixar App · ${shopProfile.brandName}`}
                  </h2>
                  <p className="text-xs text-[#71717A] truncate">
                    Android e iPhone · Gratuito e sem loja
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar janela de instalação"
                className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl text-[#71717A] hover:text-[#111215] hover:bg-[#F4F5F7] inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {highlightNotifications && !isInstalled && (
                <div className="rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] p-3.5 flex items-start gap-2.5">
                  <BellRing className="w-4 h-4 text-[#111215] shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-xs text-[#3F3F46] leading-relaxed">
                    {isIOS
                      ? 'No iPhone, instalar o aplicativo na Tela de Início é obrigatório para liberar as notificações de lembretes e avisos com o celular bloqueado.'
                      : 'Instalando o aplicativo na tela inicial, seus agendamentos abrem em tela cheia e as notificações funcionam ainda melhor.'}
                  </p>
                </div>
              )}

              {isInstalled ? (
                <div className="space-y-4">
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-emerald-950">
                        Você já está usando o aplicativo!
                      </p>
                      <p className="text-xs text-emerald-900/85 leading-relaxed">
                        Agora você pode agendar em segundos direto da tela inicial do seu celular.
                      </p>
                    </div>
                  </div>

                  {notifState.supported && !pushSubscribed && (
                    <button
                      type="button"
                      disabled={pushBusy}
                      onClick={() => void handleEnablePushInsideModal()}
                      className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#111215] hover:bg-[#27272A] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {pushBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <BellRing className="w-4 h-4" />
                      )}
                      Ativar notificações no aplicativo
                    </button>
                  )}

                  {pushFeedback && (
                    <p className="text-xs font-medium text-[#111215] leading-relaxed">
                      {pushFeedback}
                    </p>
                  )}
                </div>
              ) : (
                <>
                  {/* In-app browser notice (Instagram / Facebook / WhatsApp) */}
                  {inAppLabel && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-2">
                      <p className="text-xs font-bold text-amber-950">
                        Você abriu pelo navegador interno do {inAppLabel}
                      </p>
                      <p className="text-xs text-amber-900/90 leading-relaxed">
                        {isIOS
                          ? 'Para instalar no iPhone, toque no menu (••• ou ícone de bússola) e escolha "Abrir no Safari".'
                          : 'Para instalar no Android, toque nos 3 pontinhos (⋮) no topo e escolha "Abrir no Chrome".'}
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleCopyDownloadLink()}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-950 inline-flex items-center gap-1.5 hover:bg-amber-100/60 transition-colors cursor-pointer"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                            Link copiado! Cole no {isIOS ? 'Safari' : 'Chrome'}
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copiar link para abrir no {isIOS ? 'Safari' : 'Chrome'}
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* iOS non-Safari browser hint */}
                  {inAppBrowser === 'ios-non-safari' && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-2">
                      <p className="text-xs font-bold text-amber-950">
                        Dica para iPhone: prefira o Safari
                      </p>
                      <p className="text-xs text-amber-900/90 leading-relaxed">
                        No iOS, instalar pelo <strong>Safari</strong> garante que o ícone abra em tela cheia e receba notificações Push normalmente.
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleCopyDownloadLink()}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-950 inline-flex items-center gap-1.5 hover:bg-amber-100/60 transition-colors cursor-pointer"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                            Link copiado!
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copiar link para abrir no Safari
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Primary 1-tap install button when Chromium prompt is ready */}
                  {isInstallable && (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={installing}
                        onClick={() => void handleNativeInstall()}
                        className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#111215] hover:bg-[#27272A] active:scale-[0.98] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
                      >
                        {installing ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                        Baixar e Instalar Aplicativo
                      </button>
                      <p className="text-center text-xs text-[#71717A]">
                        Instalação instantânea · Ocupa menos de 2 MB
                      </p>
                    </div>
                  )}

                  {installFeedback && (
                    <p className="rounded-xl bg-[#F4F5F7] px-3.5 py-2.5 text-xs font-medium text-[#111215] leading-relaxed">
                      {installFeedback}
                    </p>
                  )}

                  {/* Android / iOS visual guide tabs */}
                  <div className="space-y-3">
                    <div
                      role="tablist"
                      aria-label="Sistema do celular"
                      className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={guideTab === 'android'}
                        onClick={() => setGuideTab('android')}
                        className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          guideTab === 'android'
                            ? 'bg-white text-[#111215] shadow-2xs'
                            : 'text-[#52525B] hover:text-[#111215]'
                        }`}
                      >
                        Android {platform === 'android' ? '(seu aparelho)' : ''}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={guideTab === 'ios'}
                        onClick={() => setGuideTab('ios')}
                        className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          guideTab === 'ios'
                            ? 'bg-white text-[#111215] shadow-2xs'
                            : 'text-[#52525B] hover:text-[#111215]'
                        }`}
                      >
                        iPhone / iPad {isIOS ? '(seu aparelho)' : ''}
                      </button>
                    </div>

                    {guideTab === 'ios' ? (
                      <ol className="space-y-2.5 text-xs sm:text-sm text-[#27272A]">
                        <li className="flex items-start gap-3 p-3 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB]">
                          <span className="w-7 h-7 rounded-lg bg-[#111215] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            1
                          </span>
                          <div className="min-w-0 leading-relaxed">
                            <p className="font-semibold text-[#111215] inline-flex items-center gap-1.5">
                              Toque em Compartilhar
                              <Share className="w-3.5 h-3.5 text-[#111215]" aria-hidden="true" />
                            </p>
                            <p className="text-xs text-[#52525B] mt-0.5">
                              Fica na barra inferior do Safari (quadrado com seta para cima).
                            </p>
                          </div>
                        </li>
                        <li className="flex items-start gap-3 p-3 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB]">
                          <span className="w-7 h-7 rounded-lg bg-[#111215] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            2
                          </span>
                          <div className="min-w-0 leading-relaxed">
                            <p className="font-semibold text-[#111215] inline-flex items-center gap-1.5">
                              Adicionar à Tela de Início
                              <PlusSquare className="w-3.5 h-3.5 text-[#111215]" aria-hidden="true" />
                            </p>
                            <p className="text-xs text-[#52525B] mt-0.5">
                              Role as opções para baixo, toque em <strong>Adicionar à Tela de Início</strong> e confirme em <strong>Adicionar</strong>.
                            </p>
                          </div>
                        </li>
                        <li className="flex items-start gap-3 p-3 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB]">
                          <span className="w-7 h-7 rounded-lg bg-[#16A34A] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            3
                          </span>
                          <div className="min-w-0 leading-relaxed">
                            <p className="font-semibold text-[#111215] inline-flex items-center gap-1.5">
                              Abra pelo ícone e ative os avisos
                              <BellRing className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                            </p>
                            <p className="text-xs text-[#52525B] mt-0.5">
                              Toque no ícone <strong>Maicon Barb.</strong> na tela inicial e clique em <strong>Ativar notificações</strong>.
                            </p>
                          </div>
                        </li>
                      </ol>
                    ) : (
                      <ol className="space-y-2.5 text-xs sm:text-sm text-[#27272A]">
                        <li className="flex items-start gap-3 p-3 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB]">
                          <span className="w-7 h-7 rounded-lg bg-[#111215] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            1
                          </span>
                          <div className="min-w-0 leading-relaxed">
                            <p className="font-semibold text-[#111215] inline-flex items-center gap-1.5">
                              {isInstallable
                                ? 'Toque em "Baixar e Instalar" acima'
                                : 'Abra o menu do Chrome'}
                              {!isInstallable && (
                                <MoreVertical
                                  className="w-3.5 h-3.5 text-[#111215]"
                                  aria-hidden="true"
                                />
                              )}
                            </p>
                            <p className="text-xs text-[#52525B] mt-0.5">
                              {isInstallable
                                ? 'Ou toque nos 3 pontinhos (⋮) no canto superior direito do Chrome.'
                                : 'Toque nos 3 pontinhos (⋮) no canto superior direito do Google Chrome.'}
                            </p>
                          </div>
                        </li>
                        <li className="flex items-start gap-3 p-3 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB]">
                          <span className="w-7 h-7 rounded-lg bg-[#111215] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            2
                          </span>
                          <div className="min-w-0 leading-relaxed">
                            <p className="font-semibold text-[#111215] inline-flex items-center gap-1.5">
                              Escolha "Instalar aplicativo"
                              <Smartphone className="w-3.5 h-3.5 text-[#111215]" aria-hidden="true" />
                            </p>
                            <p className="text-xs text-[#52525B] mt-0.5">
                              Confirme em <strong>Instalar</strong>. Em poucos segundos o app aparece junto aos seus outros aplicativos.
                            </p>
                          </div>
                        </li>
                        <li className="flex items-start gap-3 p-3 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB]">
                          <span className="w-7 h-7 rounded-lg bg-[#16A34A] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            3
                          </span>
                          <div className="min-w-0 leading-relaxed">
                            <p className="font-semibold text-[#111215] inline-flex items-center gap-1.5">
                              Ative as notificações
                              <BellRing className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                            </p>
                            <p className="text-xs text-[#52525B] mt-0.5">
                              Permita avisos para receber promoções, horários especiais e lembretes antes do seu corte.
                            </p>
                          </div>
                        </li>
                      </ol>
                    )}
                  </div>
                </>
              )}

              {/* Footer actions */}
              <div className="pt-2 border-t border-[#F0F1F3] flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyDownloadLink()}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#E5E7EB] text-xs font-semibold text-[#111215] hover:bg-[#F4F5F7] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                      Link copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copiar link do app
                    </>
                  )}
                </button>

                {onOpenFullDownloadPage && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenFullDownloadPage();
                    }}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold text-[#52525B] hover:text-[#111215] hover:bg-[#F4F5F7] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    Página de download
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
