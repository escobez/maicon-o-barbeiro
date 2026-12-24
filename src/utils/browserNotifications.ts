import { getMinutesUntilBooking, type ReminderLeadMinutes } from './scheduling';

export type BrowserNotifPermission = NotificationPermission | 'unsupported';

export interface BrowserNotificationState {
  supported: boolean;
  permission: BrowserNotifPermission;
  isIOS: boolean;
  isStandalone: boolean;
  needsIosInstall: boolean;
}

export interface BrowserNotificationPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}

export interface ClientBrowserReminder {
  bookingId: string;
  customerName: string;
  dateIso: string;
  startTime: string;
  serviceNames: string[];
  leadMinutes: ReminderLeadMinutes;
  message: string;
  createdAt: string;
  notifiedAt?: string;
}

const CLIENT_REMINDERS_KEY = 'bmd_client_browser_reminders_v1';
let swRegisterPromise: Promise<ServiceWorkerRegistration | null> | null = null;

function detectIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function getBrowserNotificationState(): BrowserNotificationState {
  const isIOS = detectIOS();
  const isStandalone = detectStandalone();
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const permission: BrowserNotifPermission = supported
    ? Notification.permission
    : 'unsupported';

  return {
    supported,
    permission,
    isIOS,
    isStandalone,
    needsIosInstall: isIOS && !isStandalone && !supported,
  };
}

export function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve(null);
  }
  if (!swRegisterPromise) {
    swRegisterPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .catch(() => null);
  }
  return swRegisterPromise;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationState> {
  void registerNotificationServiceWorker();
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return getBrowserNotificationState();
  }
  try {
    await Notification.requestPermission();
  } catch {
    // Ignore permission prompt failures in restricted embedded frames
  }
  return getBrowserNotificationState();
}

export async function showBrowserNotification(
  payload: BrowserNotificationPayload
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  const options: NotificationOptions = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag,
    data: { url: payload.url || '/' },
  };

  // Prefer ServiceWorkerRegistration.showNotification (required on Android Chrome & iOS PWA)
  if ('serviceWorker' in navigator) {
    try {
      const registration =
        (await registerNotificationServiceWorker()) ??
        (await navigator.serviceWorker.getRegistration());
      if (registration && typeof registration.showNotification === 'function') {
        await registration.showNotification(payload.title, options);
        return true;
      }
    } catch {
      // Fall through to standard Notification constructor on desktop
    }
  }

  try {
    const notif = new Notification(payload.title, options);
    notif.onclick = () => {
      window.focus();
      if (payload.url && payload.url.startsWith('#')) {
        window.location.hash = payload.url;
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

export function getClientBrowserReminders(): ClientBrowserReminder[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CLIENT_REMINDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ClientBrowserReminder =>
        item &&
        typeof item === 'object' &&
        typeof item.bookingId === 'string' &&
        typeof item.dateIso === 'string' &&
        typeof item.startTime === 'string'
    );
  } catch {
    return [];
  }
}

function writeClientBrowserReminders(items: ClientBrowserReminder[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CLIENT_REMINDERS_KEY, JSON.stringify(items.slice(0, 20)));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function saveClientBrowserReminder(reminder: ClientBrowserReminder): ClientBrowserReminder[] {
  const existing = pruneExpiredClientReminders().filter(
    (item) => item.bookingId !== reminder.bookingId
  );
  const next = [...existing, reminder].sort((a, b) =>
    `${a.dateIso}_${a.startTime}`.localeCompare(`${b.dateIso}_${b.startTime}`)
  );
  writeClientBrowserReminders(next);
  return next;
}

export function markClientReminderNotified(bookingId: string): ClientBrowserReminder[] {
  const nowIso = new Date().toISOString();
  const next = getClientBrowserReminders().map((item) =>
    item.bookingId === bookingId ? { ...item, notifiedAt: nowIso } : item
  );
  writeClientBrowserReminders(next);
  return next;
}

export function removeClientBrowserReminder(bookingId: string): ClientBrowserReminder[] {
  const next = getClientBrowserReminders().filter((item) => item.bookingId !== bookingId);
  writeClientBrowserReminders(next);
  return next;
}

export function pruneExpiredClientReminders(now = new Date()): ClientBrowserReminder[] {
  const active = getClientBrowserReminders().filter(
    (item) => getMinutesUntilBooking(item.dateIso, item.startTime, now) >= -180
  );
  writeClientBrowserReminders(active);
  return active;
}
