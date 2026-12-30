import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  BellRing,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  Plus,
  Scissors,
  Trash2,
} from 'lucide-react';
import {
  formatCurrency,
  formatDuration,
  getResolvedCategoryMeta,
  isSafeExternalUrl,
  SERVICE_CATEGORIES,
  type BarbershopService,
  type ShopProfileData,
} from '../data/catalog';
import {
  createAtomicBooking,
  lookupLocalClientProfile,
  subscribeSlotsForDate,
  type BookingRecord,
  type SlotRecord,
} from '../services/firestoreService';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { InstallAppModal } from './InstallAppModal';
import {
  buildBookingWhatsAppMessage,
  buildBookingWhatsAppUrl,
  buildGoogleCalendarUrl,
  buildReminderMessage,
  downloadBookingIcs,
  formatBrazilPhoneInput,
  formatDateLongPt,
  formatDateShortPt,
  getAllDayTimeSlots,
  getEffectiveScheduleForDate,
  getNextOpenDateIso,
  getReminderLeadLabel,
  getRequiredSlotTimes,
  isDateOpen,
  makeSlotId,
  normalizePhoneDigits,
  normalizeReminderLeadMinutes,
  parseIsoDate,
  timeToMinutes,
  toIsoDate,
  WEEKDAY_NAMES_SHORT,
  type ShopConfigData,
} from '../utils/scheduling';
import {
  getBrowserNotificationState,
  notifyServerNewBooking,
  saveClientBrowserReminder,
  showBrowserNotification,
  subscribeClientBookingBackgroundPush,
  type BrowserNotificationState,
} from '../utils/browserNotifications';
import { ServiceImage } from './ServiceImage';

interface BookingWizardProps {
  shopProfile: ShopProfileData;
  shopConfig: ShopConfigData;
  services: BarbershopService[];
  selectedServiceIds: string[];
  onToggleService: (serviceId: string) => void;
  onExit: (resetSelection?: boolean) => void;
}

