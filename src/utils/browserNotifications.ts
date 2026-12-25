import { getMinutesUntilBooking, type ReminderLeadMinutes } from './scheduling';

export type BrowserNotifPermission = NotificationPermission | 'unsupported';

export interface BrowserNotificationState {
  supported: boolean;
  pushSupported: boolean;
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

export interface AdminPushSettings {
  notifyBarberOnNewBooking: boolean;
  notifyBarberBeforeCut: boolean;
  notifyClientBeforeCut: boolean;
  notifyGeneralAnnouncements: boolean;
}

export interface AdminPushDeviceSummary {
  id: string;
  adminEmail: string;
  deviceLabel: string;
  createdAt: string;
  isCurrent: boolean;
}

export interface AdminPushStatusResponse {
  settings: AdminPushSettings;
  barberDevicesCount: number;
  generalSubscribersCount: number;
  pendingClientReminders: number;
  pendingBarberReminders: number;
  currentDeviceSubscribed: boolean;
  usingEnvVapid: boolean;
  devices: AdminPushDeviceSummary[];
}

const CLIENT_REMINDERS_KEY = 'bmd_client_browser_reminders_v1';
const GENERAL_PUSH_FLAG_KEY = 'bmd_general_push_subscribed_v1';
const CLIENT_PUSH_ENABLED_KEY = 'bmd_client_push_enabled_v1';
const BARBER_PUSH_OPTED_OUT_KEY = 'bmd_barber_push_opted_out_v1';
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

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Navegador';
  const ua = navigator.userAgent;
  const os = /iphone|ipad|ipod/i.test(ua)
    ? 'iPhone / iPad'
    : /android/i.test(ua)
    ? 'Android'
    : /mac os x/i.test(ua)
    ? 'Mac'
    : /windows/i.test(ua)
    ? 'Windows'
    : 'Linux';
  const browser = /edg\//i.test(ua)
    ? 'Edge'
    : /chrome|crios/i.test(ua)
    ? 'Chrome'
    : /firefox|fxios/i.test(ua)
    ? 'Firefox'
    : /safari/i.test(ua)
    ? 'Safari'
    : 'Navegador';
  return `${os} · ${browser}`;
}

export function getBrowserNotificationState(): BrowserNotificationState {
  const isIOS = detectIOS();
  const isStandalone = detectStandalone();
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const pushSupported =
    supported &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window;
  const permission: BrowserNotifPermission = supported
    ? Notification.permission
    : 'unsupported';

  return {
    supported,
    pushSupported,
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

// ==================== WEB PUSH (BACKGROUND NOTIFICATIONS) ====================

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function uint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export async function getExistingPushEndpoint(): Promise<string> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return '';
  }
  try {
    const reg =
      (await registerNotificationServiceWorker()) ??
      (await navigator.serviceWorker.getRegistration());
    if (!reg) return '';
    const sub = await reg.pushManager.getSubscription();
    return sub?.endpoint ?? '';
  } catch {
    return '';
  }
}

async function ensurePushSubscription(): Promise<{
  subscription: PushSubscriptionJSON;
  usingEnvVapid: boolean;
  clientPushEnabled: boolean;
  generalPushEnabled: boolean;
}> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    throw new Error('Web Push não suportado neste navegador.');
  }

  const keyResp = await fetch('/api/push/vapid-public-key', { cache: 'no-store' });
  if (!keyResp.ok) {
    throw new Error('Não foi possível obter a chave de push do servidor.');
  }
  const { publicKey, usingEnvVapid, clientPushEnabled, generalPushEnabled } =
    (await keyResp.json()) as {
      publicKey: string;
      usingEnvVapid: boolean;
      clientPushEnabled: boolean;
      generalPushEnabled?: boolean;
    };
  if (!publicKey) {
    throw new Error('Chave pública Web Push indisponível.');
  }

  await registerNotificationServiceWorker();
  const registration = await navigator.serviceWorker.ready;
  const expectedKey = urlBase64ToUint8Array(publicKey);

  let subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    const existingKeyBuf = subscription.options?.applicationServerKey;
    if (existingKeyBuf) {
      const existingKey = new Uint8Array(existingKeyBuf);
      if (!uint8ArraysEqual(existingKey, expectedKey)) {
        await subscription.unsubscribe().catch(() => false);
        subscription = null;
      }
    }
  }

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: expectedKey,
    });
  }

  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('Inscrição push incompleta retornada pelo navegador.');
  }

  return {
    subscription: json,
    usingEnvVapid: Boolean(usingEnvVapid),
    clientPushEnabled: clientPushEnabled !== false,
    generalPushEnabled: generalPushEnabled !== false,
  };
}

