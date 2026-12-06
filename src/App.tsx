import { useEffect, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { BookingWizard } from './components/BookingWizard';
import { CatalogView } from './components/CatalogView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { testConnection } from './firebase';
import { fetchShopConfig } from './services/firestoreService';
import { DEFAULT_SHOP_CONFIG, type ShopConfigData } from './utils/scheduling';

type AppView = 'catalog' | 'booking' | 'admin';

export default function App() {
  const [view, setView] = useState<AppView>('catalog');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [wizardInitialStep, setWizardInitialStep] = useState<1 | 2>(1);
  const [shopConfig, setShopConfig] = useState<ShopConfigData>(DEFAULT_SHOP_CONFIG);

  useEffect(() => {
    void testConnection();
    void fetchShopConfig().then(setShopConfig);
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

  return (
    <ErrorBoundary>
      {view === 'catalog' && (
        <CatalogView
          shopConfig={shopConfig}
          selectedServiceIds={selectedServiceIds}
          onToggleService={handleToggleService}
          onStartBooking={handleStartBooking}
          onOpenAdmin={() => {
            setView('admin');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {view === 'booking' && (
        <BookingWizard
          shopConfig={shopConfig}
          selectedServiceIds={selectedServiceIds}
          initialStep={wizardInitialStep}
          onToggleService={handleToggleService}
          onExit={handleExitBooking}
        />
      )}

      {view === 'admin' && (
        <AdminPanel
          shopConfig={shopConfig}
          onConfigUpdated={setShopConfig}
          onBackToCatalog={() => {
            setView('catalog');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}
    </ErrorBoundary>
  );
}