function getUpcomingOpenDates(config: ShopConfigData, count = 10): string[] {
  const results: string[] = [];
  const today = new Date();
  const todayIso = toIsoDate(today);
  const nowMin = today.getHours() * 60 + today.getMinutes();
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12, 0, 0);

  for (let i = 0; i < 45 && results.length < count; i++) {
    const iso = toIsoDate(cursor);
    const schedule = getEffectiveScheduleForDate(iso, config);
    if (schedule.isOpen) {
      const closeMin = timeToMinutes(schedule.closeHour);
      if (iso !== todayIso || nowMin < closeMin - 30) {
        results.push(iso);
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return results;
}

export function BookingWizard({
  shopProfile,
  shopConfig,
  services,
  selectedServiceIds,
  onToggleService,
  onExit,
}: BookingWizardProps) {
  const activeServices = useMemo(
    () => services.filter((s) => s.active !== false),
    [services]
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

  const [showServicePicker, setShowServicePicker] = useState<boolean>(
    selectedServiceIds.length === 0
  );
  const { isInstallable, isInstalled, install: triggerPwaInstall } = usePWAInstall();
  const [installModalOpen, setInstallModalOpen] = useState<boolean>(false);
  const [notifState, setNotifState] = useState<BrowserNotificationState>(() =>
    getBrowserNotificationState()
  );
  const [notifMode, setNotifMode] = useState<'none' | 'local' | 'push'>('none');
  const [notifBusy, setNotifBusy] = useState<boolean>(false);
  const [notifFeedback, setNotifFeedback] = useState<string>('');

  // Date & Time state
  const upcomingOpenDates = useMemo(
    () => getUpcomingOpenDates(shopConfig, 10),
    [shopConfig]
  );
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getNextOpenDateIso(new Date(), shopConfig)
  );
  const [hasManuallyPickedDate, setHasManuallyPickedDate] = useState<boolean>(false);
  const [selectedTime, setSelectedTime] = useState<string>('');
  const [occupiedSlots, setOccupiedSlots] = useState<SlotRecord[]>([]);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(true);
  const [slotNotice, setSlotNotice] = useState<string>('');

  // If shopConfig loads asynchronously from Firestore and marks the initial date closed, advance to next open date
  useEffect(() => {
    if (!hasManuallyPickedDate && !isDateOpen(selectedDate, shopConfig)) {
      const nextOpen = getNextOpenDateIso(new Date(), shopConfig);
      if (nextOpen !== selectedDate) {
        setSelectedDate(nextOpen);
        setSelectedTime('');
      }
    }
  }, [hasManuallyPickedDate, selectedDate, shopConfig]);

  // Client form state
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [recognizedClient, setRecognizedClient] = useState<boolean>(false);

  // Submission state
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string>('');
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);

  // Keep picker open automatically if user removes all services
  useEffect(() => {
    if (selectedServices.length === 0) {
      setShowServicePicker(true);
    }
  }, [selectedServices.length]);

  // Real-time subscription to occupied slots for the chosen date
  useEffect(() => {
    setLoadingSlots(true);
    setSlotNotice('');
    const unsub = subscribeSlotsForDate(
      selectedDate,
      (slots) => {
        setOccupiedSlots(slots);
        setLoadingSlots(false);
      },
      () => {
        setLoadingSlots(false);
      }
    );
    return () => unsub();
  }, [selectedDate]);

  const occupiedSlotIds = useMemo(
    () => new Set(occupiedSlots.map((s) => s.id)),
    [occupiedSlots]
  );

  const selectedDaySchedule = useMemo(
    () => getEffectiveScheduleForDate(selectedDate, shopConfig),
    [selectedDate, shopConfig]
  );

  const dayIsOpen = selectedDaySchedule.isOpen;

  const availableTimeSlots = useMemo(() => {
    if (!dayIsOpen) return [];
    const allTimes = getAllDayTimeSlots(shopConfig, selectedDate);
    const closeMin = timeToMinutes(selectedDaySchedule.closeHour);
    const durationNeeded = Math.max(shopConfig.slotIntervalMin, totalDuration || 30);

    const now = new Date();
    const isToday = selectedDate === toIsoDate(now);
    const currentMin = now.getHours() * 60 + now.getMinutes();

    return allTimes.filter((startTime) => {
      const startMin = timeToMinutes(startTime);
      if (isToday && startMin <= currentMin + 15) return false;
      if (startMin + durationNeeded > closeMin) return false;

      const required = getRequiredSlotTimes(startTime, durationNeeded, shopConfig);
      return required.every((t) => !occupiedSlotIds.has(makeSlotId(selectedDate, t)));
    });
  }, [dayIsOpen, shopConfig, selectedDaySchedule, totalDuration, selectedDate, occupiedSlotIds]);

  // Clear selected time if another client books it in real time or duration expands
  useEffect(() => {
    if (selectedTime && !loadingSlots && !availableTimeSlots.includes(selectedTime)) {
      setSelectedTime('');
      setSlotNotice(
        'O horário escolhido ficou indisponível. Selecione outro horário livre abaixo.'
      );
    }
  }, [availableTimeSlots, selectedTime, loadingSlots]);

  const handlePhoneChange = (raw: string) => {
    const formatted = formatBrazilPhoneInput(raw);
    setCustomerPhone(formatted);
    setFormError('');

    const digits = normalizePhoneDigits(formatted);
    if (digits.length >= 10) {
      const profile = lookupLocalClientProfile(formatted);
      if (profile) {
        if (!customerName.trim()) {
          setCustomerName(profile.name);
        }
        setRecognizedClient(true);
      } else {
        setRecognizedClient(false);
      }
    } else {
      setRecognizedClient(false);
    }
  };

  const todayIso = useMemo(() => toIsoDate(new Date()), []);

  const previewMessage = useMemo(() => {
    return buildBookingWhatsAppMessage(
      {
        customerName: customerName.trim() || 'Seu nome',
        customerPhone: customerPhone.trim() || '(11) 99999-9999',
        serviceNames:
          selectedServices.length > 0
            ? selectedServices.map((s) => s.name)
            : ['Selecione ao menos 1 serviço'],
        dateIso: selectedDate,
        startTime: selectedTime || '--:--',
        totalPriceReais: totalPrice,
        notes: notes.trim() || undefined,
      },
      shopProfile
    );
  }, [
    customerName,
    customerPhone,
    selectedServices,
    selectedDate,
    selectedTime,
    totalPrice,
    notes,
    shopProfile,
  ]);

  const openWhatsAppLink = (url: string) => {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (selectedServices.length === 0) {
      setFormError('Selecione pelo menos 1 serviço para agendar.');
      setShowServicePicker(true);
      return;
    }
    if (selectedServices.length > 10 || totalDuration > 360) {
      setFormError(
        'Selecione até 10 serviços (máximo de 6 horas por agendamento). Para pacotes maiores, fale direto no WhatsApp.'
      );
      return;
    }
    if (!dayIsOpen) {
      setFormError('A barbearia não funciona neste dia. Escolha outra data.');
      return;
    }
    if (!selectedTime || !availableTimeSlots.includes(selectedTime)) {
      setFormError('Escolha um horário disponível para continuar.');
      return;
    }

    const durationNeeded = Math.max(shopConfig.slotIntervalMin, totalDuration);
    const requiredTimes = getRequiredSlotTimes(selectedTime, durationNeeded, shopConfig);
    if (requiredTimes.length > 12) {
      setFormError(
        'A combinação de serviços excede o limite de horários seguidos. Remova um item ou agende pelo WhatsApp.'
      );
      return;
    }

    const phoneDigits = normalizePhoneDigits(customerPhone);
    if (phoneDigits.length < 10) {
      setFormError('Informe um número de WhatsApp válido com DDD.');
      return;
    }
    if (customerName.trim().length < 2) {
      setFormError('Informe seu nome para registrarmos o agendamento.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createAtomicBooking({
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        notes: notes.trim() || undefined,
        serviceIds: selectedServices.map((s) => s.id),
        serviceNames: selectedServices.map((s) => s.name),
        totalPriceReais: totalPrice,
        totalDurationMin: totalDuration,
        date: selectedDate,
        startTime: selectedTime,
        requiredTimes,
        barberName: shopProfile.barberName,
      });

      const waUrl = buildBookingWhatsAppUrl(
        {
          customerName: created.customerName,
          customerPhone: created.customerPhone,
          serviceNames: created.serviceNames,
          dateIso: created.date,
          startTime: created.startTime,
          totalPriceReais: created.totalPriceReais,
          notes: created.notes,
        },
        shopProfile
      );

      setConfirmedBooking(created);
      window.scrollTo({ top: 0, behavior: 'smooth' });

      const leadMinutes = normalizeReminderLeadMinutes(shopConfig.reminderLeadMinutes);

      // Wake up subscribed barber devices in the background even when the panel is closed
      void notifyServerNewBooking({
        bookingId: created.id,
        customerName: created.customerName,
        dateIso: created.date,
        startTime: created.startTime,
        serviceNames: created.serviceNames,
        leadMinutes,
      });

      // Save local client browser reminder + auto-subscribe background Web Push if already permitted
      if (shopConfig.reminderEnabled !== false) {
        const reminderMsg = buildReminderMessage(
          {
            customerName: created.customerName,
            dateIso: created.date,
            startTime: created.startTime,
            serviceNames: created.serviceNames,
            template: shopConfig.reminderMessageTemplate,
            leadMinutes,
          },
          shopProfile
        );
        saveClientBrowserReminder({
          bookingId: created.id,
          customerName: created.customerName,
          dateIso: created.date,
          startTime: created.startTime,
          serviceNames: created.serviceNames,
          leadMinutes,
          message: reminderMsg,
          createdAt: new Date().toISOString(),
        });

        const currentNotif = getBrowserNotificationState();
        setNotifState(currentNotif);
        if (currentNotif.permission === 'granted') {
          void subscribeClientBookingBackgroundPush({
            bookingId: created.id,
            customerName: created.customerName,
            dateIso: created.date,
            startTime: created.startTime,
            leadMinutes,
            message: reminderMsg,
          }).then((res) => {
            setNotifState(res.state);
            if (res.mode === 'push' || res.mode === 'local') {
              setNotifMode(res.mode);
              setNotifFeedback(res.feedback);
            }
          });
        }
      }

      if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        void import('canvas-confetti')
          .then(({ default: confetti }) => {
            confetti({
              particleCount: 55,
              spread: 60,
              origin: { y: 0.62 },
              colors: ['#16A34A', '#111215', '#E5E7EB'],
            });
          })
          .catch(() => {
            // Ignore confetti errors in restricted environments
          });
      }

      // Immediately launch WhatsApp with the filled booking form
      openWhatsAppLink(waUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('offline') || msg.includes('network') || msg.includes('unavailable')) {
        setFormError(
          'Sem conexão com a internet no momento. Verifique o sinal e tente novamente.'
        );
      } else {
        setFormError(
          'Esse horário acabou de ser preenchido por outro cliente. Escolha outro horário livre.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ==================== CONFIRMATION VIEW ====================
  if (confirmedBooking) {
    const waUrl = buildBookingWhatsAppUrl(
      {
        customerName: confirmedBooking.customerName,
        customerPhone: confirmedBooking.customerPhone,
        serviceNames: confirmedBooking.serviceNames,
        dateIso: confirmedBooking.date,
        startTime: confirmedBooking.startTime,
        totalPriceReais: confirmedBooking.totalPriceReais,
        notes: confirmedBooking.notes,
      },
      shopProfile
    );

    const finalMessage = buildBookingWhatsAppMessage(
      {
        customerName: confirmedBooking.customerName,
        customerPhone: confirmedBooking.customerPhone,
        serviceNames: confirmedBooking.serviceNames,
        dateIso: confirmedBooking.date,
        startTime: confirmedBooking.startTime,
        totalPriceReais: confirmedBooking.totalPriceReais,
        notes: confirmedBooking.notes,
      },
      shopProfile
    );

    const reminderEnabled = shopConfig.reminderEnabled !== false;
    const reminderLeadMinutes = normalizeReminderLeadMinutes(shopConfig.reminderLeadMinutes);
    const reminderLeadLabel = getReminderLeadLabel(reminderLeadMinutes);
    const clientReminderText = reminderEnabled
      ? buildReminderMessage(
          {
            customerName: confirmedBooking.customerName,
            dateIso: confirmedBooking.date,
            startTime: confirmedBooking.startTime,
            serviceNames: confirmedBooking.serviceNames,
            template: shopConfig.reminderMessageTemplate,
            leadMinutes: reminderLeadMinutes,
          },
          shopProfile
        )
      : undefined;

    const googleCalendarUrl = buildGoogleCalendarUrl(
      {
        serviceNames: confirmedBooking.serviceNames,
        dateIso: confirmedBooking.date,
        startTime: confirmedBooking.startTime,
        durationMin: confirmedBooking.totalDurationMin,
        totalPriceReais: confirmedBooking.totalPriceReais,
        reminderText: clientReminderText,
      },
      shopProfile
    );

    return (
      <div className="min-h-screen bg-[#F4F5F7]">
        <header className="sticky top-0 z-30 bg-[#111215] text-white border-b border-white/10">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <span className="font-display text-sm sm:text-base font-bold truncate">
              {shopProfile.brandName}
            </span>
            <button
              type="button"
              onClick={() => onExit(true)}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              Início
            </button>
          </div>
        </header>

        <main className="max-w-xl mx-auto px-4 py-8">
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white rounded-3xl border border-[#E5E7EB] p-6 sm:p-8 space-y-6 shadow-2xs"
          >
            <div className="text-center space-y-2">
              <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 text-[#16A34A] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h1 className="font-display text-2xl font-bold text-[#111215]">
                Horário reservado!
              </h1>
              <p className="text-sm text-[#52525B] leading-relaxed">
                Seu horário já está garantido na agenda do {shopProfile.barberName}. Caso o WhatsApp não tenha aberto automaticamente, toque no botão verde abaixo para enviar seu formulário.
              </p>
            </div>

            {/* Primary WhatsApp CTA */}
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[52px] px-5 py-3.5 rounded-2xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm sm:text-base font-bold flex items-center justify-center gap-2.5 shadow-sm transition-colors"
            >
              <MessageCircle className="w-5 h-5 shrink-0" />
              Enviar no WhatsApp ({shopProfile.whatsappDisplay})
            </a>

            {/* Formatted Form Preview */}
            <div className="rounded-2xl bg-[#FAFAFB] border border-[#E5E7EB] p-4 space-y-2">
              <p className="text-xs font-semibold text-[#52525B]">
                Resumo enviado para o barbeiro
              </p>
              <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm text-[#111215] leading-relaxed">
                {finalMessage.replace(/\*/g, '')}
              </pre>
            </div>

            {/* Configured Pre-Appointment Reminder Notice + Background Web Push Opt-in */}
            {reminderEnabled && (
              <div className="rounded-2xl bg-[#FAFAFB] border border-[#E5E7EB] p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <Bell className="w-4 h-4 text-[#111215] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1 text-xs text-[#52525B] leading-relaxed">
                    <p className="font-semibold text-[#111215]">
                      Lembrete configurado para {reminderLeadLabel}
                    </p>
                    <p>
                      Ative o aviso push para receber o lembrete na tela do celular ou computador mesmo com o navegador fechado.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {notifMode === 'push' ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                        <span className="w-2 h-2 rounded-full bg-emerald-600" />
                        Push em segundo plano ativado
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          const sent = await showBrowserNotification({
                            title: `Lembrete de teste — ${shopProfile.brandName}`,
                            body:
                              clientReminderText ||
                              `${confirmedBooking.customerName}, seu corte está marcado para ${formatDateShortPt(confirmedBooking.date)} às ${confirmedBooking.startTime}.`,
                            tag: `test-client-${confirmedBooking.id}`,
                            url: '/',
                          });
                          setNotifFeedback(
                            sent
                              ? 'Notificação de teste enviada!'
                              : 'O navegador bloqueou a notificação nesta janela.'
                          );
                        }}
                        className="min-h-[34px] px-3 py-1.5 rounded-xl border border-[#D4D4D8] bg-white hover:bg-[#F4F5F7] text-xs font-semibold text-[#111215] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        Testar aviso
                      </button>
                    </>
                  ) : notifState.needsIosInstall ? (
                    <div className="w-full space-y-2">
                      <p className="text-xs text-[#52525B] bg-white rounded-xl border border-[#E5E7EB] px-3 py-2 leading-relaxed">
                        No iPhone, instale o aplicativo na <strong className="text-[#111215]">Tela de Início</strong> para liberar notificações mesmo fechado, ou salve na Agenda abaixo.
                      </p>
                      <button
                        type="button"
                        onClick={() => setInstallModalOpen(true)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#111215] hover:bg-[#27272A] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        Ver passo a passo no iPhone
                      </button>
                    </div>
                  ) : notifState.supported ? (
                    <button
                      type="button"
                      disabled={notifBusy}
                      onClick={async () => {
                        setNotifBusy(true);
                        try {
                          const res = await subscribeClientBookingBackgroundPush({
                            bookingId: confirmedBooking.id,
                            customerName: confirmedBooking.customerName,
                            dateIso: confirmedBooking.date,
                            startTime: confirmedBooking.startTime,
                            leadMinutes: reminderLeadMinutes,
                            message:
                              clientReminderText ||
                              `Olá ${confirmedBooking.customerName}! Lembrete do seu horário na ${shopProfile.brandName} em ${formatDateShortPt(confirmedBooking.date)} às ${confirmedBooking.startTime}.`,
                          });
                          setNotifState(res.state);
                          if (res.mode === 'push' || res.mode === 'local') {
                            setNotifMode(res.mode);
                          }
                          setNotifFeedback(res.feedback);
                        } finally {
                          setNotifBusy(false);
                        }
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#111215] hover:bg-[#27272A] text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer transition-colors"
                    >
                      {notifBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <BellRing className="w-4 h-4 shrink-0" />
                      )}
                      {notifState.permission === 'denied'
                        ? 'Notificação bloqueada no navegador'
                        : notifMode === 'local'
                        ? 'Ativar push com navegador fechado'
                        : 'Ativar notificação (mesmo fora do site)'}
                    </button>
                  ) : null}

                  {!isInstalled && !notifState.needsIosInstall && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (isInstallable) {
                          const accepted = await triggerPwaInstall();
                          if (accepted) return;
                        }
                        setInstallModalOpen(true);
                      }}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4D4D8] bg-white hover:bg-[#F4F5F7] text-xs font-semibold text-[#111215] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      Baixar App
                    </button>
                  )}
                </div>

                {notifFeedback && (
                  <p className="text-xs font-medium text-[#111215]">{notifFeedback}</p>
                )}
              </div>
            )}

            {/* Calendar & Map Utilities */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <a
                  href={googleCalendarUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#D4D4D8] bg-white hover:bg-[#F4F5F7] text-xs sm:text-sm font-semibold text-[#111215] inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <Calendar className="w-4 h-4 shrink-0" />
                  Google Agenda
                  <ExternalLink className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                </a>

                <button
                  type="button"
                  onClick={() =>
                    downloadBookingIcs(
                      {
                        bookingId: confirmedBooking.id,
                        serviceNames: confirmedBooking.serviceNames,
                        dateIso: confirmedBooking.date,
                        startTime: confirmedBooking.startTime,
                        durationMin: confirmedBooking.totalDurationMin,
                        totalPriceReais: confirmedBooking.totalPriceReais,
                        includeAlarm: reminderEnabled,
                        reminderLeadMinutes,
                        reminderMessage: clientReminderText,
                      },
                      shopProfile
                    )
                  }
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#D4D4D8] bg-white hover:bg-[#F4F5F7] text-xs sm:text-sm font-semibold text-[#111215] inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4 shrink-0" />
                  Agenda do celular (.ics)
                </button>
              </div>

              {isSafeExternalUrl(shopProfile.mapsDirectUrl) && (
                <a
                  href={shopProfile.mapsDirectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#D4D4D8] bg-white hover:bg-[#F4F5F7] text-xs sm:text-sm font-semibold text-[#111215] inline-flex items-center justify-center gap-2"
                >
                  <MapPin className="w-4 h-4 shrink-0" />
                  Ver endereço no mapa
                  <ExternalLink className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                </a>
              )}
            </div>

            <p className="text-xs text-center text-[#71717A] leading-relaxed">
              Precisa remarcar ou cancelar depois? Seu horário ficou salvo em{' '}
              <strong className="font-semibold text-[#111215]">Meu Agendamento</strong> na tela inicial deste aparelho.
            </p>

            <button
              type="button"
              onClick={() => onExit(true)}
              className="w-full min-h-[44px] rounded-xl text-sm font-semibold text-[#52525B] hover:text-[#111215] hover:bg-[#F4F5F7] transition-colors cursor-pointer"
            >
              Voltar para a vitrine
            </button>
          </motion.div>
        </main>

        <InstallAppModal
          open={installModalOpen}
          onClose={() => setInstallModalOpen(false)}
          shopProfile={shopProfile}
          highlightNotifications={true}
        />
      </div>
    );
  }

  // ==================== SINGLE-SCREEN DIRECT BOOKING FORM ====================
  const canSubmit =
    selectedServices.length > 0 &&
    dayIsOpen &&
    Boolean(selectedTime) &&
    normalizePhoneDigits(customerPhone).length >= 10 &&
    customerName.trim().length >= 2 &&
    !submitting;

  return (
    <div className="min-h-screen bg-[#F4F5F7] pb-28 lg:pb-12">
      {/* Compact Top Bar */}
      <header className="sticky top-0 z-30 bg-[#111215] text-white border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onExit(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs sm:text-sm font-medium whitespace-nowrap transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </button>

          <div className="min-w-0 text-right sm:text-center">
            <h1 className="font-display text-sm sm:text-base font-bold truncate">
              Agendar Horário
            </h1>
          </div>

          <div className="hidden sm:block text-xs text-white/70 font-mono tabular-nums whitespace-nowrap">
            {shopProfile.whatsappDisplay}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
        >
          {/* ==================== LEFT COLUMN: 3 DIRECT FORM BLOCKS ==================== */}
          <div className="lg:col-span-7 space-y-5">
            {/* BLOCK 1: SERVIÇOS */}
            <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#111215]">
                    1. Serviços escolhidos
                  </h2>
                  <p className="text-xs text-[#71717A] mt-0.5">
                    Você pode combinar corte, barba, sobrancelha ou tratamentos.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowServicePicker((prev) => !prev)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F4F5F7] hover:bg-[#E5E7EB] text-xs font-semibold text-[#111215] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {showServicePicker ? (
                    <>
                      <ChevronUp className="w-4 h-4" />
                      Fechar lista
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4" />
                      Adicionar
                    </>
                  )}
                </button>
              </div>

              {selectedServices.length > 0 ? (
                <div className="divide-y divide-[#F0F1F3] border border-[#E5E7EB] rounded-xl overflow-hidden">
                  {selectedServices.map((svc) => (
                    <div
                      key={svc.id}
                      className="p-3 flex items-center justify-between gap-3 bg-white"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ServiceImage
                          src={svc.imageUrl}
                          alt={svc.name}
                          className="w-11 h-11 rounded-lg shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-display text-sm font-bold text-[#111215] truncate">
                            {svc.name}
                          </p>
                          <p className="text-xs text-[#71717A] font-mono tabular-nums">
                            {formatCurrency(svc.priceReais)} · {formatDuration(svc.durationMin)}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onToggleService(svc.id)}
                        aria-label={`Remover ${svc.name}`}
                        className="min-h-[38px] min-w-[38px] rounded-lg text-[#71717A] hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[#D4D4D8] p-4 text-center text-xs text-[#71717A]">
                  Nenhum serviço marcado ainda. Selecione abaixo o que deseja fazer.
                </div>
              )}

              {/* Expandable Quick Service Picker */}
              <AnimatePresence initial={false}>
                {showServicePicker && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="pt-2 space-y-4 border-t border-[#F0F1F3]"
                  >
                  {SERVICE_CATEGORIES.map((category) => {
                    const items = activeServices.filter((s) => s.categoryId === category.id);
                    if (items.length === 0) return null;
                    const catMeta = getResolvedCategoryMeta(category.id, shopProfile);
                    return (
                      <div key={category.id} className="space-y-2">
                        <p className="text-xs font-semibold text-[#52525B]">
                          {catMeta.title}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {items.map((svc) => {
                            const checked = selectedServiceIds.includes(svc.id);
                            return (
                              <button
                                key={svc.id}
                                type="button"
                                onClick={() => onToggleService(svc.id)}
                                className={`min-h-[52px] px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                  checked
                                    ? 'bg-[#111215] text-white border-[#111215]'
                                    : 'bg-[#FAFAFB] text-[#111215] border-[#E5E7EB] hover:border-[#A1A1AA]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="text-xs sm:text-sm font-semibold truncate">
                                    {svc.name}
                                  </p>
                                  <p
                                    className={`text-[11px] font-mono tabular-nums ${
                                      checked ? 'text-white/75' : 'text-[#71717A]'
                                    }`}
                                  >
                                    {svc.originalPriceReais !== undefined &&
                                      svc.originalPriceReais > svc.priceReais && (
                                        <span className="line-through opacity-75 mr-1">
                                          {formatCurrency(svc.originalPriceReais)}
                                        </span>
                                      )}
                                    {formatCurrency(svc.priceReais)} ·{' '}
                                    {formatDuration(svc.durationMin)}
                                  </p>
                                </div>
                                <span
                                  className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                                    checked
                                      ? 'bg-white text-[#111215]'
                                      : 'border border-[#D4D4D8] bg-white'
                                  }`}
                                >
                                  {checked && <Check className="w-3.5 h-3.5" />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                  </motion.div>
                )}
              </AnimatePresence>
            </section>

            {/* BLOCK 2: DATA E HORÁRIO LIVRE */}
            <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#111215]">
                    2. Escolha o dia e o horário
                  </h2>
                  <p className="text-xs text-[#71717A] mt-0.5">
                    Apenas horários livres na agenda do {shopProfile.barberName} aparecem abaixo.
                  </p>
                </div>

                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#D4D4D8] bg-[#FAFAFB] text-xs font-semibold text-[#111215] self-start cursor-pointer">
                  <Calendar className="w-3.5 h-3.5 text-[#52525B]" />
                  <span>Outra data:</span>
                  <input
                    type="date"
                    min={todayIso}
                    value={selectedDate}
                    onChange={(e) => {
                      if (e.target.value) {
                        setHasManuallyPickedDate(true);
                        setSelectedDate(e.target.value);
                        setSelectedTime('');
                        setFormError('');
                      }
                    }}
                    className="bg-transparent font-mono tabular-nums text-xs font-bold text-[#111215] focus:outline-none cursor-pointer"
                  />
                </label>
              </div>

              {/* Horizontal Quick Open-Days Strip */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
                {upcomingOpenDates.map((iso) => {
                  const dt = parseIsoDate(iso);
                  const weekday = WEEKDAY_NAMES_SHORT[dt.getDay()];
                  const dayShort = formatDateShortPt(iso);
                  const active = selectedDate === iso;
                  const daySched = getEffectiveScheduleForDate(iso, shopConfig);
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => {
                        setHasManuallyPickedDate(true);
                        setSelectedDate(iso);
                        setSelectedTime('');
                        setFormError('');
                      }}
                      className={`min-h-[56px] min-w-[76px] px-3 py-2 rounded-xl border flex flex-col items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#111215] text-white border-[#111215]'
                          : 'bg-[#FAFAFB] text-[#111215] border-[#E5E7EB] hover:border-[#A1A1AA]'
                      }`}
                    >
                      <span
                        className={`text-[11px] font-medium ${
                          active ? 'text-white/75' : 'text-[#71717A]'
                        }`}
                      >
                        {weekday}
                      </span>
                      <span className="font-mono tabular-nums text-sm font-bold mt-0.5">
                        {dayShort}
                      </span>
                      {daySched.isSpecial && (
                        <span
                          className={`text-[10px] font-mono font-semibold mt-0.5 ${
                            active ? 'text-emerald-300' : 'text-[#16A34A]'
                          }`}
                        >
                          {daySched.openHour}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Time Slots Grid */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs text-[#52525B]">
                  <span className="font-semibold text-[#111215]">
                    {formatDateLongPt(selectedDate)}
                  </span>
                  <span className="font-mono tabular-nums text-[#71717A]">
                    {loadingSlots
                      ? 'Atualizando...'
                      : `${availableTimeSlots.length} livres`}
                  </span>
                </div>

                {selectedDaySchedule.isSpecial && selectedDaySchedule.isOpen && (
                  <div className="rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] px-3.5 py-2.5 text-xs text-[#111215] flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-[#16A34A] shrink-0" aria-hidden="true" />
                    <span>
                      <strong className="font-semibold">Horário especial nesta data:</strong>{' '}
                      <span className="font-mono tabular-nums font-semibold">
                        {selectedDaySchedule.openHour} às {selectedDaySchedule.closeHour}
                      </span>
                      {selectedDaySchedule.label ? ` · ${selectedDaySchedule.label}` : ''}
                    </span>
                  </div>
                )}

                {slotNotice && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{slotNotice}</span>
                  </div>
                )}

                {!dayIsOpen ? (
                  <div className="rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] p-5 text-center space-y-1">
                    <p className="text-sm font-semibold text-[#111215]">
                      Barbearia fechada nesta data
                      {selectedDaySchedule.label ? ` · ${selectedDaySchedule.label}` : ''}
                    </p>
                    <p className="text-xs text-[#71717A]">
                      Selecione um dos dias disponíveis acima para ver os horários livres.
                    </p>
                  </div>
                ) : loadingSlots ? (
                  <div className="py-6 flex items-center justify-center gap-2 text-xs text-[#71717A]">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Consultando horários livres...
                  </div>
                ) : availableTimeSlots.length === 0 ? (
                  <div className="rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] p-5 text-center space-y-1">
                    <p className="text-sm font-semibold text-[#111215]">
                      Sem horários livres neste dia
                    </p>
                    <p className="text-xs text-[#71717A]">
                      Toque em outra data acima para encontrar o próximo horário disponível.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                    {availableTimeSlots.map((timeStr) => {
                      const active = selectedTime === timeStr;
                      return (
                        <button
                          key={timeStr}
                          type="button"
                          onClick={() => {
                            setSelectedTime(timeStr);
                            setSlotNotice('');
                            setFormError('');
                          }}
                          className={`min-h-[46px] px-2 py-2 rounded-xl border font-mono tabular-nums text-sm font-bold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#111215] text-white border-[#111215]'
                              : 'bg-white text-[#111215] border-[#E5E7EB] hover:border-[#111215]'
                          }`}
                        >
                          {timeStr}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* BLOCK 3: SEUS DADOS */}
            <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-4">
              <div>
                <h2 className="font-display text-base sm:text-lg font-bold text-[#111215]">
                  3. Seus dados
                </h2>
                <p className="text-xs text-[#71717A] mt-0.5">
                  Essas informações vão organizadas no formulário direto para o WhatsApp do barbeiro.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="booking-phone"
                    className="block text-xs font-semibold text-[#111215] mb-1.5"
                  >
                    Seu WhatsApp / Telefone *
                  </label>
                  <input
                    id="booking-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="(11) 99999-9999"
                    value={customerPhone}
                    onChange={(e) => handlePhoneChange(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] font-mono tabular-nums text-sm text-[#111215] focus:border-[#111215] focus:outline-none"
                  />
                  {recognizedClient && (
                    <p className="mt-1 text-xs font-medium text-[#16A34A]">
                      Que bom te ver de volta! Preenchemos seu nome.
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="booking-name"
                    className="block text-xs font-semibold text-[#111215] mb-1.5"
                  >
                    Seu Nome *
                  </label>
                  <input
                    id="booking-name"
                    type="text"
                    autoComplete="name"
                    maxLength={80}
                    placeholder="Ex: Carlos Silva"
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      setFormError('');
                    }}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] focus:border-[#111215] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="booking-notes"
                  className="block text-xs font-semibold text-[#111215] mb-1.5"
                >
                  Observações{' '}
                  <span className="font-normal text-[#71717A]">(opcional)</span>
                </label>
                <textarea
                  id="booking-notes"
                  rows={2}
                  maxLength={240}
                  placeholder="Ex: degradê bem baixo, risco na lateral, barba na navalha..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] focus:border-[#111215] focus:outline-none resize-none"
                />
              </div>
            </section>
          </div>

          {/* ==================== RIGHT COLUMN: SUMMARY + DIRECT WHATSAPP SUBMIT ==================== */}
          <aside className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#F0F1F3]">
                <div className="flex items-center gap-2">
                  <Scissors className="w-4 h-4 text-[#111215]" />
                  <h2 className="font-display text-base font-bold text-[#111215]">
                    Resumo para o WhatsApp
                  </h2>
                </div>
                <span className="text-xs text-[#71717A] font-mono tabular-nums">
                  {formatDuration(totalDuration || 0)}
                </span>
              </div>

              {/* Clean Live Preview of the Form Message */}
              <div className="rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[#71717A]">
                  <span>Destino: {shopProfile.barberName}</span>
                  <span className="font-mono tabular-nums">
                    {shopProfile.whatsappDisplay}
                  </span>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs text-[#111215] leading-relaxed">
                  {previewMessage.replace(/\*/g, '')}
                </pre>
              </div>

              {/* Total Row */}
              <div className="flex items-center justify-between pt-1">
                <div>
                  <p className="text-xs text-[#71717A]">Total estimado</p>
                  <p className="text-xs text-[#52525B] inline-flex items-center gap-1 mt-0.5">
                    <Clock className="w-3.5 h-3.5" />
                    {selectedTime
                      ? `${formatDateShortPt(selectedDate)} às ${selectedTime}`
                      : 'Selecione um horário'}
                  </p>
                </div>
                <p className="font-mono tabular-nums text-2xl font-bold text-[#111215]">
                  {formatCurrency(totalPrice)}
                </p>
              </div>

              {formError && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className={`w-full min-h-[52px] px-5 py-3 rounded-2xl text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  canSubmit
                    ? 'bg-[#16A34A] hover:bg-[#15803D] shadow-sm'
                    : 'bg-[#111215] hover:bg-[#27272A]'
                } disabled:opacity-60`}
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Reservando horário...
                  </>
                ) : (
                  <>
                    <MessageCircle className="w-5 h-5 shrink-0" />
                    Confirmar e enviar no WhatsApp
                  </>
                )}
              </button>

              <p className="text-[11px] text-center text-[#71717A] leading-relaxed">
                Seu horário fica reservado na agenda na hora e o WhatsApp abre pronto para você clicar em enviar.
              </p>
            </div>
          </aside>

          {/* Compact Mobile Sticky Submit Bar (respecting <= 15% mobile height) */}
          <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E5E7EB] px-4 py-3">
            <div className="max-w-xl mx-auto flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] text-[#71717A] truncate">
                  {selectedTime
                    ? `${formatDateShortPt(selectedDate)} · ${selectedTime}`
                    : 'Escolha o horário'}
                </p>
                <p className="font-mono tabular-nums text-base font-bold text-[#111215]">
                  {formatCurrency(totalPrice)}
                </p>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <MessageCircle className="w-4 h-4 shrink-0" />
                )}
                Enviar no WhatsApp
              </button>
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}
