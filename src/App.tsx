import { lazy, Suspense, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Bell, Loader2, X } from 'lucide-react';
import { CatalogView } from './components/CatalogView';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  DEFAULT_MONTHLY_PLANS,
  DEFAULT_SERVICES,
  DEFAULT_SHOP_PROFILE,
  type BarbershopService,
  type MonthlyPlan,
  type ShopProfileData,
} from './data/catalog';
import {
  subscribePlansCatalog,
  subscribeServicesCatalog,
  subscribeShopConfig,
  subscribeShopProfile,
} from './services/firestoreService';
import {
  DEFAULT_SHOP_CONFIG,
  formatTimeRemainingPt,
  getMinutesUntilBooking,
  type ShopConfigData,
} from './utils/scheduling';
import {
  markClientReminderNotified,
  pruneExpiredClientReminders,
  registerNotificationServiceWorker,
  showBrowserNotification,
  silentReconnectClientPush,
  type ClientBrowserReminder,
} from './utils/browserNotifications';

const BookingWizard = lazy(() =>
  import('./components/BookingWizard').then((m) => ({ default: m.BookingWizard }))
);
const AdminPanel = lazy(() =>
  import('./components/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);

type AppView = 'catalog' | 'booking' | 'admin';

const VIEW_TRANSITION = {
  duration: 0.2,
  ease: [0.16, 1, 0.3, 1] as const,
};

function isAdminUrl(): boolean {
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return (
    path.endsWith('/admin') ||
    path.endsWith('/painel') ||
    hash === '#admin' ||
    hash === '#painel' ||
    params.has('admin') ||
    params.has('painel')
  );
}

function ViewLoadingFallback({ label }: { label: string }) {
  return (
    <div className="min-h-screen bg-[#F4F5F7] flex flex-col items-center justify-center gap-3 p-6 text-[#52525B]">
      <Loader2 className="w-6 h-6 animate-spin text-[#111215]" aria-hidden="true" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<AppView>(() => (isAdminUrl() ? 'admin' : 'catalog'));
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);

  const [shopProfile, setShopProfile] = useState<ShopProfileData>(DEFAULT_SHOP_PROFILE);
  const [shopConfig, setShopConfig] = useState<ShopConfigData>(DEFAULT_SHOP_CONFIG);
  const [services, setServices] = useState<BarbershopService[]>(DEFAULT_SERVICES);
  const [plans, setPlans] = useState<MonthlyPlan[]>(DEFAULT_MONTHLY_PLANS);
  const [activeClientAlert, setActiveClientAlert] = useState<ClientBrowserReminder | null>(null);

  useEffect(() => {
    void registerNotificationServiceWorker();
    void silentReconnectClientPush();
  }, []);

  // Client pre-appointment browser notification watcher (runs locally, zero extra Firestore reads)
  useEffect(() => {
    const checkDueClientReminders = () => {
      const now = new Date();
      const reminders = pruneExpiredClientReminders(now);
      for (const item of reminders) {
        if (item.notifiedAt) continue;
        const minutesUntil = getMinutesUntilBooking(item.dateIso, item.startTime, now);
        if (minutesUntil <= item.leadMinutes && minutesUntil >= -15) {
          markClientReminderNotified(item.bookingId);
          setActiveClientAlert(item);
          const timingText =
            minutesUntil > 0
              ? `Seu corte é ${formatTimeRemainingPt(minutesUntil)}`
              : `Seu horário às ${item.startTime} está chegando`;
          void showBrowserNotification({
            title: `${timingText} — ${shopProfile.brandName}`,
            body: item.message,
            tag: `client-reminder-${item.bookingId}`,
            url: '/',
          });
          break;
        }
      }
    };

    checkDueClientReminders();
    const intervalId = window.setInterval(checkDueClientReminders, 30_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkDueClientReminders();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [shopProfile.brandName]);

  useEffect(() => {
    const unsubProfile = subscribeShopProfile(setShopProfile);
    const unsubConfig = subscribeShopConfig(setShopConfig);
    const unsubServices = subscribeServicesCatalog(false, ({ items }) => {
      setServices(items);
    });
    const unsubPlans = subscribePlansCatalog(false, ({ items }) => {
      setPlans(items);
    });

    const onHashChange = () => {
      if (isAdminUrl()) {
        setView('admin');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      unsubProfile();
      unsubConfig();
      unsubServices();
      unsubPlans();
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  // Prune any selected service IDs that were hidden or deleted in real time
  useEffect(() => {
    const activeIds = new Set(services.filter((s) => s.active !== false).map((s) => s.id));
    setSelectedServiceIds((prev) => {
      const next = prev.filter((id) => activeIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [services]);

  const handleToggleService = (serviceId: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(serviceId)
        ? prev.filter((id) => id !== serviceId)
        : [...prev, serviceId]
    );
  };

  const handleStartBooking = (preselectId?: string) => {
    if (preselectId) {
      setSelectedServiceIds((prev) =>
        prev.includes(preselectId) ? prev : [...prev, preselectId]
      );
    }
    setView('booking');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExitBooking = (resetSelection = false) => {
    if (resetSelection) {
      setSelectedServiceIds([]);
    }
    setView('catalog');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAdmin = () => {
    if (window.location.hash !== '#admin') {
      window.history.replaceState(null, '', '#admin');
    }
    setView('admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackFromAdmin = () => {
    const url = new URL(window.location.href);
    let dirty = false;

    if (url.hash.toLowerCase() === '#admin' || url.hash.toLowerCase() === '#painel') {
      url.hash = '';
      dirty = true;
    }
    if (url.searchParams.has('admin') || url.searchParams.has('painel')) {
      url.searchParams.delete('admin');
      url.searchParams.delete('painel');
      dirty = true;
    }
    const lowerPath = url.pathname.toLowerCase();
    if (lowerPath.endsWith('/admin') || lowerPath.endsWith('/painel')) {
      url.pathname = url.pathname.replace(/\/(admin|painel)$/i, '') || '/';
      dirty = true;
    }
    if (dirty) {
      const cleanUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(null, '', cleanUrl || '/');
    }
    setView('catalog');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <AnimatePresence mode="wait" initial={false}>
          {view === 'catalog' && (
            <motion.div
              key="catalog"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={VIEW_TRANSITION}
            >
              <CatalogView
                shopProfile={shopProfile}
                shopConfig={shopConfig}
                services={services}
                plans={plans}
                selectedServiceIds={selectedServiceIds}
                onToggleService={handleToggleService}
                onStartBooking={handleStartBooking}
                onOpenAdmin={handleOpenAdmin}
              />
            </motion.div>
          )}

          {view === 'booking' && (
            <motion.div
              key="booking"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={VIEW_TRANSITION}
            >
              <Suspense fallback={<ViewLoadingFallback label="Carregando agendamento..." />}>
                <BookingWizard
                  shopProfile={shopProfile}
                  shopConfig={shopConfig}
                  services={services}
                  selectedServiceIds={selectedServiceIds}
                  onToggleService={handleToggleService}
                  onExit={handleExitBooking}
                />
              </Suspense>
            </motion.div>
          )}

          {view === 'admin' && (
            <motion.div
              key="admin"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={VIEW_TRANSITION}
            >
              <Suspense fallback={<ViewLoadingFallback label="Abrindo painel do barbeiro..." />}>
                <AdminPanel
                  shopProfile={shopProfile}
                  shopConfig={shopConfig}
                  services={services}
                  plans={plans}
                  onProfileUpdated={setShopProfile}
                  onConfigUpdated={setShopConfig}
                  onServicesUpdated={setServices}
                  onPlansUpdated={setPlans}
                  onBackToCatalog={handleBackFromAdmin}
                />
              </Suspense>
            </motion.div>
          )}
        </AnimatePresence>

        {/* In-app client reminder toast fallback when an appointment enters the reminder window */}
        <AnimatePresence>
          {activeClientAlert && view !== 'admin' && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.2 }}
              className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md rounded-2xl bg-[#111215] text-white border border-white/15 shadow-xl p-4 flex items-start gap-3"
            >
              <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
                <Bell className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Lembrete do seu horário · {activeClientAlert.startTime}
                </p>
                <p className="text-xs sm:text-sm text-white/90 leading-relaxed">
                  {activeClientAlert.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveClientAlert(null)}
                aria-label="Fechar lembrete"
                className="p-1 rounded-lg text-white/60 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </MotionConfig>
    </ErrorBoundary>
  );
}