export function isGeneralPushLocallySubscribed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.localStorage.getItem(GENERAL_PUSH_FLAG_KEY) === '1' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    );
  } catch {
    return false;
  }
}

export async function subscribeGeneralAnnouncementsPush(options?: {
  silent?: boolean;
}): Promise<{
  ok: boolean;
  state: BrowserNotificationState;
  feedback: string;
}> {
  const silent = options?.silent === true;
  const nextState = silent
    ? getBrowserNotificationState()
    : await requestBrowserNotificationPermission();
  if (!nextState.supported) {
    return {
      ok: false,
      state: nextState,
      feedback: nextState.needsIosInstall
        ? 'No iPhone, toque em Compartilhar → Adicionar à Tela de Início e abra pelo ícone para receber avisos na tela.'
        : 'Este navegador não suporta notificações.',
    };
  }
  if (nextState.permission !== 'granted') {
    return {
      ok: false,
      state: nextState,
      feedback:
        'Notificações bloqueadas no navegador. Libere no cadeado da barra de endereço.',
    };
  }

  try {
    const { subscription, generalPushEnabled } = await ensurePushSubscription();
    if (!generalPushEnabled) {
      return {
        ok: false,
        state: nextState,
        feedback: 'Os avisos gerais por push estão pausados pela barbearia no momento.',
      };
    }
    const resp = await fetch('/api/push/subscribe-general', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription, silent }),
    });
    if (!resp.ok) {
      const errData = (await resp.json().catch(() => ({}))) as { error?: string };
      return {
        ok: false,
        state: nextState,
        feedback: errData.error || 'Não foi possível ativar os avisos neste navegador.',
      };
    }
    try {
      window.localStorage.setItem(GENERAL_PUSH_FLAG_KEY, '1');
    } catch {
      // Ignore storage error
    }
    return {
      ok: true,
      state: nextState,
      feedback:
        'Avisos ativados! Você receberá promoções e horários especiais mesmo com o site fechado.',
    };
  } catch {
    return {
      ok: false,
      state: nextState,
      feedback: 'Não foi possível ativar push em segundo plano neste navegador.',
    };
  }
}

export async function unsubscribeGeneralAnnouncementsPush(): Promise<boolean> {
  try {
    const endpoint = await getExistingPushEndpoint();
    if (endpoint) {
      await fetch('/api/push/unsubscribe-general', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint }),
      });
    }
    try {
      window.localStorage.removeItem(GENERAL_PUSH_FLAG_KEY);
    } catch {
      // Ignore storage error
    }
    return true;
  } catch {
    return false;
  }
}

