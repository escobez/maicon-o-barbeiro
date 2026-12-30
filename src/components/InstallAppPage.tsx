import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  BellRing,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Loader2,
  MapPin,
  MoreVertical,
  PlusSquare,
  Share,
  Share2,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react';
import type { ShopProfileData } from '../data/catalog';
import { getAppDownloadUrl, usePWAInstall } from '../hooks/usePWAInstall';
import {
  getBrowserNotificationState,
  isGeneralPushLocallySubscribed,
  subscribeGeneralAnnouncementsPush,
} from '../utils/browserNotifications';
import { getLiveOpenStatus, type ShopConfigData } from '../utils/scheduling';

interface InstallAppPageProps {
  shopProfile: ShopProfileData;
  shopConfig: ShopConfigData;
  onGoToCatalog: () => void;
  onStartBooking: () => void;
}

export function InstallAppPage({
  shopProfile,
  shopConfig,
  onGoToCatalog,
  onStartBooking,
}: InstallAppPageProps) {
  const { isInstallable, isInstalled, isIOS, platform, inAppBrowser, install } = usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const [installFeedback, setInstallFeedback] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [guideTab, setGuideTab] = useState<'android' | 'ios'>(() => (isIOS ? 'ios' : 'android'));
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [pushSubscribed, setPushSubscribed] = useState<boolean>(() =>
    isGeneralPushLocallySubscribed()
  );
  const [pushBusy, setPushBusy] = useState(false);
  const [pushFeedback, setPushFeedback] = useState('');
  const [notifState, setNotifState] = useState(() => getBrowserNotificationState());

  const downloadUrl = useMemo(() => getAppDownloadUrl(), []);
  const liveStatus = useMemo(() => getLiveOpenStatus(shopConfig), [shopConfig]);

  useEffect(() => {
    setGuideTab(isIOS ? 'ios' : 'android');
  }, [isIOS]);

  useEffect(() => {
    const syncState = () => {
      setNotifState(getBrowserNotificationState());
      setPushSubscribed(isGeneralPushLocallySubscribed());
    };
    syncState();
    window.addEventListener('focus', syncState);
    document.addEventListener('visibilitychange', syncState);
    return () => {
      window.removeEventListener('focus', syncState);
      document.removeEventListener('visibilitychange', syncState);
    };
  }, [isInstalled]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(downloadUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#111215', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [downloadUrl]);

  const handleInstall = async () => {
    setInstalling(true);
    setInstallFeedback('');
    try {
      const accepted = await install();
      if (accepted) {
        setInstallFeedback(
          'Aplicativo instalado! Abra pelo ícone na tela inicial para agendar em segundos e ativar suas notificações.'
        );
      } else {
        setInstallFeedback(
          'Sem problemas — você também pode instalar seguindo o passo a passo abaixo.'
        );
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleEnablePush = async () => {
    setPushBusy(true);
    setPushFeedback('');
    try {
      const res = await subscribeGeneralAnnouncementsPush();
      setNotifState(res.state);
      setPushFeedback(res.feedback);
      if (res.ok) {
        setPushSubscribed(true);
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(downloadUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setInstallFeedback(`Copie este link: ${downloadUrl}`);
    }
  };

  const handleShareApp = async () => {
    const shareText = `Baixe o aplicativo da ${shopProfile.brandName} para agendar seu corte rapidinho e receber avisos e lembretes no celular:`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Aplicativo ${shopProfile.brandName}`,
          text: shareText,
          url: downloadUrl,
        });
        return;
      } catch {
        // Fall through to copy if user dismissed share sheet
      }
    }
    await handleCopyLink();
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
    <div className="min-h-screen bg-[#F4F5F7] pb-14">
      {/* Dark Atmospheric Header */}
      <header className="relative bg-[#111215] text-white overflow-hidden">
        <div className="absolute inset-0">
          <img
            src={shopProfile.headerBgImage}
            alt={`${shopProfile.barberName} na barbearia`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-30 scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#111215]/75 via-[#111215]/80 to-[#111215]" />
        </div>

        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-10 sm:pb-12">
          <div className="flex items-center justify-between gap-3 mb-6">
            <button
              type="button"
              onClick={onGoToCatalog}
              className="min-h-[40px] px-3 py-1.5 -ml-2 rounded-xl text-xs sm:text-sm font-medium text-white/85 hover:text-white hover:bg-white/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Voltar para o site
            </button>

            <button
              type="button"
              onClick={() => void handleShareApp()}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs sm:text-sm font-medium text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
              Compartilhar link
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 text-center sm:text-left">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-white p-1.5 shadow-xl ring-2 ring-white/20 overflow-hidden shrink-0">
              <img
                src={shopProfile.logoImage}
                alt={`Ícone do aplicativo ${shopProfile.brandName}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-xl"
              />
            </div>

            <div className="min-w-0 max-w-xl">
              <p className="text-xs font-medium text-white/70">
                Aplicativo Oficial · Android e iPhone
              </p>
              <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                {shopProfile.brandName}
              </h1>
              <p className="mt-1.5 text-sm sm:text-base text-white/80 leading-relaxed">
                Instale direto na tela inicial do seu celular para agendar cortes em segundos e receber lembretes e avisos mesmo com o aparelho bloqueado.
              </p>

              <div className="mt-3 flex flex-col sm:flex-row sm:flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1 text-xs text-white/75">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {liveStatus.label}
                </span>
                <span className="hidden sm:inline" aria-hidden="true">
                  ·
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {shopProfile.addressShort}
                </span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 -mt-5 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Primary Download / Post-Install Action + Guide */}
          <div className="lg:col-span-7 space-y-5">
            {/* Primary Action Card */}
            <section className="bg-white rounded-2xl border border-[#E5E7EB] shadow-sm p-5 sm:p-6 space-y-4">
              {isInstalled ? (
                <>
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-xl bg-emerald-50 text-[#16A34A] flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#111215]">
                        Aplicativo instalado com sucesso
                      </h2>
                      <p className="mt-0.5 text-sm text-[#52525B] leading-relaxed">
                        Você já está acessando pelo aplicativo na sua tela inicial.
                      </p>
                    </div>
                  </div>

                  {/* Step 2 inside installed app: Notification Activation */}
                  {notifState.supported && !pushSubscribed ? (
                    <div className="rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] p-4 space-y-3">
                      <div className="flex items-start gap-3">
                        <BellRing className="w-5 h-5 text-[#111215] shrink-0 mt-0.5" />
                        <div>
                          <p className="text-sm font-bold text-[#111215]">
                            Último passo: ative as notificações
                          </p>
                          <p className="text-xs text-[#52525B] mt-0.5 leading-relaxed">
                            Receba lembretes antes do seu horário, avisos de feriados e promoções direto na tela bloqueada.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={pushBusy}
                        onClick={() => void handleEnablePush()}
                        className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#111215] hover:bg-[#27272A] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {pushBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <BellRing className="w-4 h-4" />
                        )}
                        Ativar notificações no aplicativo
                      </button>
                      {pushFeedback && (
                        <p className="text-xs font-medium text-[#111215] leading-relaxed">
                          {pushFeedback}
                        </p>
                      )}
                    </div>
                  ) : pushSubscribed ? (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-emerald-950">
                      <BellRing className="w-4 h-4 text-[#16A34A] shrink-0" />
                      Notificações ativas neste aparelho!
                    </div>
                  ) : null}

                  <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={onStartBooking}
                      className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-[#111215] hover:bg-[#27272A] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Calendar className="w-4 h-4" aria-hidden="true" />
                      Agendar Horário
                    </button>
                    <button
                      type="button"
                      onClick={onGoToCatalog}
                      className="flex-1 min-h-[48px] px-4 py-3 rounded-xl border border-[#E5E7EB] hover:bg-[#F4F5F7] text-[#111215] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      Ver serviços e preços
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {/* In-app browser warning */}
                  {inAppLabel && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-2.5">
                      <p className="text-xs sm:text-sm font-bold text-amber-950">
                        Você abriu este link dentro do {inAppLabel}
                      </p>
                      <p className="text-xs text-amber-900/90 leading-relaxed">
                        {isIOS
                          ? 'Para liberar a instalação no iPhone, toque em ••• (ou no ícone de bússola) e escolha "Abrir no Safari".'
                          : 'Para instalar com 1 toque no Android, toque nos 3 pontinhos (⋮) no topo e escolha "Abrir no Chrome".'}
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleCopyLink()}
                        className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-xs font-semibold text-amber-950 inline-flex items-center gap-1.5 hover:bg-amber-100/60 transition-colors cursor-pointer"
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

                  {inAppBrowser === 'ios-non-safari' && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-2">
                      <p className="text-xs sm:text-sm font-bold text-amber-950">
                        No iPhone, abra no Safari para instalar
                      </p>
                      <p className="text-xs text-amber-900/90 leading-relaxed">
                        O iOS só ativa notificações em segundo plano quando o aplicativo é adicionado à Tela de Início pelo <strong>Safari</strong>.
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleCopyLink()}
                        className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-xs font-semibold text-amber-950 inline-flex items-center gap-1.5 hover:bg-amber-100/60 transition-colors cursor-pointer"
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

                  <div className="space-y-1">
                    <h2 className="font-display text-lg sm:text-xl font-bold text-[#111215] [text-wrap:balance]">
                      {isInstallable
                        ? 'Pronto para instalar no seu aparelho'
                        : isIOS
                        ? 'Como baixar no iPhone em 3 toques'
                        : 'Como baixar e instalar no celular'}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#52525B] leading-relaxed">
                      Gratuito · Sem precisar de Google Play ou App Store · Atualiza sozinho
                    </p>
                  </div>

                  {/* Primary 1-tap native install CTA */}
                  {isInstallable && (
                    <button
                      type="button"
                      disabled={installing}
                      onClick={() => void handleInstall()}
                      className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#111215] hover:bg-[#27272A] active:scale-[0.98] text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-60"
                    >
                      {installing ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <Download className="w-5 h-5" />
                      )}
                      Baixar e Instalar Aplicativo
                    </button>
                  )}

                  {installFeedback && (
                    <p className="rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] px-4 py-3 text-xs sm:text-sm font-medium text-[#111215] leading-relaxed">
                      {installFeedback}
                    </p>
                  )}

                  {/* Platform Switcher */}
                  <div className="space-y-3 pt-1">
                    <div
                      role="tablist"
                      aria-label="Instruções por sistema"
                      className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={guideTab === 'android'}
                        onClick={() => setGuideTab('android')}
                        className={`min-h-[42px] px-2.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                          guideTab === 'android'
                            ? 'bg-white text-[#111215] shadow-2xs'
                            : 'text-[#52525B] hover:text-[#111215]'
                        }`}
                      >
                        Android
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={guideTab === 'ios'}
                        onClick={() => setGuideTab('ios')}
                        className={`min-h-[42px] px-2.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                          guideTab === 'ios'
                            ? 'bg-white text-[#111215] shadow-2xs'
                            : 'text-[#52525B] hover:text-[#111215]'
                        }`}
                      >
                        iPhone / iPad
                      </button>
                    </div>

                    {guideTab === 'ios' ? (
                      <ol className="space-y-2.5">
                        <li className="flex items-start gap-3 p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB]">
                          <span className="w-7 h-7 rounded-lg bg-[#111215] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            1
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-[#111215] inline-flex items-center gap-1.5">
                              Toque em Compartilhar no Safari
                              <Share className="w-4 h-4 text-[#111215]" aria-hidden="true" />
                            </p>
                            <p className="text-xs text-[#52525B] mt-0.5 leading-relaxed">
                              É o ícone de quadrado com uma seta para cima na parte de baixo da tela.
                            </p>
                          </div>
                        </li>
                        <li className="flex items-start gap-3 p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB]">
                          <span className="w-7 h-7 rounded-lg bg-[#111215] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            2
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-[#111215] inline-flex items-center gap-1.5">
                              Toque em "Adicionar à Tela de Início"
                              <PlusSquare className="w-4 h-4 text-[#111215]" aria-hidden="true" />
                            </p>
                            <p className="text-xs text-[#52525B] mt-0.5 leading-relaxed">
                              Role a lista para baixo, selecione a opção e toque em <strong>Adicionar</strong> no canto superior direito.
                            </p>
                          </div>
                        </li>
                        <li className="flex items-start gap-3 p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB]">
                          <span className="w-7 h-7 rounded-lg bg-[#16A34A] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            3
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-[#111215] inline-flex items-center gap-1.5">
                              Abra pelo ícone e ative notificações
                              <BellRing className="w-4 h-4 text-[#16A34A]" aria-hidden="true" />
                            </p>
                            <p className="text-xs text-[#52525B] mt-0.5 leading-relaxed">
                              O ícone <strong>Maicon Barb.</strong> aparecerá na tela inicial. Abra por ele e toque em <strong>Ativar notificações</strong> para receber avisos no iPhone.
                            </p>
                          </div>
                        </li>
                      </ol>
                    ) : (
                      <ol className="space-y-2.5">
                        <li className="flex items-start gap-3 p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB]">
                          <span className="w-7 h-7 rounded-lg bg-[#111215] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            1
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-[#111215] inline-flex items-center gap-1.5">
                              {isInstallable
                                ? 'Clique em "Baixar e Instalar Aplicativo" acima'
                                : 'Abra o menu do Chrome'}
                              {!isInstallable && (
                                <MoreVertical
                                  className="w-4 h-4 text-[#111215]"
                                  aria-hidden="true"
                                />
                              )}
                            </p>
                            <p className="text-xs text-[#52525B] mt-0.5 leading-relaxed">
                              {isInstallable
                                ? 'O botão preto acima inicia a instalação automática no seu Android.'
                                : 'Toque nos 3 pontinhos no canto superior direito do Google Chrome.'}
                            </p>
                          </div>
                        </li>
                        <li className="flex items-start gap-3 p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB]">
                          <span className="w-7 h-7 rounded-lg bg-[#111215] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            2
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-[#111215] inline-flex items-center gap-1.5">
                              Toque em "Instalar aplicativo"
                              <Smartphone className="w-4 h-4 text-[#111215]" aria-hidden="true" />
                            </p>
                            <p className="text-xs text-[#52525B] mt-0.5 leading-relaxed">
                              Confirme em <strong>Instalar</strong>. O ícone oficial será adicionado automaticamente à tela inicial do celular.
                            </p>
                          </div>
                        </li>
                        <li className="flex items-start gap-3 p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB]">
                          <span className="w-7 h-7 rounded-lg bg-[#16A34A] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            3
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-[#111215] inline-flex items-center gap-1.5">
                              Ative as notificações
                              <BellRing className="w-4 h-4 text-[#16A34A]" aria-hidden="true" />
                            </p>
                            <p className="text-xs text-[#52525B] mt-0.5 leading-relaxed">
                              Permita as notificações ao abrir o aplicativo para receber avisos de promoções e lembretes do seu horário.
                            </p>
                          </div>
                        </li>
                      </ol>
                    )}
                  </div>

                  {/* Secondary navigation so user is never blocked */}
                  <div className="pt-2 border-t border-[#F0F1F3] flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={onGoToCatalog}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E5E7EB] hover:bg-[#F4F5F7] text-xs sm:text-sm font-semibold text-[#111215] transition-colors cursor-pointer"
                    >
                      Continuar pelo navegador
                    </button>
                    <button
                      type="button"
                      onClick={onStartBooking}
                      className="min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-[#111215] hover:bg-[#F4F5F7] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Calendar className="w-4 h-4" aria-hidden="true" />
                      Agendar agora
                    </button>
                  </div>
                </>
              )}
            </section>
          </div>

          {/* Right Column: Benefits + Direct Link / QR Code */}
          <aside className="lg:col-span-5 space-y-5">
            {/* Benefits Card */}
            <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-[#111215]">
                Vantagens do aplicativo
              </h2>
              <ul className="space-y-3.5">
                <li className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#F4F5F7] text-[#111215] flex items-center justify-center shrink-0">
                    <BellRing className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#111215]">
                      Lembretes e avisos na tela bloqueada
                    </p>
                    <p className="text-xs text-[#52525B] mt-0.5 leading-relaxed">
                      Saiba antes do seu horário, receba promoções e avisos de feriados no Android e no iPhone.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#F4F5F7] text-[#111215] flex items-center justify-center shrink-0">
                    <Zap className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#111215]">
                      Agendamento em 1 toque
                    </p>
                    <p className="text-xs text-[#52525B] mt-0.5 leading-relaxed">
                      Abre em tela cheia direto do ícone na tela inicial, com acesso rápido ao seu agendamento.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#F4F5F7] text-[#111215] flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#111215]">
                      Leve e sempre atualizado
                    </p>
                    <p className="text-xs text-[#52525B] mt-0.5 leading-relaxed">
                      Quase não ocupa espaço no celular e atualiza preços e horários automaticamente.
                    </p>
                  </div>
                </li>
              </ul>
            </section>

            {/* Shareable Direct Link + QR Code */}
            <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-3.5">
              <div>
                <h2 className="font-display text-base font-bold text-[#111215]">
                  Link direto para baixar
                </h2>
                <p className="text-xs text-[#52525B] mt-0.5 leading-relaxed">
                  {platform === 'desktop'
                    ? 'Está no computador? Aponte a câmera do celular para o QR Code abaixo ou copie o link.'
                    : 'Envie este link para amigos ou abra no navegador do celular para instalar.'}
                </p>
              </div>

              {qrDataUrl && (
                <div className="flex justify-center py-2">
                  <div className="p-3 rounded-2xl bg-white border border-[#E5E7EB] shadow-2xs">
                    <img
                      src={qrDataUrl}
                      alt={`QR Code para baixar o aplicativo ${shopProfile.brandName}`}
                      className="w-40 h-40 block"
                    />
                  </div>
                </div>
              )}

              <div className="rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] px-3 py-2.5 text-xs font-mono text-[#27272A] truncate select-all">
                {downloadUrl}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#111215] hover:bg-[#27272A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Link copiado!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copiar link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareApp()}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E5E7EB] hover:bg-[#F4F5F7] text-[#111215] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Enviar
                </button>
              </div>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
