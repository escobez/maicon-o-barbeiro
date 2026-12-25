import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import type { Express, NextFunction, Request, Response } from 'express';
import type { PushSubscription } from 'web-push';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof import('web-push');

export interface FirebasePushContext {
  projectId: string;
  firestoreDatabaseId: string;
}

export interface AuthedPushRequest extends Request {
  adminUser?: {
    uid: string;
    email: string;
    emailVerified: boolean;
  };
}

export interface ServerPushSettings {
  notifyBarberOnNewBooking: boolean;
  notifyBarberBeforeCut: boolean;
  notifyClientBeforeCut: boolean;
  notifyGeneralAnnouncements: boolean;
}

interface BarberPushDevice {
  id: string;
  adminEmail: string;
  deviceLabel: string;
  subscription: PushSubscription;
  createdAt: string;
}

interface ScheduledClientPushJob {
  bookingId: string;
  customerName: string;
  dateIso: string;
  startTime: string;
  leadMinutes: number;
  message: string;
  subscription: PushSubscription;
  createdAt: string;
  sentAt?: string;
}

interface ScheduledBarberPushJob {
  bookingId: string;
  customerName: string;
  dateIso: string;
  startTime: string;
  serviceNames: string[];
  leadMinutes: number;
  createdAt: string;
  sentAt?: string;
}

const ALLOWED_PUSH_EXACT_HOSTS = new Set([
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
  'notify.windows.com',
]);

const ALLOWED_PUSH_SUFFIXES = [
  '.push.apple.com',
  '.notify.windows.com',
  '.push.services.mozilla.com',
];

const VALID_LEAD_MINUTES = new Set([30, 60, 120, 1440]);
const BASE64URL_RE = /^[A-Za-z0-9_-]{16,240}={0,2}$/;
const DATE_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_RE = /^\d{2}:\d{2}$/;

function isAllowedPushHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (ALLOWED_PUSH_EXACT_HOSTS.has(lower)) return true;
  return ALLOWED_PUSH_SUFFIXES.some(
    (suffix) => lower.endsWith(suffix) && lower.length > suffix.length
  );
}

function validatePushSubscription(input: unknown): PushSubscription | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as {
    endpoint?: unknown;
    expirationTime?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
  };
  if (typeof raw.endpoint !== 'string' || raw.endpoint.length < 16 || raw.endpoint.length > 2048) {
    return null;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(raw.endpoint);
  } catch {
    return null;
  }

  if (
    parsedUrl.protocol !== 'https:' ||
    parsedUrl.username ||
    parsedUrl.password ||
    (parsedUrl.port && parsedUrl.port !== '443') ||
    !isAllowedPushHostname(parsedUrl.hostname)
  ) {
    return null;
  }

  if (!raw.keys || typeof raw.keys !== 'object') return null;
  if (
    typeof raw.keys.p256dh !== 'string' ||
    typeof raw.keys.auth !== 'string' ||
    !BASE64URL_RE.test(raw.keys.p256dh) ||
    !BASE64URL_RE.test(raw.keys.auth)
  ) {
    return null;
  }

  return {
    endpoint: parsedUrl.toString(),
    keys: {
      p256dh: raw.keys.p256dh,
      auth: raw.keys.auth,
    },
  };
}

function getBookingEpochMsSaoPaulo(dateIso: string, startTime: string): number {
  // Barbearia Maicon Douglas operates in São Paulo (BRT, permanently UTC-03:00 since 2019)
  return Date.parse(`${dateIso}T${startTime}:00-03:00`);
}

function formatBrDateShort(dateIso: string): string {
  const parts = dateIso.split('-');
  if (parts.length !== 3) return dateIso;
  return `${parts[2]}/${parts[1]}`;
}