// Public: wake up subscribed barber devices when a new booking is created
export async function notifyServerNewBooking(params: {
  bookingId: string;
  customerName: string;
  dateIso: string;
  startTime: string;
  serviceNames: string[];
  leadMinutes: ReminderLeadMinutes;
}): Promise<void> {
  try {
    await fetch('/api/push/notify-booking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch {
    // Non-blocking: booking is already safely stored in Firestore
  }
}

// Public: notify barber devices when a customer self-cancels or reschedules
export async function notifyServerBookingChange(params: {
  action: 'cancelled' | 'rescheduled';
  bookingId: string;
  customerName: string;
  oldDateIso: string;
  oldStartTime: string;
  newDateIso?: string;
  newStartTime?: string;
  serviceNames: string[];
  leadMinutes?: ReminderLeadMinutes;
}): Promise<void> {
  try {
    await fetch('/api/push/notify-booking-change', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch {
    // Non-blocking: booking change is already committed in Firestore
  }
}

// Public: silently reconnect client push subscriptions & upcoming booking reminders after server restart
export async function silentReconnectClientPush(): Promise<void> {
  const state = getBrowserNotificationState();
  if (!state.pushSupported || state.permission !== 'granted') return;

  const generalOptIn = isGeneralPushLocallySubscribed();
  let clientOptIn = false;
  try {
    clientOptIn = window.localStorage.getItem(CLIENT_PUSH_ENABLED_KEY) === '1';
  } catch {
    clientOptIn = false;
  }

  const upcomingReminders = clientOptIn
    ? pruneExpiredClientReminders().filter(
        (r) => !r.notifiedAt && getMinutesUntilBooking(r.dateIso, r.startTime) > 0
      )
    : [];

  if (!generalOptIn && upcomingReminders.length === 0) return;

  try {
    const { subscription, generalPushEnabled, clientPushEnabled } = await ensurePushSubscription();

    if (generalOptIn && generalPushEnabled) {
      await fetch('/api/push/subscribe-general', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription, silent: true }),
      }).catch(() => undefined);
    }

    if (clientPushEnabled && upcomingReminders.length > 0) {
      for (const rem of upcomingReminders.slice(0, 5)) {
        await fetch('/api/push/client-subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bookingId: rem.bookingId,
            customerName: rem.customerName,
            dateIso: rem.dateIso,
            startTime: rem.startTime,
            leadMinutes: rem.leadMinutes,
            message: rem.message,
            subscription,
            silent: true,
          }),
        }).catch(() => undefined);
      }
    }
  } catch {
    // Silent best-effort reconnect
  }
}

// Public: subscribe client device for real background Web Push reminder before haircut
export async function subscribeClientBookingBackgroundPush(params: {
  bookingId: string;
  customerName: string;
  dateIso: string;
  startTime: string;
  leadMinutes: ReminderLeadMinutes;
  message: string;
  silent?: boolean;
}): Promise<{
  ok: boolean;
  mode: 'push' | 'local' | 'denied' | 'unsupported';
  state: BrowserNotificationState;
  feedback: string;
}> {
  const silent = params.silent === true;
  const nextState = silent
    ? getBrowserNotificationState()
    : await requestBrowserNotificationPermission();
  if (!nextState.supported) {
    return {
      ok: false,
      mode: 'unsupported',
      state: nextState,
      feedback: nextState.needsIosInstall
        ? 'No iPhone, adicione o site à Tela de Início para receber notificações.'
        : 'Este navegador não suporta notificações.',
    };
  }
  if (nextState.permission !== 'granted') {
    return {
      ok: false,
      mode: 'denied',
      state: nextState,
      feedback:
        'Permissão bloqueada no navegador. Libere no cadeado da barra de endereço ou salve na Agenda do celular abaixo.',
    };
  }

  if (nextState.pushSupported) {
    try {
      const { subscription, clientPushEnabled } = await ensurePushSubscription();
      if (clientPushEnabled) {
        const resp = await fetch('/api/push/client-subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...params,
            subscription,
            silent,
          }),
        });
        if (resp.ok) {
          try {
            window.localStorage.setItem(CLIENT_PUSH_ENABLED_KEY, '1');
          } catch {
            // Ignore storage error
          }
          return {
            ok: true,
            mode: 'push',
            state: nextState,
            feedback:
              'Push em segundo plano ativado! Você receberá o lembrete mesmo com o navegador fechado.',
          };
        }
      }
    } catch {
      // Fall back gracefully to local browser notification if PushManager is restricted (e.g. inside iframe)
    }
  }

  await showBrowserNotification({
    title: 'Lembrete ativado — Barbearia Maicon Douglas',
    body: params.message,
    tag: `client-optin-${params.bookingId}`,
    url: '/',
  });

  return {
    ok: true,
    mode: 'local',
    state: nextState,
    feedback:
      'Notificação do navegador ativada (salve também na Agenda do celular para garantir com o navegador fechado).',
  };
}

// ==================== ADMIN WEB PUSH API ====================

export async function fetchAdminPushStatus(
  idToken: string
): Promise<AdminPushStatusResponse | null> {
  try {
    const endpoint = await getExistingPushEndpoint();
    const query = endpoint ? `?endpoint=${encodeURIComponent(endpoint)}` : '';
    const resp = await fetch(`/api/admin/push/status${query}`, {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store',
    });
    if (!resp.ok) return null;
    return (await resp.json()) as AdminPushStatusResponse;
  } catch {
    return null;
  }
}

