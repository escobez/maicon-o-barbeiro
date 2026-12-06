import { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AdminPanel } from './components/AdminPanel';
import { BookingWizard } from './components/BookingWizard';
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
import { testConnection } from './firebase';
import {
  subscribePlansCatalog,
  subscribeServicesCatalog,
  subscribeShopConfig,
  subscribeShopProfile,
} from './services/firestoreService';
import { DEFAULT_SHOP_CONFIG, type ShopConfigData } from './utils/scheduling';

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

export default function App() {
  const [view, setView] = useState<AppView>(() => (isAdminUrl() ? 'admin' : 'catalog'));
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [wizardInitialStep, setWizardInitialStep] = useState<1 | 2>(1);

  const [shopProfile, setShopProfile] = useState<ShopProfileData>(DEFAULT_SHOP_PROFILE);
  const [shopConfig, setShopConfig] = useState<ShopConfigData>(DEFAULT_SHOP_CONFIG);
  const [services, setServices] = useState<BarbershopService[]>(DEFAULT_SERVICES);
  const [servicesIsCustom, setServicesIsCustom] = useState(false);
  const [plans, setPlans] = useState<MonthlyPlan[]>(DEFAULT_MONTHLY_PLANS);
  const [plansIsCustom, setPlansIsCustom] = useState(false);

  useEffect(() => {
    void testConnection();
    const unsubProfile = subscribeShopProfile(setShopProfile);
    const unsubConfig = subscribeShopConfig(setShopConfig);
    const unsubServices = subscribeServicesCatalog(false, ({ items, isCustom }) => {
      setServices(items);
      setServicesIsCustom(isCustom);
    });
    const unsubPlans = subscribePlansCatalog(false, ({ items, isCustom }) => {
      setPlans(items);
      setPlansIsCustom(isCustom);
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
      setWizardInitialStep(1);
    } else {
      setWizardInitialStep(1);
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
    if (window.location.hash === '#admin' || window.location.hash === '#painel') {
      window.history.replaceState(null, '', window.location.pathname);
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
              <BookingWizard
                shopProfile={shopProfile}
                shopConfig={shopConfig}
                services={services}
                selectedServiceIds={selectedServiceIds}
                initialStep={wizardInitialStep}
                onToggleService={handleToggleService}
                onExit={handleExitBooking}
              />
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
              <AdminPanel
                shopProfile={shopProfile}
                shopConfig={shopConfig}
                services={services}
                servicesIsCustom={servicesIsCustom}
                plans={plans}
                plansIsCustom={plansIsCustom}
                onProfileUpdated={setShopProfile}
                onConfigUpdated={setShopConfig}
                onServicesUpdated={(next, isCustom) => {
                  setServices(next);
                  setServicesIsCustom(isCustom);
                }}
                onPlansUpdated={(next, isCustom) => {
                  setPlans(next);
                  setPlansIsCustom(isCustom);
                }}
                onBackToCatalog={handleBackFromAdmin}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </MotionConfig>
    </ErrorBoundary>
  );
}
