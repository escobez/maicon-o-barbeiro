import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  BellRing,
  Calendar,
  CalendarClock,
  Check,
  Clock,
  CreditCard,
  Crown,
  Download,
  Eye,
  Info,
  Instagram,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
  UserRound,
  Wind,
  X,
} from 'lucide-react';
import {
  formatCurrency,
  formatCurrencyCompact,
  formatDuration,
  getResolvedCategoryMeta,
  getResolvedPlansMeta,
  isSafeExternalUrl,
  SERVICE_CATEGORIES,
  type BarbershopService,
  type MonthlyPlan,
  type ServiceCategoryId,
  type ShopProfileData,
} from '../data/catalog';
import {
  buildPlanWhatsAppUrl,
  getLiveOpenStatus,
  getMinutesUntilBooking,
  isNoticeBannerVisible,
  WEEKDAY_NAMES_SHORT,
  type ShopConfigData,
} from '../utils/scheduling';
import { getLocalClientBookings } from '../services/firestoreService';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { InstallAppModal } from './InstallAppModal';
import { MyBookingsModal } from './MyBookingsModal';
import { NoticeBannerStrip } from './NoticeBannerStrip';
import { ServiceDetailModal } from './ServiceDetailModal';
import { ServiceImage } from './ServiceImage';
import {
  getBrowserNotificationState,
  isGeneralPushLocallySubscribed,
  subscribeGeneralAnnouncementsPush,
  unsubscribeGeneralAnnouncementsPush,
} from '../utils/browserNotifications';

interface CatalogViewProps {
  shopProfile: ShopProfileData;
  shopConfig: ShopConfigData;
  services: BarbershopService[];
  plans: MonthlyPlan[];
  selectedServiceIds: string[];
  onToggleService: (serviceId: string) => void;
  onStartBooking: (preselectId?: string) => void;
  onOpenAdmin: () => void;
  onOpenInstallPage?: () => void;
  initialOpenMyBookings?: boolean;
}

type FilterTab = 'todos' | ServiceCategoryId | 'planos' | 'sobre';