export function isBarberPushOptedOut(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(BARBER_PUSH_OPTED_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

export async function subscribeAdminBackgroundPush(
  idToken: string,
  options?: { silent?: boolean }
): Promise<{ ok: boolean; error?: string; state: BrowserNotificationState }> {
  const silent = options?.silent === true;
  const state = silent
    ? getBrowserNotificationState()
    : await requestBrowserNotificationPermission();
  if (!state.supported) {
    return {
      ok: false,
      state,
      error: state.needsIosInstall
        ? 'No iPhone, toque em Compartilhar → Adicionar à Tela de Início e abra pelo ícone para ativar push.'
        : 'Este navegador não suporta notificações.',
    };
  }
  if (state.permission !== 'granted') {
    return {
      ok: false,
      state,
      error:
        'Permissão bloqueada pelo navegador. Libere as notificações no cadeado da barra de endereço.',
    };
  }
  if (silent && isBarberPushOptedOut()) {
    return { ok: false, state };
  }

  try {
    const { subscription } = await ensurePushSubscription();
    const resp = await fetch('/api/admin/push/subscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        subscription,
        deviceLabel: getDeviceLabel(),
        silent,
      }),
    });
    if (!resp.ok) {
      const data = (await resp.json().catch(() => ({}))) as { error?: string };
      return {
        ok: false,
        state,
        error: data.error || 'Não foi possível registrar este aparelho no servidor de push.',
      };
    }
    if (!silent) {
      try {
        window.localStorage.removeItem(BARBER_PUSH_OPTED_OUT_KEY);
      } catch {
        // Ignore storage error
      }
    }
    return { ok: true, state };
  } catch (err) {
    return {
      ok: false,
      state,
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível ativar o push em segundo plano neste navegador.',
    };
  }
}

export async function unsubscribeAdminBackgroundPush(
  idToken: string,
  deviceId?: string
): Promise<boolean> {
  try {
    const endpoint = deviceId ? '' : await getExistingPushEndpoint();
    if (!deviceId) {
      try {
        window.localStorage.setItem(BARBER_PUSH_OPTED_OUT_KEY, '1');
      } catch {
        // Ignore storage error
      }
      if ('serviceWorker' in navigator && 'PushManager' in window) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (sub) {
          await sub.unsubscribe().catch(() => false);
        }
      }
    }
    const resp = await fetch('/api/admin/push/unsubscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(deviceId ? { deviceId } : { endpoint }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function updateAdminPushSettings(
  idToken: string,
  patch: Partial<AdminPushSettings>
): Promise<AdminPushSettings | null> {
  try {
    const resp = await fetch('/api/admin/push/settings', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(patch),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { settings?: AdminPushSettings };
    return data.settings ?? null;
  } catch {
    return null;
  }
}

export async function sendAdminBroadcastPush(
  idToken: string,
  payload: { title: string; body: string; includeBarberDevices?: boolean }
): Promise<{
  ok: boolean;
  delivered: number;
  totalTargets: number;
  error?: string;
}> {
  try {
    const resp = await fetch('/api/admin/push/broadcast', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      delivered?: number;
      totalTargets?: number;
      error?: string;
    };
    return {
      ok: resp.ok && Boolean(data.ok),
      delivered: Number(data.delivered || 0),
      totalTargets: Number(data.totalTargets || 0),
      error: data.error,
    };
  } catch {
    return {
      ok: false,
      delivered: 0,
      totalTargets: 0,
      error: 'Erro de rede ao enviar aviso push.',
    };
  }
}

export async function sendAdminBackgroundPushTest(
  idToken: string
): Promise<{ ok: boolean; delivered: number; error?: string }> {
  try {
    const endpoint = await getExistingPushEndpoint();
    const resp = await fetch('/api/admin/push/test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ endpoint }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      delivered?: number;
      error?: string;
    };
    return {
      ok: resp.ok && Boolean(data.ok),
      delivered: Number(data.delivered || 0),
      error: data.error,
    };
  } catch {
    return { ok: false, delivered: 0, error: 'Erro de rede ao testar push.' };
  }
}

// ==================== CLIENT LOCAL REMINDER FALLBACK STORE ====================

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
