import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Ban,
  BarChart3,
  Bell,
  BellOff,
  BellRing,
  Calendar,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  MessageCircle,
  Plus,
  Save,
  Scissors,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Store,
  Trash2,
  Unlock,
  UserPlus,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import { db } from '../firebase';
import { auth, googleProvider } from '../firebaseAuth';
import {
  formatCurrency,
  formatDuration,
  isTrustedBootstrappedAdminEmail,
  TRUSTED_ADMIN_EMAILS,
  type BarbershopService,
  type MonthlyPlan,
  type ShopProfileData,
} from '../data/catalog';
import {
  addAuthorizedAdminEmail,
  blockEntireDay,
  blockTimeSlot,
  fetchAuthorizedAdminEmails,
  markBookingReminderSent,
  removeAuthorizedAdminEmail,
  saveShopConfig,
  subscribeAllAdminBookings,
  subscribePlansCatalog,
  subscribeServicesCatalog,
  subscribeSlotsForDate,
  unblockAllBlockedForDate,
  unblockTimeSlot,
  updateBookingStatus,
  type AdminEmailRecord,
  type BookingRecord,
  type BookingStatus,
  type SlotRecord,
} from '../services/firestoreService';
import {
  buildClientReminderWhatsAppUrl,
  buildClientWhatsAppUrl,
  buildReminderMessage,
  DEFAULT_REMINDER_TEMPLATE,
  expandDateRangeIso,
  formatDateLongPt,
  formatTimeRemainingPt,
  getAllDayTimeSlots,
  getEffectiveScheduleForDate,
  getMinutesUntilBooking,
  getReminderLeadLabel,
  makeSlotId,
  MIN_CANCEL_HOURS_OPTIONS,
  normalizeMinCancelHours,
  normalizeReminderLeadMinutes,
  parseIsoDate,
  REMINDER_LEAD_OPTIONS,
  timeToMinutes,
  toIsoDate,
  WEEKDAY_NAMES_SHORT,
  type DateScheduleOverride,
  type MinCancelHours,
  type ReminderLeadMinutes,
  type ShopConfigData,
} from '../utils/scheduling';
import {
  fetchAdminPushStatus,
  getBrowserNotificationState,
  isBarberPushOptedOut,
  requestBrowserNotificationPermission,
  sendAdminBackgroundPushTest,
  sendAdminBroadcastPush,
  showBrowserNotification,
  subscribeAdminBackgroundPush,
  unsubscribeAdminBackgroundPush,
  updateAdminPushSettings,
  type AdminPushSettings,
  type AdminPushStatusResponse,
  type BrowserNotificationState,
} from '../utils/browserNotifications';
import { computeQuickTripleSummary } from '../utils/financialMetrics';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { AdminAppShareCard } from './AdminAppShareCard';
import { AdminCatalogManager } from './AdminCatalogManager';
import { AdminFinancialDashboard } from './AdminFinancialDashboard';
import { AdminPhotoManager } from './AdminPhotoManager';
import { AdminSiteCustomizer } from './AdminSiteCustomizer';

interface AdminPanelProps {
  shopProfile: ShopProfileData;
  shopConfig: ShopConfigData;
  services: BarbershopService[];
  plans: MonthlyPlan[];
  onProfileUpdated: (next: ShopProfileData) => void;
  onConfigUpdated: (next: ShopConfigData) => void;
  onServicesUpdated: (next: BarbershopService[]) => void;
  onPlansUpdated: (next: MonthlyPlan[]) => void;
  onBackToCatalog: () => void;
}

type AdminTab =
  | 'agenda'
  | 'financeiro'
  | 'bloqueios'
  | 'personalizar'
  | 'fotos'
  | 'catalogo'
  | 'loja'
  | 'config';
type AgendaScope = 'upcoming' | 'all' | 'day';

function formatShortBrDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

function getRelativeDayPrefix(isoDate: string, todayIso: string, tomorrowIso: string): string {
  if (isoDate === todayIso) return 'Hoje · ';
  if (isoDate === tomorrowIso) return 'Amanhã · ';
  return '';
}

const STATUS_META: Record<
  BookingStatus,
  { label: string; textClass: string; bgClass: string }
> = {
  confirmed: {
    label: 'Confirmado',
    textClass: 'text-blue-700',
    bgClass: 'bg-blue-50 border-blue-200',
  },
  completed: {
    label: 'Concluído',
    textClass: 'text-emerald-700',
    bgClass: 'bg-emerald-50 border-emerald-200',
  },
  cancelled: {
    label: 'Cancelado',
    textClass: 'text-red-700',
    bgClass: 'bg-red-50 border-red-200',
  },
  no_show: {
    label: 'Faltou',
    textClass: 'text-amber-700',
    bgClass: 'bg-amber-50 border-amber-200',
  },
};

function playBookingChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [659.25, 880]; // E5 -> A5 gentle notification chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.3);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 650);
  } catch {
    // Browser autoplay policies may block audio before user gesture
  }
}