export function CatalogView({
  shopProfile,
  shopConfig,
  services,
  plans,
  selectedServiceIds,
  onToggleService,
  onStartBooking,
  onOpenAdmin,
  onOpenInstallPage,
  initialOpenMyBookings = false,
}: CatalogViewProps) {
  const [activeFilter, setActiveFilter] = useState<FilterTab>('todos');
  const [previewService, setPreviewService] = useState<BarbershopService | null>(null);
  const [minuteTick, setMinuteTick] = useState<number>(() => Math.floor(Date.now() / 60_000));
  const { isInstallable, isInstalled, isIOS, install: triggerPwaInstall } = usePWAInstall();
  const [generalPushSubscribed, setGeneralPushSubscribed] = useState<boolean>(() =>
    isGeneralPushLocallySubscribed()
  );
  const [generalPushBusy, setGeneralPushBusy] = useState<boolean>(false);
  const [generalPushTip, setGeneralPushTip] = useState<string>('');
  const [pushCardDismissed, setPushCardDismissed] = useState<boolean>(false);
  const [installModalOpen, setInstallModalOpen] = useState<boolean>(false);
  const [installModalHighlightNotif, setInstallModalHighlightNotif] = useState<boolean>(false);
  const [myBookingsOpen, setMyBookingsOpen] = useState<boolean>(initialOpenMyBookings);
  const [upcomingLocalCount, setUpcomingLocalCount] = useState<number>(() =>
    getLocalClientBookings().filter(
      (b) => b.status === 'confirmed' && getMinutesUntilBooking(b.date, b.startTime) > -30
    ).length
  );
  const [notifSupport, setNotifSupport] = useState(() => getBrowserNotificationState());

  useEffect(() => {
    const syncNotifState = () => {
      setNotifSupport(getBrowserNotificationState());
      setGeneralPushSubscribed(isGeneralPushLocallySubscribed());
    };
    syncNotifState();
    window.addEventListener('focus', syncNotifState);
    document.addEventListener('visibilitychange', syncNotifState);
    return () => {
      window.removeEventListener('focus', syncNotifState);
      document.removeEventListener('visibilitychange', syncNotifState);
    };
  }, [isInstalled]);

  useEffect(() => {
    const syncLocalBookingsCount = () => {
      const count = getLocalClientBookings().filter(
        (b) => b.status === 'confirmed' && getMinutesUntilBooking(b.date, b.startTime) > -30
      ).length;
      setUpcomingLocalCount(count);
    };
    syncLocalBookingsCount();
    window.addEventListener('bmd:client-bookings-updated', syncLocalBookingsCount);
    window.addEventListener('storage', syncLocalBookingsCount);
    return () => {
      window.removeEventListener('bmd:client-bookings-updated', syncLocalBookingsCount);
      window.removeEventListener('storage', syncLocalBookingsCount);
    };
  }, []);

  const handleOpenInstallFlow = async (highlightNotif = false) => {
    if (!highlightNotif && isInstallable && !isInstalled) {
      const accepted = await triggerPwaInstall();
      if (accepted) return;
    }
    setInstallModalHighlightNotif(highlightNotif);
    setInstallModalOpen(true);
  };

  const handleToggleGeneralPush = async () => {
    if (!generalPushSubscribed && notifSupport.needsIosInstall) {
      setInstallModalHighlightNotif(true);
      setInstallModalOpen(true);
      return;
    }
    setGeneralPushBusy(true);
    setGeneralPushTip('');
    try {
      if (generalPushSubscribed) {
        await unsubscribeGeneralAnnouncementsPush();
        setGeneralPushSubscribed(false);
        setGeneralPushTip('Avisos gerais desativados neste aparelho.');
      } else {
        const res = await subscribeGeneralAnnouncementsPush();
        setNotifSupport(res.state);
        if (res.ok) {
          setGeneralPushSubscribed(true);
        }
        setGeneralPushTip(res.feedback);
      }
    } finally {
      setGeneralPushBusy(false);
    }
  };

  useEffect(() => {
    const id = window.setInterval(() => {
      setMinuteTick(Math.floor(Date.now() / 60_000));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const liveStatus = useMemo(
    () => getLiveOpenStatus(shopConfig),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shopConfig, minuteTick]
  );

  const activeServices = useMemo(
    () => services.filter((s) => s.active !== false),
    [services]
  );

  const activePlans = useMemo(
    () => plans.filter((p) => p.active !== false),
    [plans]
  );

  const selectedServices = useMemo(
    () => activeServices.filter((s) => selectedServiceIds.includes(s.id)),
    [activeServices, selectedServiceIds]
  );

  const totalPrice = useMemo(
    () => selectedServices.reduce((sum, s) => sum + s.priceReais, 0),
    [selectedServices]
  );

  const totalDuration = useMemo(
    () => selectedServices.reduce((sum, s) => sum + s.durationMin, 0),
    [selectedServices]
  );

  const openDaysLabel = useMemo(() => {
    const sorted = [...shopConfig.openDays].sort((a, b) => a - b);
    if (sorted.length === 5 && sorted[0] === 2 && sorted[4] === 6) {
      return `Terça a Sábado · ${shopConfig.openHour} às ${shopConfig.closeHour}`;
    }
    if (sorted.length === 6 && sorted[0] === 1 && sorted[5] === 6) {
      return `Segunda a Sábado · ${shopConfig.openHour} às ${shopConfig.closeHour}`;
    }
    if (sorted.length === 7) {
      return `Todos os dias · ${shopConfig.openHour} às ${shopConfig.closeHour}`;
    }
    return `${sorted.map((d) => WEEKDAY_NAMES_SHORT[d]).join(', ')} · ${shopConfig.openHour} às ${shopConfig.closeHour}`;
  }, [shopConfig]);

  const showAboutSection =
    shopProfile.aboutEnabled &&
    (shopProfile.aboutStory.trim().length > 0 || shopProfile.aboutQuote.trim().length > 0);

  useEffect(() => {
    if (activeFilter === 'sobre' && !showAboutSection) {
      setActiveFilter('todos');
    } else if (activeFilter === 'planos' && activePlans.length === 0) {
      setActiveFilter('todos');
    }
  }, [activeFilter, showAboutSection, activePlans.length]);

  const visibleCategories = useMemo(() => {
    if (activeFilter === 'planos' || activeFilter === 'sobre') return [];
    const base =
      activeFilter === 'todos'
        ? SERVICE_CATEGORIES
        : SERVICE_CATEGORIES.filter((c) => c.id === activeFilter);
    return base.filter((c) => activeServices.some((s) => s.categoryId === c.id));
  }, [activeFilter, activeServices]);

  const showPlans =
    activePlans.length > 0 && (activeFilter === 'todos' || activeFilter === 'planos');

  const showAboutCard =
    showAboutSection && (activeFilter === 'todos' || activeFilter === 'sobre');

  const aboutParagraphs = useMemo(
    () =>
      shopProfile.aboutStory
        .split(/\n+/)
        .map((p) => p.trim())
        .filter((p) => p.length > 0),
    [shopProfile.aboutStory]
  );

  const getCategoryIcon = (catId: ServiceCategoryId) => {
    switch (catId) {
      case 'cortes':
        return <Scissors className="w-4 h-4 text-[#111215]" aria-hidden="true" />;
      case 'adicionais':
        return <Sparkles className="w-4 h-4 text-[#111215]" aria-hidden="true" />;
      case 'tratamentos':
        return <Wind className="w-4 h-4 text-[#111215]" aria-hidden="true" />;
    }
  };

  const whatsappDirectHref = `https://wa.me/${shopProfile.whatsappNumber.replace(/\D/g, '')}`;
  const safeMapsUrl = isSafeExternalUrl(shopProfile.mapsDirectUrl)
    ? shopProfile.mapsDirectUrl.trim()
    : null;
  const showNoticeStrip = isNoticeBannerVisible(shopConfig);
  const plansMeta = useMemo(() => getResolvedPlansMeta(shopProfile), [shopProfile]);

  return (
    <div className="min-h-screen bg-[#F4F5F7] pb-28 lg:pb-14">
      {/* Compact Non-Sticky Top Notice Strip */}
      {showNoticeStrip && shopConfig.notice && (
        <NoticeBannerStrip
          tone={shopConfig.noticeTone}
          label={shopConfig.noticeLabel}
          text={shopConfig.notice}
        />
      )}

      {/* Dark Atmospheric Barbershop Header */}
      <header className="relative bg-[#111215] text-white overflow-hidden">
        <div className="absolute inset-0">
          <img
            src={shopProfile.headerBgImage}
            alt={`${shopProfile.barberName} atendendo na barbearia`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-35 scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#111215]/75 via-[#111215]/70 to-[#111215]/95" />
        </div>

        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-8 sm:pb-10">
          {/* Compact Top Utility Row */}
          <div className="flex items-center justify-between gap-4 text-xs text-white/80 mb-6">
            {safeMapsUrl ? (
              <a
                href={safeMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors truncate"
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{shopProfile.addressShort}</span>
              </a>
            ) : (
              <span className="inline-flex items-center gap-1.5 truncate">
                <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{shopProfile.addressShort}</span>
              </span>
            )}

            <div className="flex items-center gap-2 shrink-0">
              {shopProfile.instagramHandle &&
                (isSafeExternalUrl(shopProfile.instagramUrl) ? (
                  <a
                    href={shopProfile.instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap"
                  >
                    <Instagram className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{shopProfile.instagramHandle}</span>
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <Instagram className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{shopProfile.instagramHandle}</span>
                  </span>
                ))}
              <button
                type="button"
                onClick={onOpenAdmin}
                aria-label="Acesso restrito do barbeiro"
                title="Acesso do barbeiro"
                className="w-7 h-7 rounded-lg text-white/40 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Center Brand Identity */}
          <div className="flex flex-col items-center text-center max-w-xl mx-auto">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-white p-1 shadow-xl ring-2 ring-white/20 overflow-hidden mb-3.5">
              <img
                src={shopProfile.logoImage}
                alt={`Logo ${shopProfile.brandName}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-full"
              />
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white [text-wrap:balance]">
              {shopProfile.brandName}
            </h1>

            <p className="mt-1.5 text-sm sm:text-base text-white/85 leading-relaxed max-w-md">
              {shopProfile.welcomeText}
            </p>

            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
              <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-white/95 bg-white/12 backdrop-blur-xs px-3.5 py-1.5 rounded-lg border border-white/15">
                <Clock className="w-3.5 h-3.5 shrink-0 text-white/80" aria-hidden="true" />
                <span>{liveStatus.label}</span>
              </div>

              <button
                type="button"
                onClick={() => setMyBookingsOpen(true)}
                className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium px-3.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                  upcomingLocalCount > 0
                    ? 'bg-white text-[#111215] border-white hover:bg-white/90 font-semibold'
                    : 'bg-white/10 text-white/90 border-white/15 hover:bg-white/20'
                }`}
              >
                <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Meu Agendamento
                  {upcomingLocalCount > 0 ? ` · ${upcomingLocalCount}` : ''}
                </span>
              </button>

              {!isInstalled && (
                <button
                  type="button"
                  onClick={() => void handleOpenInstallFlow(false)}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold px-3.5 py-1.5 rounded-lg border bg-white text-[#111215] border-white hover:bg-white/90 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Baixar App</span>
                </button>
              )}

              {pushCardDismissed &&
                !generalPushSubscribed &&
                (notifSupport.supported || notifSupport.needsIosInstall) && (
                  <button
                    type="button"
                    disabled={generalPushBusy}
                    onClick={() => {
                      setPushCardDismissed(false);
                      void handleToggleGeneralPush();
                    }}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium px-3.5 py-1.5 rounded-lg border bg-white/10 text-white/90 border-white/15 hover:bg-white/20 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <Bell className="w-3.5 h-3.5 shrink-0 text-white/80" aria-hidden="true" />
                    <span>Ativar notificações</span>
                  </button>
                )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 -mt-4 relative z-10">
        {/* Prominent Customer Notification & App Install Card */}
        {(notifSupport.supported || notifSupport.needsIosInstall || !isInstalled) &&
          (generalPushSubscribed ? (
            <section
              aria-label="Notificações ativadas"
              className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-2xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <BellRing className="w-4 h-4 text-[#16A34A] shrink-0" aria-hidden="true" />
                <p className="text-xs sm:text-sm font-semibold text-emerald-950">
                  {isInstalled
                    ? 'Notificações ativadas no aplicativo'
                    : 'Notificações ativadas neste aparelho'}
                  <span className="hidden sm:inline font-normal text-emerald-900/80">
                    {' '}
                    — você receberá avisos de promoções, horários especiais e lembretes do seu corte.
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {!isInstalled && (
                  <button
                    type="button"
                    onClick={() => void handleOpenInstallFlow(false)}
                    className="text-xs font-semibold text-emerald-950 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Instalar App
                  </button>
                )}
                <button
                  type="button"
                  disabled={generalPushBusy}
                  onClick={() => void handleToggleGeneralPush()}
                  className="text-xs font-semibold text-emerald-900 hover:text-emerald-950 underline cursor-pointer disabled:opacity-50"
                >
                  {generalPushBusy ? 'Atualizando...' : 'Desativar'}
                </button>
              </div>
              {generalPushTip && (
                <p className="w-full text-xs text-emerald-900/90 pt-1 border-t border-emerald-200/70">
                  {generalPushTip}
                </p>
              )}
            </section>
          ) : !pushCardDismissed ? (
            <section
              aria-label="Ativar notificações e baixar aplicativo"
              className="mb-4 rounded-2xl bg-white border border-[#D4D8E1] shadow-sm p-4 sm:px-5 sm:py-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#111215] text-white flex items-center justify-center shrink-0 mt-0.5">
                    <BellRing className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-sm sm:text-base font-bold text-[#111215] tracking-tight">
                        {isInstalled
                          ? 'Ative as notificações do aplicativo'
                          : notifSupport.needsIosInstall || (isIOS && !isInstalled)
                          ? 'Baixe o app no iPhone e ative notificações'
                          : 'Receba avisos e lembretes no celular'}
                      </h2>
                      <button
                        type="button"
                        onClick={() => setPushCardDismissed(true)}
                        aria-label="Ocultar aviso de notificações"
                        className="sm:hidden p-1 rounded-lg text-[#71717A] hover:text-[#111215] hover:bg-[#F4F5F7] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs sm:text-sm text-[#52525B] mt-0.5 leading-relaxed">
                      {isInstalled
                        ? 'Ligue os alertas para receber lembretes do seu corte, promoções e horários especiais na tela bloqueada.'
                        : notifSupport.needsIosInstall || (isIOS && !isInstalled)
                        ? 'No iPhone, instale o aplicativo na Tela de Início para abrir em tela cheia e liberar lembretes e avisos no celular.'
                        : 'Ative as notificações ou baixe o aplicativo na tela inicial para agendar em 1 toque e receber lembretes mesmo fechado.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                  {(notifSupport.supported || notifSupport.needsIosInstall) && (
                    <button
                      type="button"
                      disabled={generalPushBusy}
                      onClick={() => void handleToggleGeneralPush()}
                      className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2.5 rounded-xl bg-[#111215] hover:bg-[#27272A] active:scale-[0.98] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all cursor-pointer disabled:opacity-60"
                    >
                      {generalPushBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                      ) : notifSupport.needsIosInstall ? (
                        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {notifSupport.needsIosInstall
                          ? 'Instalar no iPhone'
                          : 'Ativar notificações'}
                      </span>
                    </button>
                  )}

                  {!isInstalled && !notifSupport.needsIosInstall && (
                    <button
                      type="button"
                      onClick={() => void handleOpenInstallFlow(false)}
                      className="flex-1 sm:flex-initial min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4D8E1] bg-[#FAFAFB] hover:bg-[#F4F5F7] text-[#111215] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                    >
                      <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Baixar App</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setPushCardDismissed(true)}
                    aria-label="Fechar convite de notificações"
                    className="hidden sm:inline-flex p-2 rounded-lg text-[#71717A] hover:text-[#111215] hover:bg-[#F4F5F7] transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {generalPushTip && (
                <p className="mt-3 pt-2.5 border-t border-[#F0F1F4] text-xs font-medium text-[#111215] leading-relaxed">
                  {generalPushTip}
                </p>
              )}
            </section>
          ) : null)}

        {/* Interactive Filter Tabs */}
        <div className="mb-5 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
          <div
            role="tablist"
            aria-label="Categorias de serviços"
            className="inline-flex items-center gap-1 p-1 bg-white rounded-xl border border-[#E5E7EB] shadow-2xs"
          >
            {(
              [
                { id: 'todos', label: 'Todos' },
                {
                  id: 'cortes',
                  label:
                    shopProfile.cortesTitle.trim() &&
                    shopProfile.cortesTitle.trim() !== 'Cortes de Cabelo e Combos'
                      ? shopProfile.cortesTitle.trim()
                      : 'Cortes & Combos',
                },
                {
                  id: 'adicionais',
                  label:
                    shopProfile.adicionaisTitle.trim() &&
                    shopProfile.adicionaisTitle.trim() !== 'Barba e Adicionais'
                      ? shopProfile.adicionaisTitle.trim()
                      : 'Barba & Adicionais',
                },
                {
                  id: 'tratamentos',
                  label:
                    shopProfile.tratamentosTitle.trim() &&
                    shopProfile.tratamentosTitle.trim() !== 'Alisamento & Botox Capilar'
                      ? shopProfile.tratamentosTitle.trim()
                      : 'Alisamento & Botox',
                },
                ...(activePlans.length > 0
                  ? [
                      {
                        id: 'planos' as FilterTab,
                        label:
                          shopProfile.planosTitle.trim() &&
                          shopProfile.planosTitle.trim() !== 'Planos Mensais Ilimitados'
                            ? shopProfile.planosTitle.trim()
                            : 'Planos Mensais',
                      },
                    ]
                  : []),
                ...(showAboutSection
                  ? [
                      {
                        id: 'sobre' as FilterTab,
                        label: shopProfile.aboutTitle.trim() || 'Quem Somos',
                      },
                    ]
                  : []),
              ] as { id: FilterTab; label: string }[]
            ).map((tab) => {
              const active = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveFilter(tab.id)}
                  className={`relative px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'text-[#52525B] hover:text-[#111215] hover:bg-[#F4F5F7]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="catalog-active-tab"
                      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                      className="absolute inset-0 rounded-lg bg-[#111215]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Service Category Cards */}
          <div className="lg:col-span-8">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeFilter}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-5"
              >
            {visibleCategories.map((category) => {
              const items = activeServices.filter((s) => s.categoryId === category.id);
              const catMeta = getResolvedCategoryMeta(category.id, shopProfile);
              return (
                <section
                  key={category.id}
                  aria-labelledby={`cat-${category.id}`}
                  className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden"
                >
                  <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-[#F0F1F3]">
                    <div className="flex items-center gap-2">
                      {getCategoryIcon(category.id)}
                      <h2
                        id={`cat-${category.id}`}
                        className="font-display text-sm sm:text-base font-bold text-[#111215] tracking-tight"
                      >
                        {catMeta.title}
                      </h2>
                    </div>
                    <p className="mt-0.5 text-xs text-[#71717A]">{catMeta.subtitle}</p>
                  </div>

                  <div className="divide-y divide-[#F0F1F3]">
                    {items.map((service) => {
                      const isSelected = selectedServiceIds.includes(service.id);
                      return (
                        <article
                          key={service.id}
                          className="p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 hover:bg-[#FAFAFB] transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => setPreviewService(service)}
                            aria-label={`Ver detalhes de ${service.name}`}
                            className="relative w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-xl overflow-hidden shrink-0 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111215]"
                          >
                            <ServiceImage
                              src={service.imageUrl}
                              alt={service.name}
                              className="w-full h-full"
                              imgClassName="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-200"
                            />
                            <span className="absolute inset-x-0 bottom-0 py-0.5 bg-black/65 text-white text-[11px] font-medium inline-flex items-center justify-center gap-1">
                              <Eye className="w-3 h-3" aria-hidden="true" />
                              Ver
                            </span>
                          </button>

                          <div className="flex-1 min-w-0">
                            <button
                              type="button"
                              onClick={() => setPreviewService(service)}
                              className="text-left group cursor-pointer"
                            >
                              <h3 className="font-display text-sm sm:text-base font-bold text-[#111215] group-hover:underline truncate">
                                {service.name}
                              </h3>
                            </button>
                            <p className="mt-0.5 text-xs sm:text-sm text-[#52525B] line-clamp-2 leading-snug">
                              {service.description}
                            </p>
                            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm">
                              {service.originalPriceReais !== undefined &&
                                service.originalPriceReais > service.priceReais && (
                                  <span className="font-mono tabular-nums text-xs text-[#71717A] line-through">
                                    {formatCurrencyCompact(service.originalPriceReais)}
                                  </span>
                                )}
                              <span className="font-mono tabular-nums font-semibold text-[#111215]">
                                {formatCurrencyCompact(service.priceReais)}
                              </span>
                              <span className="text-[#D4D4D8]" aria-hidden="true">
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1 text-[#71717A] font-mono tabular-nums">
                                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                {formatDuration(service.durationMin)}
                              </span>
                              {service.promoLabel && (
                                <>
                                  <span className="text-[#D4D4D8]" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-xs font-semibold text-amber-700">
                                    {service.promoLabel}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => onToggleService(service.id)}
                            aria-pressed={isSelected}
                            className={`shrink-0 min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all active:scale-[0.97] cursor-pointer ${
                              isSelected
                                ? 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                                : 'bg-[#111215] text-white hover:bg-[#27272A]'
                            }`}
                          >
                            {isSelected ? (
                              <>
                                <Check className="w-4 h-4" aria-hidden="true" />
                                <span>Adicionado</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-4 h-4" aria-hidden="true" />
                                <span>Agendar</span>
                              </>
                            )}
                          </button>
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })}

            {/* Monthly Plans Section */}
            {showPlans && (
              <section
                aria-labelledby="cat-planos"
                className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden"
              >
                <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-[#F0F1F3]">
                  <div className="flex items-center gap-2">
                    <Crown className="w-4 h-4 text-[#111215]" aria-hidden="true" />
                    <h2
                      id="cat-planos"
                      className="font-display text-sm sm:text-base font-bold text-[#111215] tracking-tight"
                    >
                      {plansMeta.title}
                    </h2>
                  </div>
                  <p className="mt-0.5 text-xs text-[#71717A]">{plansMeta.subtitle}</p>
                </div>

                <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {activePlans.map((plan) => (
                    <div
                      key={plan.id}
                      className={`rounded-xl p-4 sm:p-5 border flex flex-col justify-between ${
                        plan.featured
                          ? 'bg-[#111215] text-white border-[#111215]'
                          : 'bg-[#FAFAFB] text-[#111215] border-[#E5E7EB]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span
                            className={
                              plan.featured
                                ? 'text-white/75 font-medium'
                                : 'text-[#52525B] font-medium'
                            }
                          >
                            {plan.subtitle}
                          </span>
                          {plan.featured && (
                            <span className="text-xs font-semibold text-emerald-400">
                              Mais escolhido
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1 font-display text-lg font-bold">
                          {plan.name}
                        </h3>
                        <div className="mt-2 flex items-baseline gap-1">
                          <span className="font-mono tabular-nums text-2xl font-bold">
                            {formatCurrencyCompact(plan.priceReais)}
                          </span>
                          <span
                            className={`text-xs ${
                              plan.featured ? 'text-white/70' : 'text-[#71717A]'
                            }`}
                          >
                            {plan.billingCycle}
                          </span>
                        </div>
                        <p
                          className={`mt-2 text-xs leading-relaxed ${
                            plan.featured ? 'text-white/80' : 'text-[#52525B]'
                          }`}
                        >
                          {plan.description}
                        </p>

                        <ul className="mt-3.5 space-y-1.5">
                          {plan.features.map((feat) => (
                            <li
                              key={feat}
                              className={`text-xs flex items-start gap-2 ${
                                plan.featured ? 'text-white/90' : 'text-[#3F3F46]'
                              }`}
                            >
                              <Check
                                className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                  plan.featured ? 'text-emerald-400' : 'text-[#16A34A]'
                                }`}
                                aria-hidden="true"
                              />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <a
                        href={buildPlanWhatsAppUrl(plan.name, plan.priceReais, shopProfile)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`mt-5 min-h-[42px] w-full px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                          plan.featured
                            ? 'bg-white text-[#111215] hover:bg-white/90'
                            : 'bg-[#111215] text-white hover:bg-[#27272A]'
                        }`}
                      >
                        <MessageCircle className="w-4 h-4" aria-hidden="true" />
                        Assinar pelo WhatsApp
                      </a>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Editorial "Quem Somos" Section */}
            {showAboutCard && (
              <section
                aria-labelledby="cat-sobre"
                className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs overflow-hidden"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 items-stretch">
                  {shopProfile.aboutImageUrl.trim() && (
                    <div className="sm:col-span-5 bg-[#18181B]">
                      <ServiceImage
                        src={shopProfile.aboutImageUrl}
                        alt={`${shopProfile.barberName} — ${shopProfile.brandName}`}
                        className="w-full aspect-[4/3] sm:aspect-auto sm:h-full sm:min-h-[280px]"
                        imgClassName="w-full h-full object-cover object-top"
                      />
                    </div>
                  )}

                  <div
                    className={`${
                      shopProfile.aboutImageUrl.trim() ? 'sm:col-span-7' : 'sm:col-span-12'
                    } p-5 sm:p-6 flex flex-col justify-between gap-4`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <UserRound
                          className="w-4 h-4 text-[#111215] shrink-0"
                          aria-hidden="true"
                        />
                        <h2
                          id="cat-sobre"
                          className="font-display text-lg sm:text-xl font-bold text-[#111215] tracking-tight [text-wrap:balance]"
                        >
                          {shopProfile.aboutTitle.trim() || 'Quem Somos'}
                        </h2>
                      </div>

                      {shopProfile.aboutExperienceHighlight.trim() && (
                        <p className="mt-1 text-xs font-medium text-[#52525B]">
                          {shopProfile.aboutExperienceHighlight.trim()}
                        </p>
                      )}

                      {aboutParagraphs.length > 0 && (
                        <div className="mt-3.5 space-y-2.5">
                          {aboutParagraphs.map((paragraph, index) => (
                            <p
                              key={`${index}-${paragraph.slice(0, 24)}`}
                              className="text-sm text-[#3F3F46] leading-relaxed"
                            >
                              {paragraph}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-3">
                      {shopProfile.aboutQuote.trim() && (
                        <div className="rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] px-4 py-3">
                          <p className="text-xs sm:text-sm italic text-[#27272A] leading-relaxed">
                            “{shopProfile.aboutQuote.trim()}”
                          </p>
                          <p className="mt-1.5 text-xs font-semibold text-[#111215]">
                            — {shopProfile.barberName}
                          </p>
                        </div>
                      )}

                      {activeFilter === 'sobre' && (
                        <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-[#F0F1F3]">
                          <span className="text-xs text-[#71717A]">
                            {shopProfile.addressShort}
                          </span>
                          <button
                            type="button"
                            onClick={() => setActiveFilter('todos')}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold text-[#111215] bg-[#F4F5F7] hover:bg-[#E5E7EB] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                          >
                            <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
                            Ver cortes e serviços
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            )}
              </motion.div>
            </AnimatePresence>

            {/* Mobile Shop Info Footer Card */}
            <section className="lg:hidden mt-5 bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-3 text-sm text-[#3F3F46]">
              <h2 className="font-display font-bold text-[#111215]">
                Localização e Horários
              </h2>
              <p className="flex items-start gap-2.5 text-xs sm:text-sm">
                <MapPin className="w-4 h-4 text-[#111215] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{shopProfile.address}</span>
              </p>
              <p className="flex items-center gap-2.5 text-xs sm:text-sm">
                <Clock className="w-4 h-4 text-[#111215] shrink-0" aria-hidden="true" />
                <span>{openDaysLabel}</span>
              </p>
              {shopProfile.paymentMethods.trim() && (
                <p className="flex items-start gap-2.5 text-xs sm:text-sm">
                  <CreditCard
                    className="w-4 h-4 text-[#111215] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="font-semibold text-[#111215]">Pagamentos:</strong>{' '}
                    {shopProfile.paymentMethods}
                  </span>
                </p>
              )}
              {shopProfile.shopPolicies.trim() && (
                <p className="flex items-start gap-2.5 text-xs text-[#52525B] pt-1 border-t border-[#F0F1F3]">
                  <Info className="w-4 h-4 text-[#52525B] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{shopProfile.shopPolicies}</span>
                </p>
              )}
              <div className="pt-1 flex gap-2.5">
                {safeMapsUrl && (
                  <a
                    href={safeMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-[#E5E7EB] text-xs font-semibold text-[#111215] inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7]"
                  >
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    Ver no mapa
                  </a>
                )}
                <a
                  href={whatsappDirectHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#15803D]"
                >
                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  WhatsApp
                </a>
              </div>
            </section>
          </div>

          {/* Right Column (Desktop Sticky Summary + Shop Details) */}
          <aside className="hidden lg:block lg:col-span-4 sticky top-6 space-y-4">
            <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs p-5">
              <h2 className="font-display text-base font-bold text-[#111215]">
                Seu Agendamento
              </h2>
              <p className="text-xs text-[#71717A] mt-0.5">
                Com {shopProfile.barberName}
              </p>

              {selectedServices.length === 0 ? (
                <div className="mt-4 py-6 px-3 rounded-xl bg-[#F4F5F7] text-center">
                  <Scissors className="w-6 h-6 text-[#71717A] mx-auto mb-2" aria-hidden="true" />
                  <p className="text-sm font-medium text-[#27272A]">
                    Nenhum serviço selecionado
                  </p>
                  <p className="text-xs text-[#71717A] mt-1">
                    Clique em “+ Agendar” ao lado ou avance para escolher os serviços.
                  </p>
                </div>
              ) : (
                <div className="mt-4 space-y-2.5">
                  <ul className="divide-y divide-[#F0F1F3] border-y border-[#F0F1F3]">
                    {selectedServices.map((s) => (
                      <li
                        key={s.id}
                        className="py-2.5 flex items-center justify-between gap-2 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#111215] truncate">{s.name}</p>
                          <p className="text-xs text-[#71717A] font-mono tabular-nums">
                            {formatDuration(s.durationMin)} · {formatCurrency(s.priceReais)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleService(s.id)}
                          aria-label={`Remover ${s.name}`}
                          className="p-1.5 text-[#71717A] hover:text-red-600 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </li>
                    ))}
                  </ul>

                  <div className="flex items-center justify-between pt-1 text-sm">
                    <span className="text-[#52525B]">
                      Total ({formatDuration(totalDuration)})
                    </span>
                    <span className="font-mono tabular-nums text-lg font-bold text-[#111215]">
                      {formatCurrency(totalPrice)}
                    </span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => onStartBooking()}
                className="mt-5 w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#111215] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#27272A] active:scale-[0.98] transition-all cursor-pointer"
              >
                <Calendar className="w-4 h-4" aria-hidden="true" />
                {selectedServices.length > 0
                  ? 'Continuar Agendamento'
                  : 'Agendar Horário'}
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-2xs p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-[#111215]">
                Informações da Barbearia
              </h3>
              <div className="space-y-2.5 text-xs text-[#52525B]">
                <p className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-[#111215] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{shopProfile.address}</span>
                </p>
                <p className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#111215] shrink-0" aria-hidden="true" />
                  <span>{openDaysLabel}</span>
                </p>
                {shopProfile.paymentMethods.trim() && (
                  <p className="flex items-start gap-2">
                    <CreditCard
                      className="w-4 h-4 text-[#111215] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="font-semibold text-[#111215]">Pagamentos:</strong>{' '}
                      {shopProfile.paymentMethods}
                    </span>
                  </p>
                )}
                {shopProfile.shopPolicies.trim() && (
                  <p className="flex items-start gap-2 pt-2 border-t border-[#F0F1F3] text-[#52525B] leading-relaxed">
                    <Info className="w-4 h-4 text-[#52525B] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{shopProfile.shopPolicies}</span>
                  </p>
                )}
              </div>
              <div className="pt-2 flex gap-2">
                {safeMapsUrl && (
                  <a
                    href={safeMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[38px] px-3 py-2 rounded-xl border border-[#E5E7EB] text-xs font-semibold text-[#111215] inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] transition-colors"
                  >
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    Mapa
                  </a>
                )}
                <a
                  href={whatsappDirectHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[38px] px-3 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#15803D] transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  WhatsApp
                </a>
              </div>
            </div>
          </aside>
        </div>
      </main>

      <footer className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#A1A1AA]">
        <span>
          © {new Date().getFullYear()} {shopProfile.brandName}
        </span>
        <div className="flex items-center gap-1">
          {!isInstalled && (
            <button
              type="button"
              onClick={() => {
                if (onOpenInstallPage) {
                  onOpenInstallPage();
                } else {
                  void handleOpenInstallFlow(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[#71717A] hover:text-[#111215] hover:bg-black/5 transition-colors cursor-pointer"
            >
              <Download className="w-3 h-3" aria-hidden="true" />
              <span>Baixar aplicativo</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[#A1A1AA] hover:text-[#111215] hover:bg-black/5 transition-colors cursor-pointer"
          >
            <Lock className="w-3 h-3" aria-hidden="true" />
            <span>Área do barbeiro</span>
          </button>
        </div>
      </footer>

      {/* Mobile Floating Sticky Bottom CTA */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 p-3.5 bg-gradient-to-t from-[#F4F5F7] via-[#F4F5F7]/95 to-transparent pointer-events-none">
        <div className="max-w-lg mx-auto pointer-events-auto">
          <button
            type="button"
            onClick={() => onStartBooking()}
            className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#111215] text-white text-sm font-bold tracking-wide shadow-xl shadow-black/20 flex items-center justify-center gap-2.5 active:scale-[0.98] transition-transform cursor-pointer"
          >
            <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
            {selectedServices.length > 0 ? (
              <span className="truncate">
                CONTINUAR AGENDAMENTO · {formatCurrencyCompact(totalPrice)}
              </span>
            ) : (
              <span>AGENDAR HORÁRIO</span>
            )}
          </button>
        </div>
      </div>

      <ServiceDetailModal
        service={previewService}
        isSelected={previewService ? selectedServiceIds.includes(previewService.id) : false}
        onClose={() => setPreviewService(null)}
        onToggleSelect={onToggleService}
        onBookNow={(id) => onStartBooking(id)}
      />

      <MyBookingsModal
        open={myBookingsOpen}
        onClose={() => setMyBookingsOpen(false)}
        shopConfig={shopConfig}
        shopProfile={shopProfile}
      />

      <InstallAppModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        shopProfile={shopProfile}
        highlightNotifications={installModalHighlightNotif}
        onOpenFullDownloadPage={onOpenInstallPage}
        onPushSubscribed={() => setGeneralPushSubscribed(true)}
      />
    </div>
  );
}