function formatLeadShort(minutes: number): string {
  if (minutes >= 1440) return 'em 1 dia';
  if (minutes >= 60) {
    const h = Math.round(minutes / 60);
    return h === 1 ? 'em 1 hora' : `em ${h} horas`;
  }
  return `em ${Math.max(1, Math.round(minutes))} min`;
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

// Verify booking exists and is still active in Firestore /slots/{dateIso}_{startTime}
async function verifyBookingSlotActive(
  ctx: FirebasePushContext,
  dateIso: string,
  startTime: string,
  bookingId: string
): Promise<boolean> {
  const dbId = encodeURIComponent(ctx.firestoreDatabaseId || '(default)');
  const projectId = encodeURIComponent(ctx.projectId);
  const slotId = encodeURIComponent(`${dateIso}_${startTime.replace(':', '-')}`);
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/slots/${slotId}`;
  try {
    const resp = await fetch(url);
    if (!resp.ok) return false;
    const doc = (await resp.json()) as {
      fields?: {
        kind?: { stringValue?: string };
        bookingId?: { stringValue?: string };
      };
    };
    return (
      doc.fields?.kind?.stringValue === 'booking' &&
      doc.fields?.bookingId?.stringValue === bookingId
    );
  } catch {
    return false;
  }
}

export function registerWebPushRoutes(
  app: Express,
  firebaseCtx: FirebasePushContext,
  requireAdminAuth: (req: AuthedPushRequest, res: Response, next: NextFunction) => Promise<void>
): void {
  // Configure VAPID keys from env vars or fall back to ephemeral in-memory keys
  const envPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const rawSubject = (process.env.VAPID_SUBJECT || '').trim();
  const vapidSubject =
    rawSubject.startsWith('mailto:') || rawSubject.startsWith('https://')
      ? rawSubject
      : 'mailto:maiconfilhosamor@gmail.com';

  let vapidPublicKey = envPublic;
  let vapidPrivateKey = envPrivate;
  let usingEnvVapid = false;

  if (vapidPublicKey && vapidPrivateKey) {
    usingEnvVapid = true;
  } else {
    const generated = webpush.generateVAPIDKeys();
    vapidPublicKey = generated.publicKey;
    vapidPrivateKey = generated.privateKey;
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  // Server-side in-memory stores (private push keys never touch disk or public Firestore)
  const settings: ServerPushSettings = {
    notifyBarberOnNewBooking: true,
    notifyBarberBeforeCut: true,
    notifyClientBeforeCut: true,
    notifyGeneralAnnouncements: true,
  };

  const barberDevices = new Map<string, BarberPushDevice>(); // keyed by endpoint
  const generalSubscribers = new Map<
    string,
    { subscription: PushSubscription; createdAt: string }
  >(); // keyed by endpoint
  const clientJobs = new Map<string, ScheduledClientPushJob>(); // keyed by bookingId
  const barberJobs = new Map<string, ScheduledBarberPushJob>(); // keyed by bookingId
  const notifiedNewBookingIds = new Set<string>();
  const notifiedBookingChanges = new Set<string>();

  // Simple sliding-window IP rate limiter for public push routes
  const ipHits = new Map<string, number[]>();
  const checkPublicRateLimit = (req: Request, maxRequests = 25, windowMs = 15 * 60_000): boolean => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const recent = (ipHits.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      ipHits.set(ip, recent);
      return false;
    }
    recent.push(now);
    ipHits.set(ip, recent);
    if (ipHits.size > 1000) {
      ipHits.clear();
    }
    return true;
  };

  const sendPushToSubscription = async (
    subscription: PushSubscription,
    payload: { title: string; body: string; tag: string; url: string }
  ): Promise<{ ok: boolean; expired: boolean }> => {
    try {
      await webpush.sendNotification(subscription, JSON.stringify(payload), {
        TTL: 3600,
        urgency: 'high',
      });
      return { ok: true, expired: false };
    } catch (err: unknown) {
      const statusCode =
        typeof err === 'object' && err !== null && 'statusCode' in err
          ? Number((err as { statusCode?: unknown }).statusCode)
          : 0;
      const expired = statusCode === 404 || statusCode === 410;
      return { ok: false, expired };
    }
  };

  const broadcastToBarberDevices = async (payload: {
    title: string;
    body: string;
    tag: string;
    url: string;
  }): Promise<number> => {
    let delivered = 0;
    const entries = Array.from(barberDevices.entries());
    for (const [endpoint, device] of entries) {
      const result = await sendPushToSubscription(device.subscription, payload);
      if (result.ok) {
        delivered += 1;
      } else if (result.expired) {
        barberDevices.delete(endpoint);
      }
    }
    return delivered;
  };

  // ==================== PUBLIC ROUTES ====================

  // 1. Public VAPID key for browser PushManager.subscribe
  app.get('/api/push/vapid-public-key', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      publicKey: vapidPublicKey,
      usingEnvVapid,
      clientPushEnabled: settings.notifyClientBeforeCut,
      generalPushEnabled: settings.notifyGeneralAnnouncements,
    });
  });

  // 1B. Public: Subscribe browser to general barbershop announcements (promos, holiday hours, news)
  app.post('/api/push/subscribe-general', async (req: Request, res: Response) => {
    if (!checkPublicRateLimit(req, 20)) {
      res.status(429).json({ error: 'Muitas solicitações. Tente novamente em instantes.' });
      return;
    }

    if (!settings.notifyGeneralAnnouncements) {
      res.status(403).json({ error: 'Avisos gerais por push estão desativados no momento.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const subscription = validatePushSubscription(body.subscription);
    if (!subscription) {
      res.status(400).json({ error: 'Inscrição push inválida ou navegador não suportado.' });
      return;
    }

    if (!generalSubscribers.has(subscription.endpoint) && generalSubscribers.size >= 500) {
      const oldestKey = generalSubscribers.keys().next().value;
      if (oldestKey) generalSubscribers.delete(oldestKey);
    }

    const silent = body.silent === true;
    generalSubscribers.set(subscription.endpoint, {
      subscription,
      createdAt: new Date().toISOString(),
    });

    if (silent) {
      res.json({ ok: true, welcomeDelivered: false, silent: true });
      return;
    }

    const welcome = await sendPushToSubscription(subscription, {
      title: 'Avisos ativados — Barbearia Maicon Douglas',
      body: 'Você receberá avisos de promoções, horários especiais e comunicados direto na tela, mesmo com o site fechado.',
      tag: 'push-general-welcome',
      url: '/',
    });

    if (welcome.expired) {
      generalSubscribers.delete(subscription.endpoint);
      res.status(410).json({ error: 'Inscrição push expirada. Tente ativar novamente.' });
      return;
    }

    res.json({ ok: true, welcomeDelivered: welcome.ok });
  });

  // 1C. Public: Unsubscribe browser from general announcements
  app.post('/api/push/unsubscribe-general', (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
    if (endpoint) {
      generalSubscribers.delete(endpoint);
    }
    res.json({ ok: true });
  });

  // 2. Public: Notify barber immediately upon confirmed booking & schedule barber pre-cut reminder
  app.post('/api/push/notify-booking', async (req: Request, res: Response) => {
    if (!checkPublicRateLimit(req, 20)) {
      res.status(429).json({ error: 'Muitas solicitações. Tente novamente em instantes.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const bookingId = sanitizeText(body.bookingId, 120);
    const customerName = sanitizeText(body.customerName, 80);
    const dateIso = sanitizeText(body.dateIso, 10);
    const startTime = sanitizeText(body.startTime, 5);
    const rawLead = Number(body.leadMinutes);
    const leadMinutes = VALID_LEAD_MINUTES.has(rawLead) ? rawLead : 120;
    const serviceNames = Array.isArray(body.serviceNames)
      ? body.serviceNames
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .map((s) => s.trim().slice(0, 60))
          .slice(0, 8)
      : [];

    if (
      !bookingId ||
      !customerName ||
      !DATE_ISO_RE.test(dateIso) ||
      !TIME_HHMM_RE.test(startTime)
    ) {
      res.status(400).json({ error: 'Dados do agendamento inválidos.' });
      return;
    }

    if (notifiedNewBookingIds.has(bookingId)) {
      res.json({ ok: true, delivered: 0, duplicate: true });
      return;
    }

    // Confirm the booking genuinely exists in Firestore before waking barber devices
    const isRealBooking = await verifyBookingSlotActive(
      firebaseCtx,
      dateIso,
      startTime,
      bookingId
    );
    if (!isRealBooking) {
      res.status(400).json({ error: 'Agendamento não confirmado.' });
      return;
    }

    notifiedNewBookingIds.add(bookingId);
    if (notifiedNewBookingIds.size > 500) {
      const first = notifiedNewBookingIds.values().next().value;
      if (first) notifiedNewBookingIds.delete(first);
    }

    // Schedule barber pre-cut background reminder
    if (barberJobs.size < 250) {
      barberJobs.set(bookingId, {
        bookingId,
        customerName,
        dateIso,
        startTime,
        serviceNames,
        leadMinutes,
        createdAt: new Date().toISOString(),
      });
    }

    let delivered = 0;
    if (settings.notifyBarberOnNewBooking && barberDevices.size > 0) {
      const servicesText = serviceNames.length > 0 ? ` (${serviceNames.join(' + ')})` : '';
      delivered = await broadcastToBarberDevices({
        title: 'Novo agendamento recebido!',
        body: `${customerName} · ${formatBrDateShort(dateIso)} às ${startTime}${servicesText}`,
        tag: `push-new-booking-${bookingId}`,
        url: '/#admin',
      });
    }

    res.json({ ok: true, delivered });
  });

  // 2B. Public: Notify barber when customer self-cancels or reschedules, and sync queued push jobs
  app.post('/api/push/notify-booking-change', async (req: Request, res: Response) => {
    if (!checkPublicRateLimit(req, 20)) {
      res.status(429).json({ error: 'Muitas solicitações. Tente novamente em instantes.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const action = body.action === 'cancelled' || body.action === 'rescheduled' ? body.action : null;
    const bookingId = sanitizeText(body.bookingId, 120);
    const customerName = sanitizeText(body.customerName, 80);
    const oldDateIso = sanitizeText(body.oldDateIso, 10);
    const oldStartTime = sanitizeText(body.oldStartTime, 5);
    const newDateIso = sanitizeText(body.newDateIso, 10);
    const newStartTime = sanitizeText(body.newStartTime, 5);
    const rawLead = Number(body.leadMinutes);
    const leadMinutes = VALID_LEAD_MINUTES.has(rawLead) ? rawLead : 120;
    const serviceNames = Array.isArray(body.serviceNames)
      ? body.serviceNames
          .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          .map((s) => s.trim().slice(0, 60))
          .slice(0, 8)
      : [];

    if (
      !action ||
      !bookingId ||
      !customerName ||
      !DATE_ISO_RE.test(oldDateIso) ||
      !TIME_HHMM_RE.test(oldStartTime)
    ) {
      res.status(400).json({ error: 'Dados da alteração inválidos.' });
      return;
    }

    if (action === 'rescheduled' && (!DATE_ISO_RE.test(newDateIso) || !TIME_HHMM_RE.test(newStartTime))) {
      res.status(400).json({ error: 'Nova data ou horário inválidos.' });
      return;
    }

    const dedupeKey =
      action === 'cancelled'
        ? `cancel:${bookingId}`
        : `resched:${bookingId}:${newDateIso}_${newStartTime}`;
    if (notifiedBookingChanges.has(dedupeKey)) {
      res.json({ ok: true, delivered: 0, duplicate: true });
      return;
    }

    // Verify change against Firestore before waking barber devices
    if (action === 'cancelled') {
      const oldStillActive = await verifyBookingSlotActive(
        firebaseCtx,
        oldDateIso,
        oldStartTime,
        bookingId
      );
      if (oldStillActive) {
        res.status(400).json({ error: 'Cancelamento ainda não refletido na agenda.' });
        return;
      }
      clientJobs.delete(bookingId);
      barberJobs.delete(bookingId);
    } else {
      const newSlotActive = await verifyBookingSlotActive(
        firebaseCtx,
        newDateIso,
        newStartTime,
        bookingId
      );
      if (!newSlotActive) {
        res.status(400).json({ error: 'Remarcação ainda não confirmada na agenda.' });
        return;
      }
      // Update queued reminders to the new date/time
      const existingBarberJob = barberJobs.get(bookingId);
      barberJobs.set(bookingId, {
        bookingId,
        customerName,
        dateIso: newDateIso,
        startTime: newStartTime,
        serviceNames: serviceNames.length > 0 ? serviceNames : existingBarberJob?.serviceNames || [],
        leadMinutes,
        createdAt: new Date().toISOString(),
      });
      const existingClientJob = clientJobs.get(bookingId);
      if (existingClientJob) {
        clientJobs.set(bookingId, {
          ...existingClientJob,
          dateIso: newDateIso,
          startTime: newStartTime,
          sentAt: undefined,
        });
      }
    }

    notifiedBookingChanges.add(dedupeKey);
    if (notifiedBookingChanges.size > 500) {
      const first = notifiedBookingChanges.values().next().value;
      if (first) notifiedBookingChanges.delete(first);
    }

    let delivered = 0;
    if (settings.notifyBarberOnNewBooking && barberDevices.size > 0) {
      const servicesText = serviceNames.length > 0 ? ` (${serviceNames.join(' + ')})` : '';
      if (action === 'cancelled') {
        delivered = await broadcastToBarberDevices({
          title: 'Agendamento cancelado pelo cliente',
          body: `${customerName} liberou ${formatBrDateShort(oldDateIso)} às ${oldStartTime}${servicesText}`,
          tag: `push-cancel-booking-${bookingId}`,
          url: '/#admin',
        });
      } else {
        delivered = await broadcastToBarberDevices({
          title: 'Horário remarcado pelo cliente',
          body: `${customerName}: ${formatBrDateShort(oldDateIso)} ${oldStartTime} → ${formatBrDateShort(newDateIso)} às ${newStartTime}${servicesText}`,
          tag: `push-reschedule-booking-${bookingId}-${newDateIso}-${newStartTime}`,
          url: '/#admin',
        });
      }
    }

    res.json({ ok: true, delivered });
  });

  // 3. Public: Subscribe customer browser for background pre-appointment Web Push
  app.post('/api/push/client-subscribe', async (req: Request, res: Response) => {
    if (!checkPublicRateLimit(req, 20)) {
      res.status(429).json({ error: 'Muitas solicitações. Tente novamente em instantes.' });
      return;
    }

    if (!settings.notifyClientBeforeCut) {
      res.status(403).json({ error: 'Envio de push para clientes está desativado no momento.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const bookingId = sanitizeText(body.bookingId, 120);
    const customerName = sanitizeText(body.customerName, 80);
    const dateIso = sanitizeText(body.dateIso, 10);
    const startTime = sanitizeText(body.startTime, 5);
    const message = sanitizeText(body.message, 500);
    const rawLead = Number(body.leadMinutes);
    const leadMinutes = VALID_LEAD_MINUTES.has(rawLead) ? rawLead : 120;
    const subscription = validatePushSubscription(body.subscription);

    if (
      !bookingId ||
      !customerName ||
      !DATE_ISO_RE.test(dateIso) ||
      !TIME_HHMM_RE.test(startTime) ||
      !message ||
      !subscription
    ) {
      res.status(400).json({ error: 'Dados de inscrição push inválidos.' });
      return;
    }

    const isRealBooking = await verifyBookingSlotActive(
      firebaseCtx,
      dateIso,
      startTime,
      bookingId
    );
    if (!isRealBooking) {
      res.status(400).json({ error: 'Agendamento não encontrado ou já cancelado.' });
      return;
    }

    if (!clientJobs.has(bookingId) && clientJobs.size >= 250) {
      // Prune oldest sent or expired job if queue is full
      for (const [id, job] of clientJobs.entries()) {
        if (job.sentAt) {
          clientJobs.delete(id);
          break;
        }
      }
      if (clientJobs.size >= 250) {
        res.status(503).json({ error: 'Fila temporariamente cheia. Use a agenda do celular (.ics).' });
        return;
      }
    }

    clientJobs.set(bookingId, {
      bookingId,
      customerName,
      dateIso,
      startTime,
      leadMinutes,
      message,
      subscription,
      createdAt: new Date().toISOString(),
    });

    // Also include this device in general shop announcements if enabled
    if (settings.notifyGeneralAnnouncements) {
      if (!generalSubscribers.has(subscription.endpoint) && generalSubscribers.size >= 500) {
        const oldestKey = generalSubscribers.keys().next().value;
        if (oldestKey) generalSubscribers.delete(oldestKey);
      }
      generalSubscribers.set(subscription.endpoint, {
        subscription,
        createdAt: new Date().toISOString(),
      });
    }

    const silent = body.silent === true;
    if (silent) {
      res.json({ ok: true, confirmedPushDelivered: false, silent: true });
      return;
    }

    // Send an immediate confirmation push so the user verifies background push works right away
    const confirmResult = await sendPushToSubscription(subscription, {
      title: 'Lembrete ativado — Barbearia Maicon Douglas',
      body: `Tudo certo, ${customerName}! Avisaremos você ${formatLeadShort(leadMinutes)} do seu corte em ${formatBrDateShort(dateIso)} às ${startTime}, mesmo com o navegador fechado.`,
      tag: `push-client-confirm-${bookingId}`,
      url: '/',
    });

    if (confirmResult.expired) {
      clientJobs.delete(bookingId);
      res.status(410).json({ error: 'Inscrição push expirada. Tente ativar novamente.' });
      return;
    }

    res.json({ ok: true, confirmedPushDelivered: confirmResult.ok });
  });

  // ==================== ADMIN ROUTES (requireAdminAuth) ====================

  // 4. Admin: Get Web Push status, connected devices (sanitized), and settings
  app.get('/api/admin/push/status', requireAdminAuth, (req: AuthedPushRequest, res: Response) => {
    const endpoint = typeof req.query.endpoint === 'string' ? req.query.endpoint : '';
    const currentDeviceSubscribed = Boolean(endpoint && barberDevices.has(endpoint));
    const pendingClientReminders = Array.from(clientJobs.values()).filter((j) => !j.sentAt).length;
    const pendingBarberReminders = Array.from(barberJobs.values()).filter((j) => !j.sentAt).length;

    const devices = Array.from(barberDevices.values()).map((d) => ({
      id: d.id,
      adminEmail: d.adminEmail,
      deviceLabel: d.deviceLabel,
      createdAt: d.createdAt,
      isCurrent: Boolean(endpoint && d.subscription.endpoint === endpoint),
    }));

    res.json({
      settings,
      barberDevicesCount: barberDevices.size,
      generalSubscribersCount: generalSubscribers.size,
      pendingClientReminders,
      pendingBarberReminders,
      currentDeviceSubscribed,
      usingEnvVapid,
      devices,
    });
  });

  // 5. Admin: Register/update barber device for background Web Push
  app.post('/api/admin/push/subscribe', requireAdminAuth, async (req: AuthedPushRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const subscription = validatePushSubscription(body.subscription);
    if (!subscription) {
      res.status(400).json({ error: 'Inscrição push inválida ou navegador não suportado.' });
      return;
    }

    const deviceLabel = sanitizeText(body.deviceLabel, 60) || 'Aparelho do barbeiro';
    const adminEmail = req.adminUser?.email || 'admin';

    if (!barberDevices.has(subscription.endpoint) && barberDevices.size >= 15) {
      const oldestKey = barberDevices.keys().next().value;
      if (oldestKey) barberDevices.delete(oldestKey);
    }

    const existing = barberDevices.get(subscription.endpoint);
    const device: BarberPushDevice = {
      id: existing?.id || crypto.randomUUID(),
      adminEmail,
      deviceLabel,
      subscription,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };
    barberDevices.set(subscription.endpoint, device);

    const silent = body.silent === true;
    if (silent) {
      res.json({
        ok: true,
        deviceId: device.id,
        barberDevicesCount: barberDevices.size,
        welcomeDelivered: false,
        silent: true,
      });
      return;
    }

    const welcome = await sendPushToSubscription(subscription, {
      title: 'Push em segundo plano ativo!',
      body: 'Este aparelho agora recebe avisos de novos agendamentos e lembretes mesmo com o site fechado.',
      tag: 'push-barber-activated',
      url: '/#admin',
    });

    if (welcome.expired) {
      barberDevices.delete(subscription.endpoint);
      res.status(410).json({ error: 'Inscrição push expirou. Tente ativar novamente.' });
      return;
    }

    res.json({
      ok: true,
      deviceId: device.id,
      barberDevicesCount: barberDevices.size,
      welcomeDelivered: welcome.ok,
    });
  });

  // 6. Admin: Unregister a barber device (by endpoint or deviceId)
  app.post('/api/admin/push/unsubscribe', requireAdminAuth, (req: AuthedPushRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId : '';

    if (endpoint && barberDevices.has(endpoint)) {
      barberDevices.delete(endpoint);
    } else if (deviceId) {
      for (const [ep, dev] of barberDevices.entries()) {
        if (dev.id === deviceId) {
          barberDevices.delete(ep);
          break;
        }
      }
    }

    res.json({ ok: true, barberDevicesCount: barberDevices.size });
  });

  // 7. Admin: Update background push preferences
  app.patch('/api/admin/push/settings', requireAdminAuth, (req: AuthedPushRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    if (typeof body.notifyBarberOnNewBooking === 'boolean') {
      settings.notifyBarberOnNewBooking = body.notifyBarberOnNewBooking;
    }
    if (typeof body.notifyBarberBeforeCut === 'boolean') {
      settings.notifyBarberBeforeCut = body.notifyBarberBeforeCut;
    }
    if (typeof body.notifyClientBeforeCut === 'boolean') {
      settings.notifyClientBeforeCut = body.notifyClientBeforeCut;
    }
    if (typeof body.notifyGeneralAnnouncements === 'boolean') {
      settings.notifyGeneralAnnouncements = body.notifyGeneralAnnouncements;
    }
    res.json({ ok: true, settings });
  });

  // 7B. Admin: Broadcast a general announcement push notification to all subscribed clients
  app.post('/api/admin/push/broadcast', requireAdminAuth, async (req: AuthedPushRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const title = sanitizeText(body.title, 100) || 'Aviso — Barbearia Maicon Douglas';
    const message = sanitizeText(body.body, 400);
    const includeBarberDevices = body.includeBarberDevices === true;

    if (!message) {
      res.status(400).json({ error: 'Escreva a mensagem do aviso antes de enviar.' });
      return;
    }

    const targets = new Map<string, PushSubscription>();
    for (const [ep, entry] of generalSubscribers.entries()) {
      targets.set(ep, entry.subscription);
    }
    if (includeBarberDevices) {
      for (const [ep, dev] of barberDevices.entries()) {
        targets.set(ep, dev.subscription);
      }
    }

    if (targets.size === 0) {
      res.status(400).json({
        error:
          'Nenhum aparelho inscrito para receber avisos ainda. Peça aos clientes para clicarem em "Receber avisos" na vitrine ou ative "Incluir meus aparelhos" para testar.',
      });
      return;
    }

    const payload = {
      title,
      body: message,
      tag: `push-general-${Date.now()}`,
      url: '/',
    };

    let delivered = 0;
    let pruned = 0;
    for (const [ep, sub] of targets.entries()) {
      const result = await sendPushToSubscription(sub, payload);
      if (result.ok) {
        delivered += 1;
      } else if (result.expired) {
        generalSubscribers.delete(ep);
        barberDevices.delete(ep);
        pruned += 1;
      }
    }

    res.json({
      ok: delivered > 0,
      delivered,
      totalTargets: targets.size,
      pruned,
      generalSubscribersCount: generalSubscribers.size,
    });
  });

  // 8. Admin: Send a real background Web Push test notification
  app.post('/api/admin/push/test', requireAdminAuth, async (req: AuthedPushRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';

    const payload = {
      title: 'Teste de Push em Segundo Plano — Barbearia Maicon Douglas',
      body: 'Funcionando perfeitamente! Mesmo com o navegador fechado, seus alertas vão chegar assim.',
      tag: `push-barber-test-${Date.now()}`,
      url: '/#admin',
    };

    if (endpoint && barberDevices.has(endpoint)) {
      const device = barberDevices.get(endpoint)!;
      const result = await sendPushToSubscription(device.subscription, payload);
      if (result.expired) {
        barberDevices.delete(endpoint);
        res.status(410).json({ error: 'Inscrição push deste aparelho expirou. Ative novamente.' });
        return;
      }
      res.json({ ok: result.ok, delivered: result.ok ? 1 : 0 });
      return;
    }

    if (barberDevices.size === 0) {
      res.status(400).json({ error: 'Nenhum aparelho do barbeiro conectado ao push ainda.' });
      return;
    }

    const delivered = await broadcastToBarberDevices(payload);
    res.json({ ok: delivered > 0, delivered });
  });

  // ==================== BACKGROUND REMINDER SCHEDULER (every 30s) ====================
  const runDuePushReminders = async () => {
    const nowMs = Date.now();

    // 1. Client pre-appointment background pushes
    for (const [bookingId, job] of Array.from(clientJobs.entries())) {
      const bookingMs = getBookingEpochMsSaoPaulo(job.dateIso, job.startTime);
      if (Number.isNaN(bookingMs)) {
        clientJobs.delete(bookingId);
        continue;
      }
      const minutesUntil = (bookingMs - nowMs) / 60_000;

      // Clean up past appointments (> 2h ago)
      if (minutesUntil < -120) {
        clientJobs.delete(bookingId);
        continue;
      }

      if (job.sentAt || !settings.notifyClientBeforeCut) continue;

      if (minutesUntil <= job.leadMinutes && minutesUntil >= -15) {
        job.sentAt = new Date().toISOString();
        const stillActive = await verifyBookingSlotActive(
          firebaseCtx,
          job.dateIso,
          job.startTime,
          bookingId
        );
        if (!stillActive) {
          clientJobs.delete(bookingId);
          continue;
        }

        const title =
          minutesUntil > 1
            ? `Lembrete do seu corte (${formatLeadShort(minutesUntil)})`
            : `Seu horário às ${job.startTime} está chegando!`;

        const result = await sendPushToSubscription(job.subscription, {
          title,
          body: job.message,
          tag: `push-client-reminder-${bookingId}`,
          url: '/',
        });

        if (result.expired) {
          clientJobs.delete(bookingId);
        }
      }
    }

    // 2. Barber pre-appointment background pushes
    for (const [bookingId, job] of Array.from(barberJobs.entries())) {
      const bookingMs = getBookingEpochMsSaoPaulo(job.dateIso, job.startTime);
      if (Number.isNaN(bookingMs)) {
        barberJobs.delete(bookingId);
        continue;
      }
      const minutesUntil = (bookingMs - nowMs) / 60_000;

      if (minutesUntil < -120) {
        barberJobs.delete(bookingId);
        continue;
      }

      if (job.sentAt || !settings.notifyBarberBeforeCut || barberDevices.size === 0) continue;

      if (minutesUntil <= job.leadMinutes && minutesUntil >= -5) {
        job.sentAt = new Date().toISOString();
        const stillActive = await verifyBookingSlotActive(
          firebaseCtx,
          job.dateIso,
          job.startTime,
          bookingId
        );
        if (!stillActive) {
          barberJobs.delete(bookingId);
          continue;
        }

        const servicesText =
          job.serviceNames.length > 0 ? ` · ${job.serviceNames.join(' + ')}` : '';
        await broadcastToBarberDevices({
          title: `Próximo corte ${formatLeadShort(Math.max(1, minutesUntil))}`,
          body: `${job.customerName} às ${job.startTime}${servicesText}`,
          tag: `push-barber-reminder-${bookingId}`,
          url: '/#admin',
        });
      }
    }
  };

  const timer = setInterval(() => {
    void runDuePushReminders();
  }, 30_000);
  timer.unref();
}