export function AdminPanel({
  shopProfile,
  shopConfig,
  services,
  plans,
  onProfileUpdated,
  onConfigUpdated,
  onServicesUpdated,
  onPlansUpdated,
  onBackToCatalog,
}: AdminPanelProps) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeTab, setActiveTab] = useState<AdminTab>('agenda');
  const [agendaScope, setAgendaScope] = useState<AgendaScope>('upcoming');
  const [selectedDate, setSelectedDate] = useState<string>(() => toIsoDate(new Date()));
  const [allBookings, setAllBookings] = useState<BookingRecord[]>([]);
  const [slots, setSlots] = useState<SlotRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string>('');
  const [blockReason, setBlockReason] = useState<string>('Almoço / Indisponível');

  // Config editor draft
  const [draftConfig, setDraftConfig] = useState<ShopConfigData>(shopConfig);
  const [savingConfig, setSavingConfig] = useState(false);

  // Special date schedule overrides form
  const [overrideStartDate, setOverrideStartDate] = useState<string>(() => toIsoDate(new Date()));
  const [overrideEndDate, setOverrideEndDate] = useState<string>('');
  const [overrideIsOpen, setOverrideIsOpen] = useState<boolean>(true);
  const [overrideOpenHour, setOverrideOpenHour] = useState<string>('05:30');
  const [overrideCloseHour, setOverrideCloseHour] = useState<string>(
    () => shopConfig.closeHour || '20:00'
  );
  const [overrideLabel, setOverrideLabel] = useState<string>('');
  const [savingOverride, setSavingOverride] = useState<boolean>(false);

  // Authorized Admin Emails state
  const [adminEmails, setAdminEmails] = useState<AdminEmailRecord[]>([]);
  const [loadingEmails, setLoadingEmails] = useState(false);
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [savingAdminEmail, setSavingAdminEmail] = useState(false);

  // Full admin catalog (includes hidden services/plans without racing App.tsx's public active-only listener)
  const [adminServices, setAdminServices] = useState<BarbershopService[]>(services);
  const [adminPlans, setAdminPlans] = useState<MonthlyPlan[]>(plans);

  // Track known booking IDs to play a subtle chime only when a new booking arrives live
  const knownBookingIdsRef = useRef<Set<string> | null>(null);
  const soundAlertsRef = useRef<boolean>(shopConfig.soundAlerts !== false);
  const toastTimerRef = useRef<number | null>(null);

  // Pre-appointment reminder monitor state (local 30s tick, zero extra Firestore reads)
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [reminderModal, setReminderModal] = useState<{
    booking: BookingRecord;
    message: string;
  } | null>(null);
  const notifiedPreAlertIdsRef = useRef<Set<string>>(new Set());
  const [browserNotifState, setBrowserNotifState] = useState<BrowserNotificationState>(() =>
    getBrowserNotificationState()
  );
  const [pushStatus, setPushStatus] = useState<AdminPushStatusResponse | null>(null);
  const [pushBusy, setPushBusy] = useState<boolean>(false);
  const [broadcastTitle, setBroadcastTitle] = useState<string>('');
  const [broadcastBody, setBroadcastBody] = useState<string>('');
  const [broadcastIncludeBarber, setBroadcastIncludeBarber] = useState<boolean>(true);
  const [sendingBroadcast, setSendingBroadcast] = useState<boolean>(false);
  const { isInstallable, isInstalled, install: triggerPwaInstall } = usePWAInstall();

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!authReady || !isAdminUser) return;
    const timer = window.setInterval(() => {
      setNowTick(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [authReady, isAdminUser]);

  useEffect(() => {
    setDraftConfig(shopConfig);
    soundAlertsRef.current = shopConfig.soundAlerts !== false;
  }, [shopConfig]);

  useEffect(() => {
    // Capture any error returned from a mobile signInWithRedirect flow
    void getRedirectResult(auth).catch((error: { code?: string }) => {
      if (error?.code === 'auth/unauthorized-domain') {
        setAuthError(
          `Este domínio (${window.location.hostname}) não está autorizado no Firebase. Adicione-o em Firebase Console > Authentication > Settings > Authorized domains.`
        );
      } else if (error?.code && error.code !== 'auth/popup-closed-by-user') {
        setAuthError(`Erro ao concluir login Google (${error.code}).`);
      }
    });

    const unsub = onAuthStateChanged(auth, async (current) => {
      setUser(current);
      if (!current || !current.emailVerified) {
        setIsAdminUser(false);
        setAuthReady(true);
        return;
      }

      const emailLower = current.email?.toLowerCase() ?? '';
      if (isTrustedBootstrappedAdminEmail(emailLower)) {
        setIsAdminUser(true);
        setAuthReady(true);
        return;
      }

      let authorized = false;
      if (emailLower) {
        try {
          const emailSnap = await getDoc(doc(db, 'adminEmails', emailLower));
          if (emailSnap.exists()) authorized = true;
        } catch {
          // Continue checking UID registry
        }
      }

      if (!authorized) {
        try {
          const uidSnap = await getDoc(doc(db, 'admins', current.uid));
          if (uidSnap.exists()) authorized = true;
        } catch {
          authorized = false;
        }
      }

      setIsAdminUser(authorized);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Load authorized emails & full admin catalog (including hidden services/plans) when authenticated
  useEffect(() => {
    if (!authReady || !isAdminUser) return;

    setLoadingEmails(true);
    void fetchAuthorizedAdminEmails()
      .then(setAdminEmails)
      .catch(() => setAdminEmails([]))
      .finally(() => setLoadingEmails(false));

    const unsubAdminServices = subscribeServicesCatalog(true, ({ items }) => {
      setAdminServices(items);
      onServicesUpdated(items.filter((s) => s.active !== false));
    });
    const unsubAdminPlans = subscribePlansCatalog(true, ({ items }) => {
      setAdminPlans(items);
      onPlansUpdated(items.filter((p) => p.active !== false));
    });

    return () => {
      unsubAdminServices();
      unsubAdminPlans();
    };
  }, [authReady, isAdminUser]);

  // Subscribe to ALL bookings in real time across every date so new appointments appear immediately on the dashboard
  useEffect(() => {
    if (!authReady || !isAdminUser) return;
    setLoadingData(true);
    knownBookingIdsRef.current = null;

    const unsubBookings = subscribeAllAdminBookings(
      (list) => {
        if (knownBookingIdsRef.current === null) {
          knownBookingIdsRef.current = new Set(list.map((b) => b.id));
        } else {
          const fresh = list.filter(
            (b) => !knownBookingIdsRef.current?.has(b.id) && b.status === 'confirmed'
          );
          if (fresh.length > 0) {
            for (const b of fresh) knownBookingIdsRef.current.add(b.id);
            if (soundAlertsRef.current) {
              playBookingChime();
            }
            const latest = fresh[0];
            showToast(
              `Novo agendamento: ${latest.customerName} em ${formatShortBrDate(latest.date)} às ${latest.startTime}!`
            );
            void showBrowserNotification({
              title: 'Novo agendamento recebido!',
              body: `${latest.customerName} · ${formatShortBrDate(latest.date)} às ${latest.startTime} (${latest.serviceNames.join(' + ')})`,
              tag: `new-booking-${latest.id}`,
              url: '/#admin',
            });
          }
        }
        setAllBookings(list);
        setLoadingData(false);
      },
      () => {
        setLoadingData(false);
      }
    );

    return () => {
      unsubBookings();
    };
  }, [authReady, isAdminUser]);

  // Subscribe to availability slots for the selected date (used in Bloqueios and single-day view)
  useEffect(() => {
    if (!authReady || !isAdminUser) return;
    const unsubSlots = subscribeSlotsForDate(selectedDate, (list) => {
      setSlots(list);
    });
    return () => {
      unsubSlots();
    };
  }, [authReady, isAdminUser, selectedDate]);

  // Load server-side Web Push status for authenticated admin & silently reconnect if server restarted
  const refreshAdminPushStatus = async (allowSilentReconnect = false) => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      let status = await fetchAdminPushStatus(token);
      const notifState = getBrowserNotificationState();
      setBrowserNotifState(notifState);

      if (
        allowSilentReconnect &&
        status &&
        !status.currentDeviceSubscribed &&
        notifState.pushSupported &&
        notifState.permission === 'granted' &&
        !isBarberPushOptedOut()
      ) {
        const reconnected = await subscribeAdminBackgroundPush(token, { silent: true });
        if (reconnected.ok) {
          status = await fetchAdminPushStatus(token);
        }
      }

      if (status) {
        setPushStatus(status);
      }
    } catch {
      // Ignore transient auth/network errors
    }
  };

  useEffect(() => {
    if (!authReady || !isAdminUser || !user) return;
    void refreshAdminPushStatus(true);
  }, [authReady, isAdminUser, user]);

  const showToast = (msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setFeedbackMsg(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setFeedbackMsg('');
      toastTimerRef.current = null;
    }, 3800);
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const code = (error as { code?: string })?.code ?? '';
      const msg = error instanceof Error ? error.message : '';

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }

      if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        setAuthError(
          `Este domínio (${window.location.hostname}) ainda não está autorizado no Firebase. Adicione-o em Firebase Console > Authentication > Settings > Authorized domains.`
        );
        return;
      }

      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectError) {
          const rCode = (redirectError as { code?: string })?.code ?? '';
          setAuthError(
            rCode === 'auth/unauthorized-domain'
              ? `Este domínio (${window.location.hostname}) ainda não está autorizado no Firebase. Adicione-o em Firebase Console > Authentication > Settings > Authorized domains.`
              : `O navegador bloqueou o login Google (${rCode || 'popup-blocked'}). Tente abrir no Chrome ou Safari fora do WhatsApp/Instagram.`
          );
          return;
        }
      }

      if (code === 'auth/network-request-failed') {
        setAuthError('Falha de conexão com a internet. Verifique o sinal e tente novamente.');
        return;
      }

      setAuthError(
        `Não foi possível entrar com o Google${code ? ` (${code})` : ''}. Verifique se o domínio está autorizado no Firebase e se o popup está liberado.`
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const shiftDate = (deltaDays: number) => {
    const d = parseIsoDate(selectedDate);
    d.setDate(d.getDate() + deltaDays);
    setSelectedDate(toIsoDate(d));
  };

  const selectedDaySchedule = useMemo(
    () => getEffectiveScheduleForDate(selectedDate, shopConfig),
    [selectedDate, shopConfig]
  );

  const allDayTimes = useMemo(
    () => getAllDayTimeSlots(shopConfig, selectedDate),
    [shopConfig, selectedDate]
  );

  const slotById = useMemo(() => {
    const map = new Map<string, SlotRecord>();
    for (const s of slots) map.set(s.id, s);
    return map;
  }, [slots]);

  const todayIso = useMemo(() => toIsoDate(new Date(nowTick)), [nowTick]);
  const tomorrowIso = useMemo(() => {
    const d = new Date(nowTick);
    d.setDate(d.getDate() + 1);
    return toIsoDate(d);
  }, [nowTick]);

  const visibleBookings = useMemo(() => {
    if (activeTab === 'bloqueios' || agendaScope === 'day') {
      return allBookings.filter((b) => b.date === selectedDate);
    }
    if (agendaScope === 'upcoming') {
      return allBookings.filter((b) => b.date >= todayIso);
    }
    return allBookings;
  }, [activeTab, agendaScope, allBookings, selectedDate, todayIso]);

  const groupedBookings = useMemo(() => {
    const map = new Map<string, BookingRecord[]>();
    for (const b of visibleBookings) {
      const arr = map.get(b.date);
      if (arr) arr.push(b);
      else map.set(b.date, [b]);
    }
    const entries = Array.from(map.entries()).map(([date, items]) => ({
      date,
      items: items.sort((a, b) => a.startTime.localeCompare(b.startTime)),
      activeRevenue: items
        .filter((i) => i.status === 'confirmed' || i.status === 'completed')
        .reduce((sum, i) => sum + i.totalPriceReais, 0),
    }));

    // Keep today & upcoming dates first chronologically, then past dates most-recent-first
    const upcoming = entries
      .filter((e) => e.date >= todayIso)
      .sort((a, b) => a.date.localeCompare(b.date));
    const past = entries
      .filter((e) => e.date < todayIso)
      .sort((a, b) => b.date.localeCompare(a.date));

    return [...upcoming, ...past];
  }, [visibleBookings, todayIso]);

  const kpis = useMemo(() => {
    const active = visibleBookings.filter(
      (b) => b.status === 'confirmed' || b.status === 'completed'
    );
    const completed = visibleBookings.filter((b) => b.status === 'completed');
    const revenue = active.reduce((sum, b) => sum + b.totalPriceReais, 0);
    const todayActiveCount = allBookings.filter(
      (b) => b.date === todayIso && (b.status === 'confirmed' || b.status === 'completed')
    ).length;
    const occupiedCount = slots.length;
    const freeCount = Math.max(0, allDayTimes.length - occupiedCount);
    const daysCount = new Set(active.map((b) => b.date)).size;
    return {
      totalActive: active.length,
      completedCount: completed.length,
      todayActiveCount,
      revenue,
      freeCount,
      daysCount,
    };
  }, [visibleBookings, allBookings, todayIso, slots, allDayTimes]);

  const quickFinance = useMemo(
    () => computeQuickTripleSummary(allBookings, new Date(nowTick)),
    [allBookings, nowTick]
  );

  const reminderEnabled = shopConfig.reminderEnabled !== false;
  const barberPreAlertEnabled = shopConfig.barberPreAlertEnabled !== false;
  const reminderLeadMinutes = normalizeReminderLeadMinutes(shopConfig.reminderLeadMinutes);
  const reminderLeadLabel = getReminderLeadLabel(reminderLeadMinutes);
  const reminderTemplate =
    shopConfig.reminderMessageTemplate?.trim() || DEFAULT_REMINDER_TEMPLATE;

  const upcomingDueReminders = useMemo(() => {
    if (!reminderEnabled) return [];
    const now = new Date(nowTick);
    return allBookings
      .filter((b) => b.status === 'confirmed')
      .map((booking) => ({
        booking,
        minutesUntil: getMinutesUntilBooking(booking.date, booking.startTime, now),
        isSent: Boolean(booking.reminderSentAt),
      }))
      .filter((item) => item.minutesUntil >= -5 && item.minutesUntil <= reminderLeadMinutes)
      .sort((a, b) => a.minutesUntil - b.minutesUntil);
  }, [allBookings, nowTick, reminderEnabled, reminderLeadMinutes]);

  // Trigger subtle chime + optional browser Notification once per upcoming appointment entering the window
  useEffect(() => {
    if (!authReady || !isAdminUser || !reminderEnabled || !barberPreAlertEnabled) return;
    const newlyDue = upcomingDueReminders.filter(
      (item) => item.minutesUntil >= 0 && !notifiedPreAlertIdsRef.current.has(item.booking.id)
    );
    if (newlyDue.length === 0) return;

    for (const item of newlyDue) {
      notifiedPreAlertIdsRef.current.add(item.booking.id);
    }

    if (soundAlertsRef.current) {
      playBookingChime();
    }

    const nextUp = newlyDue[0];
    void showBrowserNotification({
      title: `Próximo corte ${formatTimeRemainingPt(nextUp.minutesUntil)}`,
      body: `${nextUp.booking.customerName} às ${nextUp.booking.startTime} · ${nextUp.booking.serviceNames.join(' + ')}`,
      tag: `barber-prealert-${nextUp.booking.id}`,
      url: '/#admin',
    });
  }, [authReady, isAdminUser, reminderEnabled, barberPreAlertEnabled, upcomingDueReminders]);

  const handleEnableBarberNotifications = async () => {
    setPushBusy(true);
    try {
      if (user && browserNotifState.pushSupported) {
        const token = await user.getIdToken();
        const res = await subscribeAdminBackgroundPush(token);
        setBrowserNotifState(res.state);
        if (res.ok) {
          if (soundAlertsRef.current) playBookingChime();
          await refreshAdminPushStatus();
          showToast('Push em segundo plano ativado! Este aparelho agora avisa mesmo com o site fechado.');
          return;
        }
        // If permission was granted but PushManager failed (e.g., restricted preview frame), fall back to local notification
        if (res.state.permission === 'granted') {
          if (soundAlertsRef.current) playBookingChime();
          await showBrowserNotification({
            title: `Notificações ativadas — ${shopProfile.brandName}`,
            body: 'Você será avisado aqui no navegador quando chegar um novo agendamento e antes de cada corte.',
            tag: 'barber-notif-enabled',
            url: '/#admin',
          });
          showToast('Notificações do navegador ativadas (modo aba aberta).');
          return;
        }
        if (res.error) {
          showToast(res.error);
        }
        return;
      }

      const next = await requestBrowserNotificationPermission();
      setBrowserNotifState(next);
      if (next.permission === 'granted') {
        if (soundAlertsRef.current) playBookingChime();
        await showBrowserNotification({
          title: `Notificações ativadas — ${shopProfile.brandName}`,
          body: 'Você será avisado aqui no navegador quando chegar um novo agendamento e antes de cada corte.',
          tag: 'barber-notif-enabled',
          url: '/#admin',
        });
        showToast('Notificações do navegador ativadas com sucesso!');
      } else if (next.permission === 'denied') {
        showToast(
          'Notificações bloqueadas pelo navegador. Clique no cadeado ao lado do endereço do site para liberar.'
        );
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisableBarberPush = async (deviceId?: string) => {
    if (!user) return;
    setPushBusy(true);
    try {
      const token = await user.getIdToken();
      const ok = await unsubscribeAdminBackgroundPush(token, deviceId);
      if (ok) {
        await refreshAdminPushStatus();
        showToast(
          deviceId
            ? 'Aparelho removido das notificações push.'
            : 'Push em segundo plano desativado neste aparelho.'
        );
      } else {
        showToast('Não foi possível desativar o push neste momento.');
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleToggleAdminPushSetting = async (
    key: keyof AdminPushSettings,
    value: boolean
  ) => {
    if (!user) return;
    setPushBusy(true);
    try {
      const token = await user.getIdToken();
      const updated = await updateAdminPushSettings(token, { [key]: value });
      if (updated) {
        setPushStatus((prev) => (prev ? { ...prev, settings: updated } : prev));
        showToast('Preferência de notificação push atualizada.');
      } else {
        showToast('Erro ao salvar preferência de push.');
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleUpdateReminderLeadFromConfig = async (leadMinutes: ReminderLeadMinutes) => {
    setSavingConfig(true);
    try {
      const nextConfig: ShopConfigData = {
        ...shopConfig,
        reminderLeadMinutes: leadMinutes,
      };
      await saveShopConfig(nextConfig);
      onConfigUpdated(nextConfig);
      setDraftConfig(nextConfig);
      showToast(`Antecedência dos avisos alterada para ${getReminderLeadLabel(leadMinutes)}.`);
    } catch {
      showToast('Erro ao salvar antecedência dos avisos.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestBarberNotification = async () => {
    if (soundAlertsRef.current) playBookingChime();
    setPushBusy(true);
    try {
      if (user && pushStatus?.currentDeviceSubscribed) {
        const token = await user.getIdToken();
        const res = await sendAdminBackgroundPushTest(token);
        if (res.ok) {
          showToast('Push em segundo plano enviado pelo servidor!');
          return;
        }
        if (res.error) {
          await refreshAdminPushStatus();
        }
      }

      const sent = await showBrowserNotification({
        title: `Teste de alerta — ${shopProfile.brandName}`,
        body: 'Tudo funcionando! Os avisos de novos cortes e lembretes vão aparecer assim na sua tela.',
        tag: `barber-notif-test-${Date.now()}`,
        url: '/#admin',
      });
      if (sent) {
        showToast('Notificação de teste enviada para o navegador!');
      } else {
        showToast('O navegador não exibiu a notificação. Verifique se o modo Não Perturbe está desligado.');
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleJumpToPushSettings = () => {
    setActiveTab('config');
    window.setTimeout(() => {
      document
        .getElementById('notificacoes-push-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const handleSendGeneralBroadcast = async (
    customTitle?: string,
    customBody?: string,
    includeBarberOverride?: boolean
  ) => {
    if (!user) return;
    const title = (customTitle ?? broadcastTitle).trim() || `Aviso — ${shopProfile.brandName}`;
    const body = (customBody ?? broadcastBody).trim();
    if (!body) {
      showToast('Escreva a mensagem do aviso geral antes de disparar.');
      return;
    }

    setSendingBroadcast(true);
    try {
      const token = await user.getIdToken();
      const res = await sendAdminBroadcastPush(token, {
        title,
        body,
        includeBarberDevices: includeBarberOverride ?? broadcastIncludeBarber,
      });
      await refreshAdminPushStatus();
      if (res.ok) {
        if (customBody === undefined) {
          setBroadcastTitle('');
          setBroadcastBody('');
        }
        showToast(
          `Aviso geral enviado por push para ${res.delivered} ${
            res.delivered === 1 ? 'aparelho' : 'aparelhos'
          }!`
        );
      } else {
        showToast(res.error || 'Não foi possível enviar o aviso por push.');
      }
    } finally {
      setSendingBroadcast(false);
    }
  };

  const openExternalLink = (url: string) => {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleOpenReminderEditor = (booking: BookingRecord) => {
    const prefilled = buildReminderMessage(
      {
        customerName: booking.customerName,
        dateIso: booking.date,
        startTime: booking.startTime,
        serviceNames: booking.serviceNames,
        template: reminderTemplate,
        leadMinutes: reminderLeadMinutes,
      },
      shopProfile
    );
    setReminderModal({ booking, message: prefilled });
  };

  const handleSendBookingReminder = async (booking: BookingRecord, customMessage?: string) => {
    const finalText = (
      customMessage ??
      buildReminderMessage(
        {
          customerName: booking.customerName,
          dateIso: booking.date,
          startTime: booking.startTime,
          serviceNames: booking.serviceNames,
          template: reminderTemplate,
          leadMinutes: reminderLeadMinutes,
        },
        shopProfile
      )
    ).trim();

    if (!finalText) {
      showToast('Escreva uma mensagem antes de abrir o WhatsApp.');
      return;
    }

    const url = buildClientReminderWhatsAppUrl(booking.customerPhone, finalText);
    openExternalLink(url);
    setReminderModal(null);

    setActionBusyId(booking.id);
    try {
      await markBookingReminderSent(booking.id);
      showToast(`Lembrete aberto no WhatsApp e registrado para ${booking.customerName}.`);
    } catch {
      showToast('WhatsApp aberto! Não foi possível registrar o status na nuvem agora.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleJumpToReminderSettings = () => {
    setActiveTab('personalizar');
    window.setTimeout(() => {
      document.getElementById('lembretes-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 240);
  };

  const handleStatusChange = async (booking: BookingRecord, next: BookingStatus) => {
    setActionBusyId(booking.id);
    try {
      await updateBookingStatus(booking, next);
      showToast(
        next === 'cancelled'
          ? 'Agendamento cancelado e horário liberado na vitrine.'
          : `Status atualizado para ${STATUS_META[next].label}.`
      );
    } catch {
      showToast('Erro ao atualizar status. Tente novamente.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleToggleSlotBlock = async (timeStr: string) => {
    const sid = makeSlotId(selectedDate, timeStr);
    const existing = slotById.get(sid);
    if (existing?.kind === 'booking') return;

    setActionBusyId(sid);
    try {
      if (existing?.kind === 'blocked') {
        await unblockTimeSlot(sid);
        showToast(`Horário ${timeStr} liberado.`);
      } else {
        await blockTimeSlot(selectedDate, timeStr, blockReason);
        showToast(`Horário ${timeStr} bloqueado.`);
      }
    } catch {
      showToast('Erro ao alterar bloqueio de horário.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleBlockWholeDay = async () => {
    if (allDayTimes.length === 0) return;
    setActionBusyId('bulk-block');
    try {
      const existingIds = new Set(slots.map((s) => s.id));
      await blockEntireDay(selectedDate, allDayTimes, existingIds);
      showToast('Todos os horários livres do dia foram bloqueados.');
    } catch {
      showToast('Não foi possível bloquear o dia inteiro.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleUnblockWholeDay = async () => {
    setActionBusyId('bulk-unblock');
    try {
      await unblockAllBlockedForDate(slots);
      showToast('Todos os bloqueios manuais deste dia foram removidos.');
    } catch {
      showToast('Não foi possível liberar os horários.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSaveConfig = async () => {
    if (draftConfig.openDays.length === 0) {
      showToast('Selecione ao menos 1 dia de funcionamento.');
      return;
    }
    if (timeToMinutes(draftConfig.openHour) >= timeToMinutes(draftConfig.closeHour)) {
      showToast('O horário de fechamento precisa ser depois da abertura.');
      return;
    }
    setSavingConfig(true);
    try {
      const nextConfig: ShopConfigData = {
        ...draftConfig,
        dateOverrides: shopConfig.dateOverrides ?? [],
      };
      await saveShopConfig(nextConfig);
      onConfigUpdated(nextConfig);
      setDraftConfig(nextConfig);
      showToast('Configurações de funcionamento salvas com sucesso.');
    } catch {
      showToast('Erro ao salvar configurações.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveDateOverride = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(overrideStartDate)) {
      showToast('Escolha uma data inicial válida.');
      return;
    }
    const endIso = overrideEndDate.trim() || overrideStartDate;
    if (endIso < overrideStartDate) {
      showToast('A data final precisa ser igual ou posterior à data inicial.');
      return;
    }

    const startMs = parseIsoDate(overrideStartDate).getTime();
    const endMs = parseIsoDate(endIso).getTime();
    const totalDaysRequested = Math.round((endMs - startMs) / 86_400_000) + 1;
    if (totalDaysRequested > 14) {
      showToast('Você pode aplicar até 14 dias seguidos por vez.');
      return;
    }

    const datesToApply = expandDateRangeIso(overrideStartDate, endIso, 14);
    if (datesToApply.length === 0) {
      showToast('Intervalo de datas inválido.');
      return;
    }

    const openHourVal = overrideIsOpen ? overrideOpenHour : shopConfig.openHour;
    const closeHourVal = overrideIsOpen ? overrideCloseHour : shopConfig.closeHour;
    if (overrideIsOpen && timeToMinutes(openHourVal) >= timeToMinutes(closeHourVal)) {
      showToast('O horário de fechamento precisa ser depois da abertura.');
      return;
    }

    const existingMap = new Map<string, DateScheduleOverride>();
    for (const item of shopConfig.dateOverrides ?? []) {
      existingMap.set(item.date, item);
    }

    const cleanLabel = overrideLabel.trim().slice(0, 60);
    for (const dateIso of datesToApply) {
      existingMap.set(dateIso, {
        date: dateIso,
        isOpen: overrideIsOpen,
        openHour: openHourVal,
        closeHour: closeHourVal,
        ...(cleanLabel ? { label: cleanLabel } : {}),
      });
    }

    if (existingMap.size > 30) {
      showToast('Limite de 30 datas especiais atingido. Remova datas antigas primeiro.');
      return;
    }

    const nextOverrides = Array.from(existingMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    const nextConfig: ShopConfigData = {
      ...shopConfig,
      dateOverrides: nextOverrides,
    };

    setSavingOverride(true);
    try {
      await saveShopConfig(nextConfig);
      onConfigUpdated(nextConfig);
      setDraftConfig((prev) => ({ ...prev, dateOverrides: nextOverrides }));
      setOverrideEndDate('');
      setOverrideLabel('');
      if (datesToApply.length === 1) {
        showToast(
          overrideIsOpen
            ? `Horário especial salvo para ${formatDateLongPt(datesToApply[0])} (${openHourVal} às ${closeHourVal}).`
            : `Data ${formatDateLongPt(datesToApply[0])} marcada como fechada.`
        );
      } else {
        showToast(
          overrideIsOpen
            ? `Horário especial (${openHourVal} às ${closeHourVal}) aplicado em ${datesToApply.length} dias!`
            : `${datesToApply.length} dias marcados como fechados.`
        );
      }
    } catch {
      showToast('Erro ao salvar horário especial.');
    } finally {
      setSavingOverride(false);
    }
  };

  const handleRemoveDateOverride = async (dateIso: string) => {
    const nextOverrides = (shopConfig.dateOverrides ?? []).filter(
      (item) => item.date !== dateIso
    );
    const nextConfig: ShopConfigData = {
      ...shopConfig,
      dateOverrides: nextOverrides,
    };
    setSavingOverride(true);
    try {
      await saveShopConfig(nextConfig);
      onConfigUpdated(nextConfig);
      setDraftConfig((prev) => ({ ...prev, dateOverrides: nextOverrides }));
      showToast(`Horário especial de ${formatDateLongPt(dateIso)} removido.`);
    } catch {
      showToast('Não foi possível remover o horário especial.');
    } finally {
      setSavingOverride(false);
    }
  };

  const handleClearPastOverrides = async () => {
    const nextOverrides = (shopConfig.dateOverrides ?? []).filter(
      (item) => item.date >= todayIso
    );
    const nextConfig: ShopConfigData = {
      ...shopConfig,
      dateOverrides: nextOverrides,
    };
    setSavingOverride(true);
    try {
      await saveShopConfig(nextConfig);
      onConfigUpdated(nextConfig);
      setDraftConfig((prev) => ({ ...prev, dateOverrides: nextOverrides }));
      showToast('Datas especiais passadas removidas.');
    } catch {
      showToast('Erro ao limpar datas passadas.');
    } finally {
      setSavingOverride(false);
    }
  };

  const handleEditDateOverride = (item: DateScheduleOverride) => {
    setOverrideStartDate(item.date);
    setOverrideEndDate('');
    setOverrideIsOpen(item.isOpen);
    setOverrideOpenHour(item.openHour || shopConfig.openHour);
    setOverrideCloseHour(item.closeHour || shopConfig.closeHour);
    setOverrideLabel(item.label ?? '');
  };

  const handleJumpToSpecialHours = (prefillDateIso?: string) => {
    if (prefillDateIso) {
      setOverrideStartDate(prefillDateIso);
      setOverrideEndDate('');
      const existing = shopConfig.dateOverrides?.find((o) => o.date === prefillDateIso);
      if (existing) {
        setOverrideIsOpen(existing.isOpen);
        setOverrideOpenHour(existing.openHour || shopConfig.openHour);
        setOverrideCloseHour(existing.closeHour || shopConfig.closeHour);
        setOverrideLabel(existing.label ?? '');
      } else {
        setOverrideIsOpen(true);
        setOverrideOpenHour('05:30');
        setOverrideCloseHour(shopConfig.closeHour || '20:00');
        setOverrideLabel('');
      }
    }
    setActiveTab('config');
    window.setTimeout(() => {
      document
        .getElementById('horarios-especiais-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const handleAddAdminEmail = async () => {
    const email = newAdminEmail.trim().toLowerCase();
    const name = newAdminName.trim() || 'Barbeiro';
    const emailPattern = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

    if (!emailPattern.test(email)) {
      showToast('Informe um e-mail Google válido (ex: maicon@gmail.com).');
      return;
    }
    if (isTrustedBootstrappedAdminEmail(email)) {
      showToast('Este e-mail já está na lista de administradores confiáveis.');
      return;
    }

    setSavingAdminEmail(true);
    try {
      await addAuthorizedAdminEmail(email, name);
      setAdminEmails((prev) => {
        const filtered = prev.filter((item) => item.email !== email);
        return [...filtered, { email, name, role: 'admin' }];
      });
      setNewAdminEmail('');
      setNewAdminName('');
      showToast(`Acesso autorizado para ${email}.`);
    } catch {
      showToast('Não foi possível autorizar este e-mail.');
    } finally {
      setSavingAdminEmail(false);
    }
  };

  const handleRemoveAdminEmail = async (email: string) => {
    if (isTrustedBootstrappedAdminEmail(email)) return;
    setSavingAdminEmail(true);
    try {
      await removeAuthorizedAdminEmail(email);
      setAdminEmails((prev) => prev.filter((item) => item.email !== email));
      showToast(`Permissão removida para ${email}.`);
    } catch {
      showToast('Erro ao remover permissão deste e-mail.');
    } finally {
      setSavingAdminEmail(false);
    }
  };

  const showDateControls = activeTab === 'agenda' || activeTab === 'bloqueios';

  return (
    <div className="min-h-screen bg-[#F4F5F7]">
      {/* Top Admin Header */}
      <header className="sticky top-0 z-30 bg-[#111215] text-white border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToCatalog}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs sm:text-sm font-medium whitespace-nowrap transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Voltar para vitrine</span>
              <span className="sm:hidden">Vitrine</span>
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-base font-bold truncate">
                Painel do Barbeiro
              </h1>
              <p className="text-xs text-white/70 truncate">{shopProfile.brandName}</p>
            </div>
          </div>

          {user && (
            <div className="flex items-center gap-3 shrink-0">
              <span className="hidden md:inline text-xs text-white/75 truncate max-w-[220px]">
                {user.email}
              </span>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sair
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {!authReady ? (
          <div className="py-20 flex flex-col items-center justify-center text-[#52525B]">
            <Loader2 className="w-6 h-6 animate-spin mb-2" />
            <p className="text-sm">Verificando acesso...</p>
          </div>
        ) : !user ? (
          <div className="max-w-md mx-auto mt-10 bg-white rounded-2xl border border-[#E5E7EB] p-6 sm:p-8 text-center shadow-2xs space-y-5">
            <div className="w-16 h-16 rounded-full bg-white border border-[#E5E7EB] p-1 mx-auto overflow-hidden">
              <img
                src={shopProfile.logoImage}
                alt={shopProfile.brandName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-full"
              />
            </div>

            <div>
              <h2 className="font-display text-xl font-bold text-[#111215]">
                Acesso do Barbeiro
              </h2>
              <p className="mt-1.5 text-sm text-[#52525B] leading-relaxed">
                Entre com a conta Google autorizada para gerenciar agendamentos, cortes, fotos, planos e horários.
              </p>
            </div>

            {authError && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700 flex items-center gap-2 text-left">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="button"
              disabled={authLoading}
              onClick={() => void handleGoogleSignIn()}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#111215] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#27272A] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {authLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Conectando...
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  Entrar com Google
                </>
              )}
            </button>
          </div>
        ) : !isAdminUser ? (
          <div className="max-w-md mx-auto mt-10 bg-white rounded-2xl border border-[#E5E7EB] p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="font-display text-lg font-bold text-[#111215]">
              Conta sem permissão administrativa
            </h2>
            <p className="text-sm text-[#52525B]">
              Você entrou como{' '}
              <span className="font-semibold text-[#111215]">{user.email}</span>, mas esta
              conta não está autorizada a editar a {shopProfile.brandName}. Peça ao
              proprietário para autorizar seu e-mail na aba Configurações.
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="flex-1 min-h-[44px] rounded-xl bg-[#111215] text-white text-sm font-semibold hover:bg-[#27272A] cursor-pointer"
              >
                Trocar conta
              </button>
              <button
                type="button"
                onClick={onBackToCatalog}
                className="flex-1 min-h-[44px] rounded-xl border border-[#E5E7EB] text-sm font-semibold text-[#111215] hover:bg-[#F4F5F7] cursor-pointer"
              >
                Voltar
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Feedback Toast Banner (always visible above modals) */}
            <AnimatePresence>
              {feedbackMsg && (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 12 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[80] w-[calc(100%-2rem)] max-w-md rounded-xl bg-[#111215] text-white px-4 py-3 text-sm font-medium flex items-center gap-2 shadow-xl border border-white/10"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{feedbackMsg}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Navigation Tabs + Optional Date Controls */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="overflow-x-auto pb-1 -mx-1 px-1">
                <div
                  role="tablist"
                  aria-label="Seções do painel"
                  className="inline-flex items-center gap-1 p-1 bg-white rounded-xl border border-[#E5E7EB]"
                >
                  {(
                    [
                      { id: 'agenda', label: 'Agenda', icon: Calendar },
                      { id: 'financeiro', label: 'Financeiro', icon: BarChart3 },
                      { id: 'bloqueios', label: 'Bloqueios', icon: Ban },
                      { id: 'personalizar', label: 'Personalizar Site', icon: Megaphone },
                      { id: 'fotos', label: 'Fotos', icon: Camera },
                      { id: 'catalogo', label: 'Serviços & Planos', icon: Scissors },
                      { id: 'loja', label: 'Dados da Loja', icon: Store },
                      { id: 'config', label: 'Configurações', icon: Settings },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveTab(tab.id)}
                        className={`relative px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'text-white'
                            : 'text-[#52525B] hover:text-[#111215] hover:bg-[#F4F5F7]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="admin-active-tab"
                            transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                            className="absolute inset-0 rounded-lg bg-[#111215]"
                            aria-hidden="true"
                          />
                        )}
                        <Icon className="w-4 h-4 relative z-10" aria-hidden="true" />
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {(activeTab === 'bloqueios' || (activeTab === 'agenda' && agendaScope === 'day')) && (
                <div className="flex items-center gap-2 bg-white rounded-xl border border-[#E5E7EB] p-1.5 self-start lg:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => shiftDate(-1)}
                    aria-label="Dia anterior"
                    className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#F4F5F7] text-[#111215] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <input
                    type="date"
                    aria-label="Escolher data"
                    value={selectedDate}
                    onChange={(e) => {
                      if (e.target.value) setSelectedDate(e.target.value);
                    }}
                    className="px-2 py-1 text-sm font-mono tabular-nums font-semibold text-[#111215] focus:outline-none cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => shiftDate(1)}
                    aria-label="Próximo dia"
                    className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#F4F5F7] text-[#111215] cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDate(toIsoDate(new Date()))}
                    className="px-2.5 py-1.5 rounded-lg bg-[#F4F5F7] hover:bg-[#E5E7EB] text-xs font-semibold text-[#111215] cursor-pointer"
                  >
                    Hoje
                  </button>
                </div>
              )}
            </div>

            {/* KPI Row (Agenda & Bloqueios) */}
            {showDateControls && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
                  <p className="text-xs text-[#71717A]">
                    {activeTab === 'agenda' && agendaScope === 'upcoming'
                      ? 'Próximos agendamentos'
                      : activeTab === 'agenda' && agendaScope === 'all'
                      ? 'Total de agendamentos'
                      : 'Agendamentos no dia'}
                  </p>
                  <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#111215]">
                    {kpis.totalActive}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
                  <p className="text-xs text-[#71717A]">
                    {activeTab === 'agenda' && agendaScope !== 'day'
                      ? 'Agendados para hoje'
                      : 'Concluídos'}
                  </p>
                  <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#16A34A]">
                    {activeTab === 'agenda' && agendaScope !== 'day'
                      ? kpis.todayActiveCount
                      : kpis.completedCount}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
                  <p className="text-xs text-[#71717A]">
                    {activeTab === 'agenda' && agendaScope !== 'day'
                      ? 'Previsto geral'
                      : 'Previsto no dia'}
                  </p>
                  <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#111215]">
                    {formatCurrency(kpis.revenue)}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
                  <p className="text-xs text-[#71717A]">
                    {activeTab === 'agenda' && agendaScope !== 'day'
                      ? 'Dias com agenda'
                      : 'Horários livres'}
                  </p>
                  <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#111215]">
                    {activeTab === 'agenda' && agendaScope !== 'day'
                      ? kpis.daysCount
                      : kpis.freeCount}
                  </p>
                </div>
              </div>
            )}

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              >
            {/* ==================== TAB 1: AGENDA GERAL E POR DIA ==================== */}
            {activeTab === 'agenda' && (
              <div className="space-y-4">
                {/* Compact Financial Summary Strip (Hoje · Semana · Mês) */}
                <section
                  aria-label="Resumo financeiro rápido"
                  className="rounded-2xl bg-white border border-[#E5E7EB] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <BarChart3 className="w-4 h-4 text-[#111215] shrink-0" aria-hidden="true" />
                      <h2 className="text-xs sm:text-sm font-bold text-[#111215] tracking-tight">
                        Resumo Financeiro Rápido
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('financeiro')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#111215] hover:text-[#52525B] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Ver relatório completo</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#F0F1F4] border-t border-[#F0F1F4] pt-2.5 sm:pt-3">
                    {(
                      [
                        { key: 'today', label: 'Hoje', data: quickFinance.today },
                        { key: 'week', label: 'Esta Semana', data: quickFinance.week },
                        { key: 'month', label: 'Este Mês', data: quickFinance.month },
                      ] as const
                    ).map((bucket, idx) => (
                      <div
                        key={bucket.key}
                        className={`${idx > 0 ? 'pt-2.5 sm:pt-0 sm:pl-4' : ''} ${
                          idx < 2 ? 'pb-2.5 sm:pb-0 sm:pr-4' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#71717A]">
                          <span className="font-semibold uppercase tracking-wider">
                            {bucket.label}
                          </span>
                          <span className="font-mono tabular-nums">
                            {bucket.data.activeCount}{' '}
                            {bucket.data.activeCount === 1 ? 'atend.' : 'atend.'}
                          </span>
                        </div>
                        <div className="mt-1 flex items-baseline justify-between gap-2">
                          <span className="font-mono tabular-nums text-base sm:text-lg font-bold text-[#16A34A]">
                            {formatCurrency(bucket.data.realized)}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-[#D97706] font-medium">
                            + {formatCurrency(bucket.data.projected)} prev.
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Browser & Background Web Push Quick Control Bar */}
                {(browserNotifState.supported || browserNotifState.needsIosInstall) && (
                  <section
                    aria-label="Notificações push e do navegador"
                    className="rounded-2xl bg-white border border-[#E5E7EB] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Bell
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          pushStatus?.currentDeviceSubscribed
                            ? 'text-emerald-600'
                            : browserNotifState.permission === 'granted'
                            ? 'text-emerald-600'
                            : 'text-[#111215]'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-[#111215]">
                          {pushStatus?.currentDeviceSubscribed
                            ? 'Push em segundo plano ativo neste aparelho'
                            : browserNotifState.permission === 'granted'
                            ? 'Notificações ativas · conecte o push em segundo plano'
                            : browserNotifState.needsIosInstall
                            ? 'Ative notificações instalando o app no iPhone'
                            : 'Receba notificações mesmo fora do site'}
                        </p>
                        <p className="text-xs text-[#71717A] leading-relaxed">
                          {pushStatus?.currentDeviceSubscribed
                            ? `Avisos de novos agendamentos e lembretes (${reminderLeadLabel}) chegam mesmo com o navegador fechado.`
                            : browserNotifState.needsIosInstall
                            ? 'No Safari do iPhone, toque em Compartilhar → Adicionar à Tela de Início e abra pelo ícone para liberar avisos em segundo plano.'
                            : browserNotifState.permission === 'denied'
                            ? 'As notificações estão bloqueadas nas configurações do navegador. Libere no cadeado da barra de endereço.'
                            : 'Ative o Web Push gratuito para receber novos cortes e lembretes na tela mesmo com a aba fechada, sem bot de WhatsApp.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {pushStatus?.currentDeviceSubscribed ? (
                        <>
                          <button
                            type="button"
                            disabled={pushBusy}
                            onClick={() => void handleTestBarberNotification()}
                            className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#D4D4D8] bg-white hover:bg-[#F4F5F7] text-xs font-semibold text-[#111215] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer"
                          >
                            <BellRing className="w-3.5 h-3.5" />
                            Testar push
                          </button>
                          <button
                            type="button"
                            onClick={handleJumpToPushSettings}
                            className="min-h-[38px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFB] hover:bg-[#F4F5F7] text-xs font-semibold text-[#111215] whitespace-nowrap cursor-pointer"
                          >
                            Configurar
                          </button>
                        </>
                      ) : browserNotifState.supported ? (
                        <button
                          type="button"
                          disabled={pushBusy}
                          onClick={() => void handleEnableBarberNotifications()}
                          className="min-h-[38px] px-4 py-2 rounded-xl bg-[#111215] hover:bg-[#27272A] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60 cursor-pointer"
                        >
                          {pushBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <BellRing className="w-3.5 h-3.5" />
                          )}
                          {browserNotifState.permission === 'denied'
                            ? 'Tentar liberar'
                            : 'Ativar push em segundo plano'}
                        </button>
                      ) : null}

                      {isInstallable && !isInstalled && (
                        <button
                          type="button"
                          onClick={() => void triggerPwaInstall()}
                          className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFB] hover:bg-[#F4F5F7] text-xs font-semibold text-[#111215] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Instalar app
                        </button>
                      )}
                    </div>
                  </section>
                )}

                {/* Upcoming Pre-Appointment Barber Alert & Client Reminder Queue */}
                {reminderEnabled && barberPreAlertEnabled && upcomingDueReminders.length > 0 && (
                  <section
                    aria-label="Próximos cortes na janela de antecedência"
                    className="rounded-2xl border border-[#F59E0B]/40 bg-[#FFFBEB] p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <BellRing
                          className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div>
                          <h2 className="font-display text-sm sm:text-base font-bold text-[#78350F]">
                            Próximos cortes ({reminderLeadLabel})
                          </h2>
                          <p className="text-xs text-[#92400E]">
                            {upcomingDueReminders.length}{' '}
                            {upcomingDueReminders.length === 1
                              ? 'cliente está chegando na janela de aviso'
                              : 'clientes estão chegando na janela de aviso'}
                            . Envie o lembrete em 1 toque pelo WhatsApp.
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleJumpToReminderSettings}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-[#F59E0B]/40 text-xs font-semibold text-[#78350F] hover:bg-[#FEF3C7] whitespace-nowrap self-start sm:self-center cursor-pointer"
                      >
                        Editar mensagem padrão
                      </button>
                    </div>

                    <div className="divide-y divide-[#F59E0B]/20 bg-white rounded-xl border border-[#F59E0B]/30 overflow-hidden">
                      {upcomingDueReminders.map(({ booking, minutesUntil, isSent }) => (
                        <div
                          key={booking.id}
                          className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                              <span className="font-mono tabular-nums font-bold text-[#111215]">
                                {booking.startTime}
                              </span>
                              <span className="text-[#D4D4D8]" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-display font-bold text-[#111215] truncate">
                                {booking.customerName}
                              </span>
                              <span className="text-[#D4D4D8]" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-mono tabular-nums text-xs font-semibold text-[#B45309] inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                {formatTimeRemainingPt(minutesUntil)}
                              </span>
                            </div>
                            <p className="text-xs text-[#52525B] truncate">
                              {formatShortBrDate(booking.date)} · {booking.serviceNames.join(' + ')}
                              {isSent && (
                                <span className="text-[#16A34A] font-semibold">
                                  {' '}
                                  · Lembrete enviado
                                </span>
                              )}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={actionBusyId === booking.id}
                              onClick={() => void handleSendBookingReminder(booking)}
                              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                                isSent
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                              }`}
                            >
                              <Send className="w-3.5 h-3.5" aria-hidden="true" />
                              {isSent ? 'Reenviar lembrete' : 'Enviar lembrete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenReminderEditor(booking)}
                              aria-label={`Editar mensagem de lembrete para ${booking.customerName}`}
                              className="min-h-[40px] px-3 py-2 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F4F5F7] text-xs font-semibold text-[#111215] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                              Editar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <section className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
                <div className="px-5 py-4 border-b border-[#F0F1F3] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#111215]">
                      {agendaScope === 'upcoming'
                        ? 'Agendamentos Gerais (Próximos dias)'
                        : agendaScope === 'all'
                        ? 'Todos os Agendamentos'
                        : formatDateLongPt(selectedDate)}
                    </h2>
                    <p className="text-xs text-[#71717A]">
                      Novos agendamentos de qualquer data aparecem aqui automaticamente na hora
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {/* Agenda Scope Filter */}
                    <div
                      role="group"
                      aria-label="Filtrar agendamentos"
                      className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]"
                    >
                      {(
                        [
                          { id: 'upcoming', label: 'Próximos' },
                          { id: 'all', label: 'Todos' },
                          { id: 'day', label: 'Por dia' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAgendaScope(opt.id)}
                          className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                            agendaScope === opt.id
                              ? 'bg-[#111215] text-white'
                              : 'text-[#52525B] hover:text-[#111215]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleJumpToReminderSettings}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#E5E7EB] bg-[#FAFAFB] hover:border-[#111215] text-xs font-semibold text-[#111215] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                    >
                      <BellRing className="w-3.5 h-3.5 text-[#52525B]" aria-hidden="true" />
                      <span>Avisos ({reminderLeadLabel.replace(' antes', '')})</span>
                    </button>

                    <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-[#71717A]">
                      {shopConfig.soundAlerts !== false ? (
                        <>
                          <Bell className="w-3.5 h-3.5 text-[#16A34A]" />
                          Som ligado
                        </>
                      ) : (
                        <>
                          <BellOff className="w-3.5 h-3.5 text-[#A1A1AA]" />
                          Som desligado
                        </>
                      )}
                    </span>
                  </div>
                </div>

                {loadingData ? (
                  <div className="p-8 text-center text-sm text-[#71717A]">
                    Carregando agenda...
                  </div>
                ) : groupedBookings.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <Calendar className="w-8 h-8 text-[#A1A1AA] mx-auto" />
                    <p className="font-display text-sm font-bold text-[#111215]">
                      {agendaScope === 'day'
                        ? 'Nenhum agendamento nesta data'
                        : agendaScope === 'upcoming'
                        ? 'Nenhum agendamento futuro no momento'
                        : 'Nenhum agendamento registrado ainda'}
                    </p>
                    <p className="text-xs text-[#71717A]">
                      Assim que qualquer cliente agendar pelo link (para hoje ou qualquer outro dia), ele aparecerá aqui na hora.
                    </p>
                    {agendaScope === 'upcoming' && allBookings.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAgendaScope('all')}
                        className="mt-2 min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#D4D4D8] text-xs font-semibold text-[#111215] hover:bg-[#F4F5F7] cursor-pointer"
                      >
                        Ver histórico anterior ({allBookings.length})
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-[#E5E7EB]">
                    {groupedBookings.map((group) => {
                      const dayPrefix = getRelativeDayPrefix(group.date, todayIso, tomorrowIso);
                      const isPastDay = group.date < todayIso;
                      return (
                        <div key={group.date}>
                          {/* Day Group Header */}
                          <div
                            className={`px-4 sm:px-5 py-2.5 border-b border-[#F0F1F3] flex flex-wrap items-center justify-between gap-2 ${
                              group.date === todayIso
                                ? 'bg-[#111215]/[0.04]'
                                : isPastDay
                                ? 'bg-[#FAFAFB] opacity-80'
                                : 'bg-[#FAFAFB]'
                            }`}
                          >
                            <div className="flex items-center gap-2 text-xs sm:text-sm font-display font-bold text-[#111215]">
                              <Calendar className="w-3.5 h-3.5 text-[#52525B]" aria-hidden="true" />
                              <span>
                                {dayPrefix}
                                {formatDateLongPt(group.date)}
                              </span>
                            </div>
                            <div className="text-xs text-[#52525B] font-mono tabular-nums">
                              {group.items.length}{' '}
                              {group.items.length === 1 ? 'agendamento' : 'agendamentos'} ·{' '}
                              <span className="font-semibold text-[#111215]">
                                {formatCurrency(group.activeRevenue)}
                              </span>
                            </div>
                          </div>

                          {/* Bookings inside this day */}
                          <div className="divide-y divide-[#F0F1F3]">
                            {group.items.map((b) => {
                              const statusStyle = STATUS_META[b.status] ?? STATUS_META.confirmed;
                              const busy = actionBusyId === b.id;
                              return (
                                <div
                                  key={b.id}
                                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                                >
                          <div className="flex items-start gap-4 min-w-0">
                            <div className="px-3 py-2 rounded-xl bg-[#F4F5F7] text-center shrink-0">
                              <p className="font-mono tabular-nums text-base font-bold text-[#111215]">
                                {b.startTime}
                              </p>
                              <p className="font-mono tabular-nums text-[11px] text-[#71717A]">
                                {formatDuration(b.totalDurationMin)}
                              </p>
                            </div>

                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-display text-base font-bold text-[#111215]">
                                  {b.customerName}
                                </h3>
                                <span
                                  className={`text-xs font-semibold px-2 py-0.5 rounded-md border ${statusStyle.bgClass} ${statusStyle.textClass}`}
                                >
                                  {statusStyle.label}
                                </span>
                              </div>

                              <p className="text-sm text-[#3F3F46]">
                                {b.serviceNames.join(' + ')} ·{' '}
                                <span className="font-mono tabular-nums font-semibold text-[#111215]">
                                  {formatCurrency(b.totalPriceReais)}
                                </span>
                              </p>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#71717A] font-mono tabular-nums">
                                <span>{b.customerPhone}</span>
                                {b.customerBirthDate && (
                                  <span>Nasc: {b.customerBirthDate}</span>
                                )}
                                {b.reminderSentAt && (
                                  <span className="font-sans font-semibold text-[#16A34A]">
                                    · Lembrete enviado
                                  </span>
                                )}
                              </div>

                              {b.notes && (
                                <p className="text-xs text-[#52525B] bg-[#F4F5F7] rounded-lg px-2.5 py-1.5 inline-block mt-1">
                                  Obs: {b.notes}
                                </p>
                              )}
                            </div>
                          </div>

                          {/* Row Actions */}
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {b.status === 'confirmed' && reminderEnabled ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleSendBookingReminder(b)}
                                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                                    b.reminderSentAt
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                                      : 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                                  }`}
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  {b.reminderSentAt ? 'Lembrado' : 'Lembrar'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleOpenReminderEditor(b)}
                                  title="Personalizar mensagem de aviso para este cliente"
                                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#E5E7EB] text-[#111215] bg-white hover:bg-[#F4F5F7] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  Editar aviso
                                </button>
                              </>
                            ) : (
                              <a
                                href={buildClientWhatsAppUrl(
                                  b.customerPhone,
                                  b.customerName,
                                  b.date,
                                  b.startTime,
                                  b.serviceNames,
                                  shopProfile
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#16A34A] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#15803D] transition-colors"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                WhatsApp
                              </a>
                            )}

                            {b.status !== 'completed' && b.status !== 'cancelled' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleStatusChange(b, 'completed')}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#111215] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#27272A] disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Concluir
                              </button>
                            )}

                            {b.status === 'confirmed' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleStatusChange(b, 'no_show')}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#E5E7EB] text-[#52525B] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F5F7] disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <UserX className="w-3.5 h-3.5" />
                                Faltou
                              </button>
                            )}

                            {b.status !== 'cancelled' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleStatusChange(b, 'cancelled')}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-red-200 text-red-700 bg-red-50 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-red-100 disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Cancelar
                              </button>
                            )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
              </div>
            )}

            {/* ==================== TAB 1B: FINANCEIRO COMPLETO ==================== */}
            {activeTab === 'financeiro' && (
              <AdminFinancialDashboard
                allBookings={allBookings}
                services={adminServices}
                onGoToAgenda={() => setActiveTab('agenda')}
              />
            )}

            {/* ==================== TAB 2: BLOQUEAR HORÁRIOS ==================== */}
            {activeTab === 'bloqueios' && (
              <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#111215]">
                      Controle de Horários — {formatDateLongPt(selectedDate)}
                    </h2>
                    <p className="text-xs text-[#71717A] mt-0.5">
                      Toque em um horário livre para bloquear (ex.: almoço ou folga) ou em um bloqueado para liberar.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleJumpToSpecialHours(selectedDate)}
                      className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#E5E7EB] text-[#111215] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F5F7] cursor-pointer"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      Horário especial
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyId !== null || allDayTimes.length === 0}
                      onClick={() => void handleBlockWholeDay()}
                      className="min-h-[38px] px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Fechar dia inteiro
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyId !== null}
                      onClick={() => void handleUnblockWholeDay()}
                      className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#E5E7EB] text-[#111215] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F5F7] disabled:opacity-50 cursor-pointer"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      Liberar bloqueios
                    </button>
                  </div>
                </div>

                {selectedDaySchedule.isSpecial && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB]">
                    <div className="flex items-start gap-2.5">
                      <span
                        className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                          selectedDaySchedule.isOpen ? 'bg-emerald-600' : 'bg-red-500'
                        }`}
                      />
                      <div>
                        <p className="text-xs font-bold text-[#111215]">
                          {selectedDaySchedule.isOpen
                            ? `Horário especial ativo nesta data: ${selectedDaySchedule.openHour} às ${selectedDaySchedule.closeHour}`
                            : 'Data marcada como fechada em Horários Especiais'}
                        </p>
                        {selectedDaySchedule.label && (
                          <p className="text-xs text-[#71717A] mt-0.5">
                            {selectedDaySchedule.label}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleJumpToSpecialHours(selectedDate)}
                      className="text-xs font-semibold text-[#111215] underline underline-offset-2 self-start sm:self-center cursor-pointer"
                    >
                      Editar horário especial
                    </button>
                  </div>
                )}

                {allDayTimes.length === 0 ? (
                  <div className="p-6 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] text-center space-y-3">
                    <p className="text-sm font-semibold text-[#111215]">
                      A barbearia está fechada nesta data.
                    </p>
                    <p className="text-xs text-[#71717A] max-w-md mx-auto">
                      Se quiser atender excepcionalmente neste dia (ex.: abrir mais cedo ou em uma segunda-feira), configure um horário especial só para esta data.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleJumpToSpecialHours(selectedDate)}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#111215] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#27272A] cursor-pointer"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      Abrir esta data com horário especial
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="max-w-sm">
                      <label
                        htmlFor="block-reason"
                        className="block text-xs font-semibold text-[#52525B] mb-1"
                      >
                        Motivo do bloqueio (uso interno)
                      </label>
                      <input
                        id="block-reason"
                        type="text"
                        maxLength={120}
                        value={blockReason}
                        onChange={(e) => setBlockReason(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] focus:border-[#111215] focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2.5">
                      {allDayTimes.map((timeStr) => {
                        const sid = makeSlotId(selectedDate, timeStr);
                        const slot = slotById.get(sid);
                        const isBooked = slot?.kind === 'booking';
                        const isBlocked = slot?.kind === 'blocked';
                        const busy = actionBusyId === sid;

                        return (
                          <button
                            key={timeStr}
                            type="button"
                            disabled={isBooked || busy}
                            onClick={() => void handleToggleSlotBlock(timeStr)}
                            className={`min-h-[58px] p-2 rounded-xl border text-center flex flex-col items-center justify-center transition-all ${
                              isBooked
                                ? 'bg-blue-50 border-blue-200 text-blue-800 cursor-not-allowed'
                                : isBlocked
                                ? 'bg-red-50 border-red-300 text-red-700 hover:bg-red-100 cursor-pointer'
                                : 'bg-white border-[#E5E7EB] text-[#111215] hover:border-[#111215] cursor-pointer'
                            }`}
                          >
                            <span className="font-mono tabular-nums text-sm font-bold">
                              {timeStr}
                            </span>
                            <span className="text-[11px] font-medium mt-0.5">
                              {isBooked ? 'Agendado' : isBlocked ? 'Bloqueado' : 'Livre'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>
            )}

            {/* ==================== TAB 3: PERSONALIZAR SITE ==================== */}
            {activeTab === 'personalizar' && (
              <AdminSiteCustomizer
                shopConfig={shopConfig}
                shopProfile={shopProfile}
                onConfigUpdated={onConfigUpdated}
                onProfileUpdated={onProfileUpdated}
                onNotify={showToast}
                onSendNoticePush={(title, body) =>
                  handleSendGeneralBroadcast(title, body, true)
                }
                sendingNoticePush={sendingBroadcast}
              />
            )}

            {/* ==================== TAB 4: EDITOR DE FOTOS ==================== */}
            {activeTab === 'fotos' && (
              <AdminPhotoManager
                shopProfile={shopProfile}
                services={adminServices}
                onProfileChanged={onProfileUpdated}
                onServicesChanged={(next) => {
                  setAdminServices(next);
                  onServicesUpdated(next.filter((s) => s.active !== false));
                }}
                onBackToCatalog={onBackToCatalog}
                onNotify={showToast}
              />
            )}

            {/* ==================== TAB 5: SERVIÇOS & PLANOS ==================== */}
            {activeTab === 'catalogo' && (
              <AdminCatalogManager
                mode="catalog"
                services={adminServices}
                plans={adminPlans}
                shopProfile={shopProfile}
                onServicesChanged={(next) => {
                  setAdminServices(next);
                  onServicesUpdated(next.filter((s) => s.active !== false));
                }}
                onPlansChanged={(next) => {
                  setAdminPlans(next);
                  onPlansUpdated(next.filter((p) => p.active !== false));
                }}
                onProfileChanged={onProfileUpdated}
                onNotify={showToast}
              />
            )}

            {/* ==================== TAB 6: DADOS E FOTOS DA LOJA ==================== */}
            {activeTab === 'loja' && (
              <AdminCatalogManager
                mode="profile"
                services={adminServices}
                plans={adminPlans}
                shopProfile={shopProfile}
                onServicesChanged={(next) => {
                  setAdminServices(next);
                  onServicesUpdated(next.filter((s) => s.active !== false));
                }}
                onPlansChanged={(next) => {
                  setAdminPlans(next);
                  onPlansUpdated(next.filter((p) => p.active !== false));
                }}
                onProfileChanged={onProfileUpdated}
                onNotify={showToast}
              />
            )}

            {/* ==================== TAB 5: CONFIGURAÇÕES ==================== */}
            {activeTab === 'config' && (
              <div className="space-y-6 max-w-3xl">
                {/* 1. Horários & Alerta Sonoro */}
                <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-6">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#111215]">
                      Horários e Dias de Funcionamento
                    </h2>
                    <p className="text-xs text-[#71717A] mt-0.5">
                      As alterações refletem imediatamente no calendário de agendamento dos clientes.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-[#111215]">
                      Dias abertos na semana
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {WEEKDAY_NAMES_SHORT.map((label, dayIndex) => {
                        const enabled = draftConfig.openDays.includes(dayIndex);
                        return (
                          <button
                            key={label}
                            type="button"
                            onClick={() => {
                              setDraftConfig((prev) => {
                                const nextDays = enabled
                                  ? prev.openDays.filter((d) => d !== dayIndex)
                                  : [...prev.openDays, dayIndex].sort((a, b) => a - b);
                                return { ...prev, openDays: nextDays };
                              });
                            }}
                            className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                              enabled
                                ? 'bg-[#111215] text-white border-[#111215]'
                                : 'bg-white text-[#71717A] border-[#E5E7EB] hover:text-[#111215]'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label
                        htmlFor="cfg-open"
                        className="block text-sm font-semibold text-[#111215] mb-1.5"
                      >
                        Abertura
                      </label>
                      <input
                        id="cfg-open"
                        type="time"
                        value={draftConfig.openHour}
                        onChange={(e) =>
                          setDraftConfig((p) => ({ ...p, openHour: e.target.value }))
                        }
                        className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] font-mono tabular-nums text-sm text-[#111215]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cfg-close"
                        className="block text-sm font-semibold text-[#111215] mb-1.5"
                      >
                        Fechamento
                      </label>
                      <input
                        id="cfg-close"
                        type="time"
                        value={draftConfig.closeHour}
                        onChange={(e) =>
                          setDraftConfig((p) => ({ ...p, closeHour: e.target.value }))
                        }
                        className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] font-mono tabular-nums text-sm text-[#111215]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="cfg-interval"
                        className="block text-sm font-semibold text-[#111215] mb-1.5"
                      >
                        Intervalo dos horários
                      </label>
                      <select
                        id="cfg-interval"
                        value={draftConfig.slotIntervalMin}
                        onChange={(e) =>
                          setDraftConfig((p) => ({
                            ...p,
                            slotIntervalMin: Number(e.target.value),
                          }))
                        }
                        className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] bg-white"
                      >
                        <option value={15}>A cada 15 min</option>
                        <option value={30}>A cada 30 min</option>
                        <option value={45}>A cada 45 min</option>
                        <option value={60}>A cada 60 min</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB]">
                    <div>
                      <p className="text-sm font-semibold text-[#111215]">
                        Faixa de aviso, textos das seções e rodapé
                      </p>
                      <p className="text-xs text-[#71717A]">
                        Edite promoções, avisos de reajuste, feriados, pagamentos e regras em Personalizar Site.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('personalizar')}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4D4D8] bg-white hover:bg-[#F4F5F7] text-xs font-semibold text-[#111215] inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-center cursor-pointer"
                    >
                      <Megaphone className="w-3.5 h-3.5" />
                      Personalizar Site
                    </button>
                  </div>

                  <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] cursor-pointer">
                    <div>
                      <p className="text-sm font-semibold text-[#111215]">
                        Alerta sonoro ao chegar novo agendamento
                      </p>
                      <p className="text-xs text-[#71717A]">
                        Toca um aviso discreto quando o painel estiver aberto e um cliente confirmar horário.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={draftConfig.soundAlerts !== false}
                      onChange={(e) =>
                        setDraftConfig((p) => ({ ...p, soundAlerts: e.target.checked }))
                      }
                      className="w-5 h-5 rounded accent-[#111215] shrink-0"
                    />
                  </label>

                  {/* Customer self-cancel / reschedule minimum advance notice */}
                  <div className="p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] space-y-2.5">
                    <div>
                      <p className="text-sm font-semibold text-[#111215]">
                        Prazo mínimo para o cliente cancelar ou remarcar sozinho
                      </p>
                      <p className="text-xs text-[#71717A] mt-0.5 leading-relaxed">
                        Controla até quando o cliente pode alterar o próprio horário na área “Meu Agendamento”. Depois desse prazo, o site orienta a falar pelo WhatsApp.
                      </p>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                      {MIN_CANCEL_HOURS_OPTIONS.map((opt) => {
                        const currentVal = normalizeMinCancelHours(draftConfig.minCancelHours);
                        const selected = currentVal === opt.hours;
                        return (
                          <button
                            key={opt.hours}
                            type="button"
                            onClick={() =>
                              setDraftConfig((p) => ({
                                ...p,
                                minCancelHours: opt.hours as MinCancelHours,
                              }))
                            }
                            className={`px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#111215] text-white border-[#111215]'
                                : 'bg-white text-[#111215] border-[#D4D4D8] hover:border-[#111215]'
                            }`}
                          >
                            {opt.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={savingConfig}
                    onClick={() => void handleSaveConfig()}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#111215] text-white text-sm font-bold inline-flex items-center gap-2 hover:bg-[#27272A] disabled:opacity-60 cursor-pointer"
                  >
                    {savingConfig ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Salvando...
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" />
                        Salvar configurações
                      </>
                    )}
                  </button>
                </section>

                {/* 1B. Horários Especiais por Data */}
                <section
                  id="horarios-especiais-section"
                  className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5 scroll-mt-24"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <CalendarClock className="w-5 h-5 text-[#111215]" />
                      <h2 className="font-display text-base sm:text-lg font-bold text-[#111215]">
                        Horários Especiais por Data
                      </h2>
                    </div>
                    <p className="text-xs text-[#71717A] leading-relaxed">
                      Estique ou altere o expediente apenas nas datas escolhidas (ex.: abrir às 05:30 nos dias 22, 23 e 24, abrir em uma segunda ou fechar em um feriado) sem mexer no horário padrão dos outros dias.
                    </p>
                  </div>

                  {/* Mode toggle */}
                  <div className="inline-flex p-1 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]">
                    <button
                      type="button"
                      onClick={() => setOverrideIsOpen(true)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        overrideIsOpen
                          ? 'bg-[#111215] text-white shadow-xs'
                          : 'text-[#52525B] hover:text-[#111215]'
                      }`}
                    >
                      Aberto com horário especial
                    </button>
                    <button
                      type="button"
                      onClick={() => setOverrideIsOpen(false)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        !overrideIsOpen
                          ? 'bg-[#111215] text-white shadow-xs'
                          : 'text-[#52525B] hover:text-[#111215]'
                      }`}
                    >
                      Fechado (folga / feriado)
                    </button>
                  </div>

                  {/* Form fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <div>
                      <label
                        htmlFor="override-start-date"
                        className="block text-xs font-semibold text-[#52525B] mb-1"
                      >
                        Data inicial
                      </label>
                      <input
                        id="override-start-date"
                        type="date"
                        value={overrideStartDate}
                        onChange={(e) => {
                          const nextStart = e.target.value;
                          setOverrideStartDate(nextStart);
                          if (overrideEndDate && overrideEndDate < nextStart) {
                            setOverrideEndDate('');
                          }
                        }}
                        className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] text-sm font-mono text-[#111215] bg-white focus:border-[#111215] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="override-end-date"
                        className="block text-xs font-semibold text-[#52525B] mb-1"
                      >
                        Até a data <span className="font-normal text-[#71717A]">(opcional)</span>
                      </label>
                      <input
                        id="override-end-date"
                        type="date"
                        min={overrideStartDate}
                        value={overrideEndDate}
                        onChange={(e) => setOverrideEndDate(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] text-sm font-mono text-[#111215] bg-white focus:border-[#111215] focus:outline-none"
                      />
                      <p className="text-[11px] text-[#71717A] mt-1">
                        Para vários dias seguidos (ex.: 22 a 24).
                      </p>
                    </div>

                    {overrideIsOpen && (
                      <>
                        <div>
                          <label
                            htmlFor="override-open-hour"
                            className="block text-xs font-semibold text-[#52525B] mb-1"
                          >
                            Abre às
                          </label>
                          <input
                            id="override-open-hour"
                            type="time"
                            value={overrideOpenHour}
                            onChange={(e) => setOverrideOpenHour(e.target.value)}
                            className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] text-sm font-mono text-[#111215] bg-white focus:border-[#111215] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="override-close-hour"
                            className="block text-xs font-semibold text-[#52525B] mb-1"
                          >
                            Fecha às
                          </label>
                          <input
                            id="override-close-hour"
                            type="time"
                            value={overrideCloseHour}
                            onChange={(e) => setOverrideCloseHour(e.target.value)}
                            className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] text-sm font-mono text-[#111215] bg-white focus:border-[#111215] focus:outline-none"
                          />
                        </div>
                      </>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                    <div className="flex-1 max-w-md">
                      <label
                        htmlFor="override-label"
                        className="block text-xs font-semibold text-[#52525B] mb-1"
                      >
                        Observação curta <span className="font-normal text-[#71717A]">(opcional, aparece para o cliente)</span>
                      </label>
                      <input
                        id="override-label"
                        type="text"
                        maxLength={60}
                        placeholder={
                          overrideIsOpen
                            ? 'Ex: Especial de Natal — abertura às 05:30'
                            : 'Ex: Feriado — retornamos amanhã'
                        }
                        value={overrideLabel}
                        onChange={(e) => setOverrideLabel(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] bg-white focus:border-[#111215] focus:outline-none"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={savingOverride}
                      onClick={() => void handleSaveDateOverride()}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#111215] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#27272A] disabled:opacity-60 cursor-pointer shrink-0"
                    >
                      {savingOverride ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Salvando...
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4" />
                          {overrideIsOpen ? 'Aplicar horário especial' : 'Marcar como fechado'}
                        </>
                      )}
                    </button>
                  </div>

                  {/* Active overrides list */}
                  <div className="pt-2 border-t border-[#F4F5F7] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-[#71717A]">
                        Datas configuradas ({(shopConfig.dateOverrides ?? []).length})
                      </p>
                      {(shopConfig.dateOverrides ?? []).some((item) => item.date < todayIso) && (
                        <button
                          type="button"
                          disabled={savingOverride}
                          onClick={() => void handleClearPastOverrides()}
                          className="text-xs font-semibold text-[#71717A] hover:text-[#111215] underline underline-offset-2 disabled:opacity-50 cursor-pointer"
                        >
                          Limpar datas passadas
                        </button>
                      )}
                    </div>

                    {(shopConfig.dateOverrides ?? []).length === 0 ? (
                      <p className="text-xs text-[#71717A] py-2">
                        Nenhuma data especial cadastrada. Todos os dias estão seguindo o horário padrão acima ({shopConfig.openHour} às {shopConfig.closeHour}).
                      </p>
                    ) : (
                      <div className="divide-y divide-[#F4F5F7] rounded-xl border border-[#E5E7EB] overflow-hidden">
                        {(shopConfig.dateOverrides ?? []).map((item) => {
                          const isPast = item.date < todayIso;
                          return (
                            <div
                              key={item.date}
                              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-3 ${
                                isPast ? 'bg-[#FAFAFB] opacity-70' : 'bg-white'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold text-[#111215] capitalize">
                                    {formatDateLongPt(item.date)}
                                  </span>
                                  {isPast && (
                                    <span className="text-[11px] font-semibold text-[#71717A]">
                                      · Passada
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs">
                                  <span
                                    className={`inline-flex items-center gap-1.5 font-semibold ${
                                      item.isOpen ? 'text-emerald-700' : 'text-red-700'
                                    }`}
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${
                                        item.isOpen ? 'bg-emerald-600' : 'bg-red-500'
                                      }`}
                                    />
                                    {item.isOpen
                                      ? `Aberto · ${item.openHour} às ${item.closeHour}`
                                      : 'Fechado o dia todo'}
                                  </span>
                                  {item.label && (
                                    <span className="text-[#71717A] truncate">
                                      — {item.label}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={savingOverride}
                                  onClick={() => handleEditDateOverride(item)}
                                  className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] text-xs font-semibold text-[#111215] hover:bg-[#F4F5F7] inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  disabled={savingOverride}
                                  onClick={() => void handleRemoveDateOverride(item.date)}
                                  aria-label={`Remover horário especial de ${item.date}`}
                                  className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50 inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Remover
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>

                {/* 1B-2. Aplicativo para Clientes (Link direto + QR Code imprimível) */}
                <AdminAppShareCard shopProfile={shopProfile} />

                {/* 1C. Notificações Push em Segundo Plano (Fora do Site) */}
                <section
                  id="notificacoes-push-section"
                  className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5 scroll-mt-24"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <BellRing className="w-5 h-5 text-[#111215]" />
                        <h2 className="font-display text-base sm:text-lg font-bold text-[#111215]">
                          Notificações Push (Mesmo com o Site Fechado)
                        </h2>
                      </div>
                      <p className="text-xs text-[#71717A] leading-relaxed">
                        Receba avisos no celular ou computador mesmo quando o navegador estiver fechado e a tela bloqueada — gratuito e sem precisar de bot de WhatsApp.
                      </p>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${
                        pushStatus?.currentDeviceSubscribed
                          ? 'text-emerald-700'
                          : 'text-[#71717A]'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          pushStatus?.currentDeviceSubscribed
                            ? 'bg-emerald-600'
                            : 'bg-[#A1A1AA]'
                        }`}
                      />
                      {pushStatus?.currentDeviceSubscribed
                        ? 'Ativo neste aparelho'
                        : 'Não ativado neste aparelho'}
                    </span>
                  </div>

                  {/* Device action bar */}
                  <div className="rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-[#111215]">
                        Este aparelho
                      </p>
                      <p className="text-xs text-[#71717A] leading-relaxed">
                        {browserNotifState.needsIosInstall
                          ? 'No iPhone, toque em Compartilhar → Adicionar à Tela de Início e abra o app pelo ícone para ativar notificações em segundo plano.'
                          : pushStatus?.currentDeviceSubscribed
                          ? 'Conectado ao servidor de push. Novos cortes e lembretes serão entregues automaticamente.'
                          : 'Clique ao lado para registrar este aparelho e começar a receber alertas em segundo plano.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {pushStatus?.currentDeviceSubscribed ? (
                        <>
                          <button
                            type="button"
                            disabled={pushBusy}
                            onClick={() => void handleTestBarberNotification()}
                            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#111215] hover:bg-[#27272A] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                          >
                            {pushBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <BellRing className="w-3.5 h-3.5" />
                            )}
                            Testar push agora
                          </button>
                          <button
                            type="button"
                            disabled={pushBusy}
                            onClick={() => void handleDisableBarberPush()}
                            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                          >
                            <BellOff className="w-3.5 h-3.5" />
                            Desativar
                          </button>
                        </>
                      ) : browserNotifState.supported ? (
                        <button
                          type="button"
                          disabled={pushBusy}
                          onClick={() => void handleEnableBarberNotifications()}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#111215] hover:bg-[#27272A] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                        >
                          {pushBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <BellRing className="w-3.5 h-3.5" />
                          )}
                          Ativar neste aparelho
                        </button>
                      ) : null}

                      {isInstallable && !isInstalled && (
                        <button
                          type="button"
                          onClick={() => void triggerPwaInstall()}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4D4D8] bg-white hover:bg-[#F4F5F7] text-xs font-semibold text-[#111215] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Instalar app
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Push rule switches */}
                  <div className="space-y-2.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#71717A]">
                      Quando disparar avisos em segundo plano
                    </p>

                    <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] cursor-pointer">
                      <div>
                        <p className="text-sm font-semibold text-[#111215]">
                          Novo agendamento recebido (Barbeiro)
                        </p>
                        <p className="text-xs text-[#71717A]">
                          Notifica seu celular/PC na hora em que um cliente reservar horário, mesmo com o site fechado.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        disabled={pushBusy}
                        checked={pushStatus?.settings.notifyBarberOnNewBooking ?? true}
                        onChange={(e) =>
                          void handleToggleAdminPushSetting(
                            'notifyBarberOnNewBooking',
                            e.target.checked
                          )
                        }
                        className="w-5 h-5 rounded accent-[#111215] shrink-0"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] cursor-pointer">
                      <div>
                        <p className="text-sm font-semibold text-[#111215]">
                          Lembrete antes do corte (Barbeiro)
                        </p>
                        <p className="text-xs text-[#71717A]">
                          Envia um push {reminderLeadLabel} de cada atendimento confirmado.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        disabled={pushBusy}
                        checked={pushStatus?.settings.notifyBarberBeforeCut ?? true}
                        onChange={(e) =>
                          void handleToggleAdminPushSetting(
                            'notifyBarberBeforeCut',
                            e.target.checked
                          )
                        }
                        className="w-5 h-5 rounded accent-[#111215] shrink-0"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] cursor-pointer">
                      <div>
                        <p className="text-sm font-semibold text-[#111215]">
                          Lembrete automático em segundo plano (Clientes)
                        </p>
                        <p className="text-xs text-[#71717A]">
                          Permite que o cliente ative push após agendar para receber a mensagem personalizada {reminderLeadLabel} mesmo fora do site.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        disabled={pushBusy}
                        checked={pushStatus?.settings.notifyClientBeforeCut ?? true}
                        onChange={(e) =>
                          void handleToggleAdminPushSetting(
                            'notifyClientBeforeCut',
                            e.target.checked
                          )
                        }
                        className="w-5 h-5 rounded accent-[#111215] shrink-0"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] cursor-pointer">
                      <div>
                        <p className="text-sm font-semibold text-[#111215]">
                          Avisos gerais, promoções e horários especiais (Clientes)
                        </p>
                        <p className="text-xs text-[#71717A]">
                          Permite que clientes cliquem em &ldquo;Receber avisos&rdquo; na vitrine para receber comunicados gerais direto na tela.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        disabled={pushBusy}
                        checked={pushStatus?.settings.notifyGeneralAnnouncements ?? true}
                        onChange={(e) =>
                          void handleToggleAdminPushSetting(
                            'notifyGeneralAnnouncements',
                            e.target.checked
                          )
                        }
                        className="w-5 h-5 rounded accent-[#111215] shrink-0"
                      />
                    </label>
                  </div>

                  {/* General announcement push broadcast composer */}
                  <div className="pt-2 border-t border-[#F4F5F7] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-[#71717A]">
                          Enviar aviso geral por push agora
                        </p>
                        <p className="text-xs text-[#71717A] mt-0.5">
                          Clientes inscritos para avisos gerais:{' '}
                          <strong className="text-[#111215]">
                            {pushStatus?.generalSubscribersCount ?? 0}
                          </strong>
                        </p>
                      </div>

                      {shopConfig.notice?.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            setBroadcastTitle(
                              shopConfig.noticeLabel?.trim() || `Aviso — ${shopProfile.brandName}`
                            );
                            setBroadcastBody(shopConfig.notice?.trim() || '');
                          }}
                          className="min-h-[34px] px-3 py-1.5 rounded-xl border border-[#D4D4D8] bg-white hover:bg-[#F4F5F7] text-xs font-semibold text-[#111215] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Megaphone className="w-3.5 h-3.5" />
                          Puxar da Faixa de Aviso
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-2.5">
                      <div>
                        <label
                          htmlFor="broadcast-push-title"
                          className="block text-xs font-semibold text-[#52525B] mb-1"
                        >
                          Título do aviso
                        </label>
                        <input
                          id="broadcast-push-title"
                          type="text"
                          maxLength={100}
                          placeholder={`Ex: Horário especial — ${shopProfile.brandName}`}
                          value={broadcastTitle}
                          onChange={(e) => setBroadcastTitle(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] bg-white focus:border-[#111215] focus:outline-none"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label
                            htmlFor="broadcast-push-body"
                            className="block text-xs font-semibold text-[#52525B]"
                          >
                            Mensagem do aviso geral
                          </label>
                          <span className="text-[11px] font-mono text-[#71717A]">
                            {broadcastBody.length}/400
                          </span>
                        </div>
                        <textarea
                          id="broadcast-push-body"
                          rows={2}
                          maxLength={400}
                          placeholder="Ex: Dias 22, 23 e 24 abriremos às 05:30 da manhã! Garanta seu horário pelo site."
                          value={broadcastBody}
                          onChange={(e) => setBroadcastBody(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] bg-white focus:border-[#111215] focus:outline-none resize-y"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs text-[#52525B] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={broadcastIncludeBarber}
                          onChange={(e) => setBroadcastIncludeBarber(e.target.checked)}
                          className="w-4 h-4 rounded accent-[#111215]"
                        />
                        Incluir também os aparelhos do barbeiro neste envio
                      </label>

                      <button
                        type="button"
                        disabled={sendingBroadcast || broadcastBody.trim().length === 0}
                        onClick={() => void handleSendGeneralBroadcast()}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-[#111215] hover:bg-[#27272A] text-white text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {sendingBroadcast ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Enviando aviso...
                          </>
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5" />
                            Disparar aviso por push
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Quick lead time selector & link to editable message */}
                  <div className="pt-2 border-t border-[#F4F5F7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-[#111215]">
                        Antecedência dos lembretes
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {REMINDER_LEAD_OPTIONS.map((opt) => {
                          const active = reminderLeadMinutes === opt.minutes;
                          return (
                            <button
                              key={opt.minutes}
                              type="button"
                              disabled={savingConfig}
                              onClick={() => void handleUpdateReminderLeadFromConfig(opt.minutes)}
                              className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#111215] text-white border-[#111215]'
                                  : 'bg-white text-[#52525B] border-[#D4D4D8] hover:border-[#111215]'
                              }`}
                            >
                              {opt.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleJumpToReminderSettings}
                      className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#D4D4D8] bg-white hover:bg-[#F4F5F7] text-xs font-semibold text-[#111215] inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-end cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar texto da mensagem
                    </button>
                  </div>

                  {/* Connected barber devices list */}
                  <div className="pt-2 border-t border-[#F4F5F7] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-[#71717A]">
                        Aparelhos do barbeiro conectados ({pushStatus?.barberDevicesCount ?? 0})
                      </p>
                      {pushStatus && (
                        <p className="text-xs text-[#71717A]">
                          Fila ativa: {pushStatus.pendingBarberReminders} barbeiro ·{' '}
                          {pushStatus.pendingClientReminders} clientes
                        </p>
                      )}
                    </div>

                    {!pushStatus || pushStatus.devices.length === 0 ? (
                      <p className="text-xs text-[#71717A]">
                        Nenhum aparelho conectado ainda. Clique em &ldquo;Ativar neste aparelho&rdquo; acima (no seu celular e/ou computador).
                      </p>
                    ) : (
                      <div className="divide-y divide-[#F4F5F7] rounded-xl border border-[#E5E7EB] overflow-hidden">
                        {pushStatus.devices.map((dev) => (
                          <div
                            key={dev.id}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Smartphone className="w-4 h-4 text-[#52525B] shrink-0" />
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#111215] truncate">
                                  {dev.deviceLabel}
                                  {dev.isCurrent && (
                                    <span className="ml-1.5 text-emerald-700 font-bold">
                                      · Este aparelho
                                    </span>
                                  )}
                                </p>
                                <p className="text-[11px] text-[#71717A] truncate">
                                  {dev.adminEmail}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={pushBusy}
                              onClick={() => void handleDisableBarberPush(dev.id)}
                              className="min-h-[32px] px-2.5 py-1 rounded-lg border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer shrink-0"
                            >
                              Remover
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>

                {/* 2. WhatsApp Direto (Sem APIs pagas) */}
                <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <MessageCircle className="w-5 h-5 text-[#16A34A]" />
                      <h2 className="font-display text-base sm:text-lg font-bold text-[#111215]">
                        Formulário Direto no WhatsApp
                      </h2>
                    </div>
                    <p className="text-xs text-[#52525B] leading-relaxed">
                      Todo agendamento feito na vitrine envia o formulário pronto diretamente para o WhatsApp{' '}
                      <span className="font-mono font-semibold text-[#111215]">
                        {shopProfile.whatsappDisplay}
                      </span>{' '}
                      — 100% gratuito, sem precisar de APIs pagas.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('loja')}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D4D4D8] bg-white hover:bg-[#F4F5F7] text-xs font-semibold text-[#111215] whitespace-nowrap self-start sm:self-center cursor-pointer"
                  >
                    Alterar número
                  </button>
                </section>

                {/* 3. Administradores Autorizados */}
                <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
                  <div>
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-[#111215]" />
                      <h2 className="font-display text-lg font-bold text-[#111215]">
                        Contas Google Autorizadas
                      </h2>
                    </div>
                    <p className="text-xs text-[#71717A] mt-1">
                      Adicione o e-mail Google do Maicon Douglas ou de outro barbeiro de confiança para liberar o acesso ao painel. Qualquer outra conta continua bloqueada no banco de dados.
                    </p>
                  </div>

                  {/* List of authorized accounts */}
                  <div className="divide-y divide-[#F0F1F3] border border-[#E5E7EB] rounded-xl overflow-hidden">
                    {TRUSTED_ADMIN_EMAILS.map((trusted) => (
                      <div
                        key={trusted.email}
                        className="px-4 py-3 bg-[#FAFAFB] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#111215] truncate">
                            {trusted.name}
                          </p>
                          <p className="text-xs font-mono text-[#52525B] truncate">
                            {trusted.email}
                          </p>
                        </div>
                        <span className="text-[11px] font-semibold px-2.5 py-1 rounded-md bg-[#111215] text-white shrink-0">
                          Confiável
                        </span>
                      </div>
                    ))}

                    {loadingEmails ? (
                      <div className="px-4 py-4 text-xs text-[#71717A]">
                        Carregando lista...
                      </div>
                    ) : (
                      adminEmails
                        .filter((item) => !isTrustedBootstrappedAdminEmail(item.email))
                        .map((item) => (
                          <div
                            key={item.email}
                            className="px-4 py-3 bg-white flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#111215] truncate">
                                {item.name}
                              </p>
                              <p className="text-xs font-mono text-[#52525B] truncate">
                                {item.email}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={savingAdminEmail}
                              onClick={() => void handleRemoveAdminEmail(item.email)}
                              aria-label={`Remover acesso de ${item.email}`}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remover
                            </button>
                          </div>
                        ))
                    )}
                  </div>

                  {/* Add new authorized email form */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-1">
                    <div className="sm:col-span-4">
                      <label
                        htmlFor="new-admin-name"
                        className="block text-xs font-semibold text-[#111215] mb-1"
                      >
                        Nome
                      </label>
                      <input
                        id="new-admin-name"
                        type="text"
                        maxLength={80}
                        placeholder="Ex: Maicon Douglas"
                        value={newAdminName}
                        onChange={(e) => setNewAdminName(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] text-sm"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <label
                        htmlFor="new-admin-email"
                        className="block text-xs font-semibold text-[#111215] mb-1"
                      >
                        E-mail Google
                      </label>
                      <input
                        id="new-admin-email"
                        type="email"
                        maxLength={120}
                        placeholder="maicon@gmail.com"
                        value={newAdminEmail}
                        onChange={(e) => setNewAdminEmail(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] text-sm"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <button
                        type="button"
                        disabled={savingAdminEmail}
                        onClick={() => void handleAddAdminEmail()}
                        className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl bg-[#111215] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#27272A] disabled:opacity-60 cursor-pointer"
                      >
                        <UserPlus className="w-4 h-4" />
                        Autorizar
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            )}
              </motion.div>
            </AnimatePresence>
          </div>
        )}
      </main>

      {/* Per-Client Editable Reminder Modal */}
      {reminderModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setReminderModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reminder-modal-title"
            className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="reminder-modal-title"
                  className="font-display text-base sm:text-lg font-bold text-[#111215]"
                >
                  Personalizar aviso antes do corte
                </h3>
                <p className="text-xs text-[#71717A] mt-0.5 font-mono tabular-nums">
                  {reminderModal.booking.customerName} · {formatShortBrDate(reminderModal.booking.date)} às{' '}
                  {reminderModal.booking.startTime}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReminderModal(null)}
                aria-label="Fechar janela"
                className="w-10 h-10 rounded-full hover:bg-[#F4F5F7] flex items-center justify-center text-[#52525B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="single-reminder-message"
                  className="font-semibold text-[#111215]"
                >
                  Mensagem para este cliente
                </label>
                <span className="font-mono tabular-nums text-[#71717A]">
                  {reminderModal.message.length}/500
                </span>
              </div>
              <textarea
                id="single-reminder-message"
                rows={4}
                maxLength={500}
                value={reminderModal.message}
                onChange={(e) =>
                  setReminderModal((prev) =>
                    prev ? { ...prev, message: e.target.value } : prev
                  )
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] focus:border-[#111215] focus:outline-none resize-y"
              />
              <p className="text-[11px] text-[#71717A]">
                Esta edição vale apenas para este envio. Para mudar o texto padrão de todos os clientes, use a aba Personalizar Site.
              </p>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReminderModal(null)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm font-semibold text-[#52525B] hover:bg-[#F4F5F7] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={reminderModal.message.trim().length === 0}
                onClick={() =>
                  void handleSendBookingReminder(
                    reminderModal.booking,
                    reminderModal.message
                  )
                }
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                Enviar no WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
