import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type InstallPlatform = 'android' | 'ios' | 'desktop';
export type InAppBrowserKind = 'instagram' | 'facebook' | 'whatsapp' | 'ios-non-safari' | null;

interface PWAStoreState {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  platform: InstallPlatform;
  isIOS: boolean;
  inAppBrowser: InAppBrowserKind;
}

const listeners = new Set<() => void>();
let initialized = false;

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function detectEnvironment(): {
  platform: InstallPlatform;
  isIOS: boolean;
  inAppBrowser: InAppBrowserKind;
} {
  if (typeof navigator === 'undefined') {
    return { platform: 'desktop', isIOS: false, inAppBrowser: null };
  }

  const ua = navigator.userAgent || '';
  const isIPadOSDesktopUA =
    navigator.platform === 'MacIntel' && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1;
  const isIOS = /iphone|ipad|ipod/i.test(ua) || isIPadOSDesktopUA;
  const isAndroid = /android/i.test(ua);
  const platform: InstallPlatform = isIOS ? 'ios' : isAndroid ? 'android' : 'desktop';

  let inAppBrowser: InAppBrowserKind = null;
  if (/instagram/i.test(ua)) {
    inAppBrowser = 'instagram';
  } else if (/fban|fbav|fb_iab|messenger/i.test(ua)) {
    inAppBrowser = 'facebook';
  } else if (/whatsapp/i.test(ua)) {
    inAppBrowser = 'whatsapp';
  } else if (isIOS && /crios|fxios|edgios|opios/i.test(ua)) {
    inAppBrowser = 'ios-non-safari';
  }

  return { platform, isIOS, inAppBrowser };
}

const initialEnv = detectEnvironment();

let storeState: PWAStoreState = {
  deferredPrompt: null,
  isInstalled: detectStandalone(),
  platform: initialEnv.platform,
  isIOS: initialEnv.isIOS,
  inAppBrowser: initialEnv.inAppBrowser,
};

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function initPWAInstallCapture(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const env = detectEnvironment();
  storeState = {
    ...storeState,
    isInstalled: detectStandalone(),
    platform: env.platform,
    isIOS: env.isIOS,
    inAppBrowser: env.inAppBrowser,
  };

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    storeState = {
      ...storeState,
      deferredPrompt: e as BeforeInstallPromptEvent,
    };
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    storeState = {
      ...storeState,
      isInstalled: true,
      deferredPrompt: null,
    };
    notifyListeners();
  });

  try {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onDisplayModeChange = (ev: MediaQueryListEvent) => {
      if (ev.matches !== storeState.isInstalled) {
        storeState = {
          ...storeState,
          isInstalled: ev.matches || detectStandalone(),
          deferredPrompt: ev.matches ? null : storeState.deferredPrompt,
        };
        notifyListeners();
      }
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onDisplayModeChange);
    }
  } catch {
    // Ignore media query listener errors on older browsers
  }
}

// Auto-initialize as soon as this module is loaded in browser environments
initPWAInstallCapture();

export function getAppDownloadUrl(): string {
  if (typeof window === 'undefined') return '/baixar';
  return `${window.location.origin}/baixar`;
}

export function usePWAInstall() {
  const [snapshot, setSnapshot] = useState<PWAStoreState>(() => storeState);

  useEffect(() => {
    initPWAInstallCapture();
    const sync = () => setSnapshot({ ...storeState });
    listeners.add(sync);
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    const promptEvent = storeState.deferredPrompt;
    if (!promptEvent) return false;
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        storeState = {
          ...storeState,
          isInstalled: true,
          deferredPrompt: null,
        };
        notifyListeners();
        return true;
      }
      // Some Chromium builds consume the prompt after dismissal
      storeState = {
        ...storeState,
        deferredPrompt: null,
      };
      notifyListeners();
      return false;
    } catch {
      return false;
    }
  };

  return {
    isInstallable: Boolean(snapshot.deferredPrompt),
    isInstalled: snapshot.isInstalled,
    isIOS: snapshot.isIOS,
    platform: snapshot.platform,
    inAppBrowser: snapshot.inAppBrowser,
    install,
  };
}
