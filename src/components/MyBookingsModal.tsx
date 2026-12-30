import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MessageCircle,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ShopProfileData } from '../data/catalog';
import {
  cancelClientBooking,
  getLocalClientBookings,
  removeLocalClientBooking,
  rescheduleClientBooking,
  subscribeSlotsForDate,
  verifyClientBookingLiveStatus,
  type LocalClientBooking,
  type SlotRecord,
} from '../services/firestoreService';
import {
  getClientBrowserReminders,
  notifyServerBookingChange,
  removeClientBrowserReminder,
  saveClientBrowserReminder,
  subscribeClientBookingBackgroundPush,
} from '../utils/browserNotifications';
import {
  buildBookingChangeWhatsAppUrl,
  buildReminderMessage,
  downloadBookingIcs,
  formatDateLongPt,
  formatDateShortPt,
  formatTimeRemainingPt,
  getAllDayTimeSlots,
  getEffectiveScheduleForDate,
  getMinCancelHoursLabel,
  getMinutesUntilBooking,
  getNextOpenDateIso,
  minutesToTime,
  normalizeMinCancelHours,
  normalizeReminderLeadMinutes,
  parseIsoDate,
  timeToMinutes,
  toIsoDate,
  WEEKDAY_NAMES_SHORT,
  type ShopConfigData,
} from '../utils/scheduling';

interface MyBookingsModalProps {
  open: boolean;
  onClose: () => void;
  shopConfig: ShopConfigData;
  shopProfile: ShopProfileData;
}

type LiveStatusMap = Record<string, 'checking' | 'confirmed' | 'inactive' | 'error'>;

interface ActionFeedback {
  type: 'cancelled' | 'rescheduled';
  title: string;
  detail: string;
  whatsappUrl: string;
  updatedBooking?: LocalClientBooking;
}

function getConsecutiveTimesForSlotCount(
  startTime: string,
  slotCount: number,
  stepMin: number
): string[] {
  const startMin = timeToMinutes(startTime);
  const times: string[] = [];
  for (let i = 0; i < Math.max(1, slotCount); i++) {
    times.push(minutesToTime(startMin + i * stepMin));
  }
  return times;
}

export const MyBookingsModal: React.FC<MyBookingsModalProps> = ({
  open,
  onClose,
  shopConfig,
  shopProfile,
}) => {
  const [bookings, setBookings] = useState<LocalClientBooking[]>([]);
  const [liveStatus, setLiveStatus] = useState<LiveStatusMap>({});
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [rescheduleBooking, setRescheduleBooking] = useState<LocalClientBooking | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState<string>('');
  const [rescheduleSlots, setRescheduleSlots] = useState<SlotRecord[]>([]);
  const [rescheduleSlotsLoading, setRescheduleSlotsLoading] = useState(false);
  const [rescheduleTime, setRescheduleTime] = useState<string>('');
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);

  const minCancelHours = normalizeMinCancelHours(shopConfig.minCancelHours);
  const minCancelLabel = getMinCancelHoursLabel(minCancelHours);

  // Load local bookings & verify live status on open
  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setConfirmCancelId(null);
    setRescheduleBooking(null);

    const list = getLocalClientBookings();
    setBookings(list);

    const activeConfirmed = list.filter(
      (b) => b.status === 'confirmed' && getMinutesUntilBooking(b.date, b.startTime) > -60
    );

    if (activeConfirmed.length === 0) return;

    const initialMap: LiveStatusMap = {};
    for (const b of activeConfirmed) {
      initialMap[b.id] = 'checking';
    }
    setLiveStatus(initialMap);

    let cancelled = false;
    void Promise.all(
      activeConfirmed.map(async (b) => {
        const status = await verifyClientBookingLiveStatus(b);
        return [b.id, status] as const;
      })
    ).then((results) => {
      if (cancelled) return;
      setLiveStatus((prev) => {
        const next = { ...prev };
        for (const [id, st] of results) {
          next[id] = st;
        }
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [open]);

  // Subscribe to slots when rescheduling
  useEffect(() => {
    if (!open || !rescheduleBooking || !rescheduleDate) {
      setRescheduleSlots([]);
      return;
    }
    setRescheduleSlotsLoading(true);
    const unsub = subscribeSlotsForDate(
      rescheduleDate,
      (slots) => {
        setRescheduleSlots(slots);
        setRescheduleSlotsLoading(false);
      },
      () => {
        setRescheduleSlotsLoading(false);
      }
    );
    return () => unsub();
  }, [open, rescheduleBooking, rescheduleDate]);

  // Build next 14 selectable dates for reschedule
  const selectableDates = useMemo(() => {
    const today = new Date();
    const list: { iso: string; weekday: string; dayNum: string; isOpen: boolean; isSpecial: boolean }[] = [];
    const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12, 0, 0);
    for (let i = 0; i < 21 && list.length < 14; i++) {
      const iso = toIsoDate(cursor);
      const sched = getEffectiveScheduleForDate(iso, shopConfig);
      if (sched.isOpen) {
        list.push({
          iso,
          weekday: WEEKDAY_NAMES_SHORT[cursor.getDay()],
          dayNum: String(cursor.getDate()).padStart(2, '0'),
          isOpen: true,
          isSpecial: sched.isSpecial,
        });
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return list;
  }, [shopConfig]);

  // Compute available start times for the booking being rescheduled
  const rescheduleTimeOptions = useMemo(() => {
    if (!rescheduleBooking || !rescheduleDate) return [];
    const daySlots = getAllDayTimeSlots(shopConfig, rescheduleDate);
    if (daySlots.length === 0) return [];

    const daySchedule = getEffectiveScheduleForDate(rescheduleDate, shopConfig);
    const closeMin = timeToMinutes(daySchedule.closeHour);
    const stepMin = shopConfig.slotIntervalMin || 30;
    const requiredCount = Math.max(1, rescheduleBooking.slotIds.length);

    // Block slots occupied by OTHER bookings or barber blockouts; allow the booking's own slots
    const occupiedByOthers = new Set<string>();
    for (const slot of rescheduleSlots) {
      if (slot.kind === 'blocked' || slot.bookingId !== rescheduleBooking.id) {
        occupiedByOthers.add(slot.time);
      }
    }

    const now = new Date();
    const todayIso = toIsoDate(now);
    const nowMin = now.getHours() * 60 + now.getMinutes();

    return daySlots.map((timeStr) => {
      const startMin = timeToMinutes(timeStr);
      const requiredTimes = getConsecutiveTimesForSlotCount(timeStr, requiredCount, stepMin);
      const endMin = startMin + requiredCount * stepMin;
      const isPast = rescheduleDate === todayIso && startMin <= nowMin + 10;
      const exceedsClose = endMin > closeMin;
      const hasConflict = requiredTimes.some((t) => occupiedByOthers.has(t));
      const isSameAsCurrent =
        rescheduleDate === rescheduleBooking.date && timeStr === rescheduleBooking.startTime;

      return {
        time: timeStr,
        requiredTimes,
        available: !isPast && !exceedsClose && !hasConflict && !isSameAsCurrent,
        isSameAsCurrent,
      };
    });
  }, [rescheduleBooking, rescheduleDate, rescheduleSlots, shopConfig]);

  const upcomingBookings = useMemo(
    () =>
      bookings.filter(
        (b) => b.status === 'confirmed' && getMinutesUntilBooking(b.date, b.startTime) > -30
      ),
    [bookings]
  );

  const pastOrCancelledBookings = useMemo(
    () =>
      bookings
        .filter(
          (b) => b.status !== 'confirmed' || getMinutesUntilBooking(b.date, b.startTime) <= -30
        )
        .reverse()
        .slice(0, 6),
    [bookings]
  );

  const openRescheduleFor = (booking: LocalClientBooking) => {
    setErrorMsg(null);
    setConfirmCancelId(null);
    setFeedback(null);
    setRescheduleBooking(booking);
    const defaultDate = getEffectiveScheduleForDate(booking.date, shopConfig).isOpen
      ? booking.date
      : getNextOpenDateIso(new Date(), shopConfig);
    setRescheduleDate(defaultDate);
    setRescheduleTime('');
  };

  const handleConfirmCancel = async (booking: LocalClientBooking) => {
    setErrorMsg(null);
    setBusyBookingId(booking.id);
    try {
      await cancelClientBooking(booking);
      removeClientBrowserReminder(booking.id);
      void notifyServerBookingChange({
        action: 'cancelled',
        bookingId: booking.id,
        customerName: booking.customerName,
        oldDateIso: booking.date,
        oldStartTime: booking.startTime,
        serviceNames: booking.serviceNames,
      });

      const whatsappUrl = buildBookingChangeWhatsAppUrl(
        {
          action: 'cancelled',
          customerName: booking.customerName,
          serviceNames: booking.serviceNames,
          oldDateIso: booking.date,
          oldStartTime: booking.startTime,
        },
        shopProfile
      );

      setBookings(getLocalClientBookings());
      setConfirmCancelId(null);
      setFeedback({
        type: 'cancelled',
        title: 'Agendamento cancelado com sucesso',
        detail: `O horário de ${formatDateShortPt(booking.date)} às ${booking.startTime} foi liberado na agenda e o barbeiro já foi notificado.`,
        whatsappUrl,
      });
    } catch {
      setErrorMsg(
        'Não foi possível cancelar agora. O horário pode já ter sido alterado pelo barbeiro. Tente falar pelo WhatsApp.'
      );
    } finally {
      setBusyBookingId(null);
    }
  };

  const handleConfirmReschedule = async () => {
    if (!rescheduleBooking || !rescheduleDate || !rescheduleTime) return;
    const option = rescheduleTimeOptions.find((o) => o.time === rescheduleTime);
    if (!option || !option.available) {
      setErrorMsg('Este horário acabou de ficar indisponível. Escolha outro.');
      return;
    }

    setErrorMsg(null);
    setBusyBookingId(rescheduleBooking.id);
    const oldDate = rescheduleBooking.date;
    const oldTime = rescheduleBooking.startTime;

    try {
      const updated = await rescheduleClientBooking(
        rescheduleBooking,
        rescheduleDate,
        rescheduleTime,
        option.requiredTimes
      );

      // Update local client reminder if one existed for this booking
      const leadMinutes = normalizeReminderLeadMinutes(shopConfig.reminderLeadMinutes);
      const existingRem = getClientBrowserReminders().find(
        (r) => r.bookingId === rescheduleBooking.id
      );
      if (existingRem) {
        const nextMsg = buildReminderMessage(
          {
            customerName: updated.customerName,
            dateIso: updated.date,
            startTime: updated.startTime,
            serviceNames: updated.serviceNames,
            template: shopConfig.reminderMessageTemplate,
            leadMinutes,
          },
          shopProfile
        );
        saveClientBrowserReminder({
          ...existingRem,
          dateIso: updated.date,
          startTime: updated.startTime,
          leadMinutes,
          message: nextMsg,
          notifiedAt: undefined,
        });
        void subscribeClientBookingBackgroundPush({
          bookingId: updated.id,
          customerName: updated.customerName,
          dateIso: updated.date,
          startTime: updated.startTime,
          leadMinutes,
          message: nextMsg,
          silent: true,
        });
      }

      void notifyServerBookingChange({
        action: 'rescheduled',
        bookingId: updated.id,
        customerName: updated.customerName,
        oldDateIso: oldDate,
        oldStartTime: oldTime,
        newDateIso: updated.date,
        newStartTime: updated.startTime,
        serviceNames: updated.serviceNames,
        leadMinutes,
      });

      const whatsappUrl = buildBookingChangeWhatsAppUrl(
        {
          action: 'rescheduled',
          customerName: updated.customerName,
          serviceNames: updated.serviceNames,
          oldDateIso: oldDate,
          oldStartTime: oldTime,
          newDateIso: updated.date,
          newStartTime: updated.startTime,
        },
        shopProfile
      );

      setBookings(getLocalClientBookings());
      setLiveStatus((prev) => ({ ...prev, [updated.id]: 'confirmed' }));
      setRescheduleBooking(null);
      setRescheduleTime('');
      setFeedback({
        type: 'rescheduled',
        title: 'Horário remarcado com sucesso',
        detail: `Novo horário confirmado para ${formatDateLongPt(updated.date)} às ${updated.startTime}. O horário antigo foi liberado automaticamente.`,
        whatsappUrl,
        updatedBooking: updated,
      });
    } catch {
      setErrorMsg(
        'Não foi possível remarcar para este horário (pode ter sido reservado neste instante). Escolha outro horário.'
      );
    } finally {
      setBusyBookingId(null);
    }
  };

  if (!open) return null;

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Meu Agendamento"
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-4"
      >
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.98 }}
          transition={{ duration: 0.2 }}
          className="w-full max-w-lg max-h-[90vh] flex flex-col bg-white rounded-t-2xl sm:rounded-2xl border border-[#E4E6EC] shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#EAECEF] bg-[#FAFAFB] shrink-0">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#111215] tracking-tight flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#111215] shrink-0" />
                <span>Meu Agendamento</span>
              </h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                {minCancelHours === 0
                  ? 'Cancelamento e remarcação liberados a qualquer momento'
                  : `Cancelamento e remarcação liberados ${minCancelLabel.toLowerCase()}`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-[#525760] hover:text-[#111215] hover:bg-[#EAECEF] transition-colors cursor-pointer"
              aria-label="Fechar Meu Agendamento"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {errorMsg && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 flex items-start gap-2.5 text-xs text-red-800">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {feedback && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-emerald-950">{feedback.title}</p>
                    <p className="text-xs text-emerald-900/85 mt-0.5 leading-relaxed">
                      {feedback.detail}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={feedback.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Avisar no WhatsApp (opcional)</span>
                    <ExternalLink className="w-3 h-3 opacity-80" />
                  </a>
                  {feedback.updatedBooking && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadBookingIcs(
                          {
                            bookingId: feedback.updatedBooking!.id,
                            serviceNames: feedback.updatedBooking!.serviceNames,
                            dateIso: feedback.updatedBooking!.date,
                            startTime: feedback.updatedBooking!.startTime,
                            durationMin: feedback.updatedBooking!.totalDurationMin,
                            totalPriceReais: feedback.updatedBooking!.totalPriceReais,
                            includeAlarm: shopConfig.reminderEnabled !== false,
                            reminderLeadMinutes: normalizeReminderLeadMinutes(
                              shopConfig.reminderLeadMinutes
                            ),
                          },
                          shopProfile
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-emerald-950 hover:bg-emerald-50 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Atualizar na Agenda (.ics)</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Reschedule inline view */}
            {rescheduleBooking ? (
              <div className="rounded-xl border border-[#D4D8E1] bg-[#FAFAFB] p-4 space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] pb-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
                      Remarcar horário
                    </p>
                    <p className="text-sm font-bold text-[#111215] mt-0.5">
                      {rescheduleBooking.serviceNames.join(' + ')}
                    </p>
                    <p className="text-xs text-[#6B7280] mt-0.5 font-mono tabular-nums">
                      Atual: {formatDateShortPt(rescheduleBooking.date)} às {rescheduleBooking.startTime} ·{' '}
                      {rescheduleBooking.totalDurationMin} min
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRescheduleBooking(null);
                      setRescheduleTime('');
                      setErrorMsg(null);
                    }}
                    className="text-xs font-semibold text-[#525760] hover:text-[#111215] underline cursor-pointer shrink-0"
                  >
                    Voltar
                  </button>
                </div>

                {/* Date picker strip */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-[#111215] block">
                    1. Escolha a nova data
                  </label>
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {selectableDates.map((d) => {
                      const active = rescheduleDate === d.iso;
                      const parsed = parseIsoDate(d.iso);
                      const monthShort = parsed.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
                      return (
                        <button
                          key={d.iso}
                          type="button"
                          onClick={() => {
                            setRescheduleDate(d.iso);
                            setRescheduleTime('');
                            setErrorMsg(null);
                          }}
                          className={`shrink-0 w-14 py-2 rounded-lg border text-center transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#111215] text-white border-[#111215]'
                              : 'bg-white text-[#111215] border-[#E4E6EC] hover:border-[#111215]/40'
                          }`}
                        >
                          <span className={`block text-[10px] font-medium uppercase ${active ? 'text-white/75' : 'text-[#6B7280]'}`}>
                            {d.weekday}
                          </span>
                          <span className="block text-sm font-bold font-mono tabular-nums leading-tight mt-0.5">
                            {d.dayNum}
                          </span>
                          <span className={`block text-[10px] ${active ? 'text-white/70' : 'text-[#8C93A0]'}`}>
                            {monthShort}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Time grid */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[#111215]">
                      2. Escolha o novo horário
                    </label>
                    {rescheduleSlotsLoading && (
                      <span className="text-[11px] text-[#6B7280] inline-flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Verificando agenda...
                      </span>
                    )}
                  </div>

                  {rescheduleTimeOptions.filter((o) => o.available).length === 0 && !rescheduleSlotsLoading ? (
                    <p className="text-xs text-[#6B7280] bg-white border border-[#E4E6EC] rounded-lg p-3">
                      Não há outros horários livres nesta data para a duração selecionada. Escolha outro dia acima.
                    </p>
                  ) : (
                    <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5">
                      {rescheduleTimeOptions.map((opt) => {
                        const selected = rescheduleTime === opt.time;
                        return (
                          <button
                            key={opt.time}
                            type="button"
                            disabled={!opt.available}
                            onClick={() => {
                              setRescheduleTime(opt.time);
                              setErrorMsg(null);
                            }}
                            className={`py-2 px-1.5 rounded-lg text-xs font-mono tabular-nums font-semibold border transition-colors ${
                              selected
                                ? 'bg-[#111215] text-white border-[#111215]'
                                : opt.available
                                ? 'bg-white text-[#111215] border-[#E4E6EC] hover:border-[#111215] cursor-pointer'
                                : opt.isSameAsCurrent
                                ? 'bg-amber-50 text-amber-800 border-amber-200 cursor-not-allowed'
                                : 'bg-[#F3F4F6] text-[#A1A7B3] border-transparent line-through cursor-not-allowed'
                            }`}
                          >
                            {opt.time}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Confirm reschedule CTA */}
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E7EB]">
                  <button
                    type="button"
                    onClick={() => {
                      setRescheduleBooking(null);
                      setRescheduleTime('');
                    }}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold text-[#525760] hover:bg-[#EAECEF] transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={!rescheduleTime || busyBookingId === rescheduleBooking.id}
                    onClick={handleConfirmReschedule}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111215] hover:bg-[#272A30] disabled:opacity-45 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    {busyBookingId === rescheduleBooking.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {rescheduleTime
                        ? `Confirmar ${formatDateShortPt(rescheduleDate)} às ${rescheduleTime}`
                        : 'Selecione um horário'}
                    </span>
                  </button>
                </div>
              </div>
            ) : upcomingBookings.length === 0 ? (
              <div className="rounded-xl border border-[#E4E6EC] bg-[#FAFAFB] p-6 text-center space-y-3">
                <div className="w-10 h-10 rounded-xl bg-white border border-[#E4E6EC] flex items-center justify-center mx-auto text-[#525760]">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#111215]">
                    Nenhum agendamento futuro neste aparelho
                  </p>
                  <p className="text-xs text-[#6B7280] mt-1 max-w-xs mx-auto leading-relaxed">
                    Os horários que você reservar aqui ficam salvos automaticamente para consultar, remarcar ou cancelar quando precisar.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111215] hover:bg-[#272A30] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Agendar horário
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {upcomingBookings.map((booking) => {
                  const statusCheck = liveStatus[booking.id] ?? 'checking';
                  const minutesUntil = getMinutesUntilBooking(booking.date, booking.startTime);
                  const minMinutesRequired = minCancelHours * 60;
                  const insideLockWindow =
                    minCancelHours > 0 && minutesUntil > 0 && minutesUntil < minMinutesRequired;
                  const canSelfManage =
                    statusCheck === 'confirmed' && minutesUntil > 0 && !insideLockWindow;
                  const isBusy = busyBookingId === booking.id;
                  const isConfirmingCancel = confirmCancelId === booking.id;
                  const contactWhatsApp = buildBookingChangeWhatsAppUrl(
                    {
                      action: 'contact',
                      customerName: booking.customerName,
                      serviceNames: booking.serviceNames,
                      oldDateIso: booking.date,
                      oldStartTime: booking.startTime,
                    },
                    shopProfile
                  );

                  return (
                    <div
                      key={booking.id}
                      className="rounded-xl border border-[#E4E6EC] bg-white p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[#111215] font-bold">
                            <span>{formatDateLongPt(booking.date)}</span>
                            <span>·</span>
                            <span>{booking.startTime}</span>
                          </div>
                          <p className="text-sm font-bold text-[#111215] mt-1">
                            {booking.serviceNames.join(' + ')}
                          </p>
                          <p className="text-xs text-[#6B7280] mt-0.5 font-mono tabular-nums">
                            R$ {booking.totalPriceReais.toFixed(2).replace('.', ',')} ·{' '}
                            {booking.totalDurationMin} min · {booking.barberName}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          {statusCheck === 'checking' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#6B7280]">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              Verificando
                            </span>
                          ) : statusCheck === 'confirmed' ? (
                            <div className="space-y-0.5">
                              <span className="block text-[11px] font-bold text-[#16A34A]">
                                Confirmado
                              </span>
                              <span className="block text-[11px] font-mono tabular-nums text-[#6B7280]">
                                {formatTimeRemainingPt(minutesUntil)}
                              </span>
                            </div>
                          ) : statusCheck === 'inactive' ? (
                            <span className="text-[11px] font-bold text-[#DC2626]">
                              Alterado / Cancelado
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-[#6B7280]">
                              Salvo local
                            </span>
                          )}
                        </div>
                      </div>

                      {statusCheck === 'inactive' ? (
                        <div className="rounded-lg bg-[#F9FAFB] border border-[#EAECEF] px-3 py-2.5 flex items-center justify-between gap-2">
                          <p className="text-xs text-[#525760]">
                            Este horário não está mais ativo na agenda da barbearia.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              removeLocalClientBooking(booking.id);
                              setBookings(getLocalClientBookings());
                            }}
                            className="text-xs font-semibold text-[#525760] hover:text-[#111215] underline shrink-0 cursor-pointer"
                          >
                            Remover
                          </button>
                        </div>
                      ) : insideLockWindow ? (
                        <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2.5 space-y-2">
                          <p className="text-xs text-amber-950 leading-relaxed flex items-start gap-2">
                            <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                            <span>
                              Falta menos de <strong>{minCancelHours}h</strong> para o atendimento. Para alterar ou cancelar em cima da hora, fale direto com {shopProfile.barberName}.
                            </span>
                          </p>
                          <a
                            href={contactWhatsApp}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-950 underline hover:text-amber-800"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Falar no WhatsApp</span>
                          </a>
                        </div>
                      ) : isConfirmingCancel ? (
                        <div className="rounded-lg bg-red-50 border border-red-200 p-3 space-y-2.5">
                          <p className="text-xs text-red-950 leading-relaxed">
                            Confirmar o cancelamento de{' '}
                            <strong className="font-mono tabular-nums">
                              {formatDateShortPt(booking.date)} às {booking.startTime}
                            </strong>
                            ? O horário será liberado imediatamente para outros clientes.
                          </p>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmCancelId(null)}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#525760] hover:bg-white transition-colors cursor-pointer"
                            >
                              Manter horário
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleConfirmCancel(booking)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                              <span>Sim, cancelar</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F0F1F4]">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={!canSelfManage || isBusy}
                              onClick={() => openRescheduleFor(booking)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111215] hover:bg-[#272A30] disabled:opacity-40 text-white text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Remarcar</span>
                            </button>
                            <button
                              type="button"
                              disabled={!canSelfManage || isBusy}
                              onClick={() => {
                                setErrorMsg(null);
                                setFeedback(null);
                                setConfirmCancelId(booking.id);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-[#DC2626] hover:bg-red-50 disabled:opacity-40 text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Cancelar</span>
                            </button>
                          </div>

                          <a
                            href={contactWhatsApp}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#525760] hover:text-[#111215]"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Recent history */}
            {!rescheduleBooking && pastOrCancelledBookings.length > 0 && (
              <div className="pt-2 border-t border-[#EAECEF] space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                  Histórico recente neste aparelho
                </p>
                <div className="divide-y divide-[#F0F1F4] border border-[#EAECEF] rounded-xl bg-[#FAFAFB]">
                  {pastOrCancelledBookings.map((b) => (
                    <div
                      key={b.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#111215] truncate">
                          {b.serviceNames.join(' + ')}
                        </p>
                        <p className="text-[#6B7280] font-mono tabular-nums text-[11px]">
                          {formatDateShortPt(b.date)} às {b.startTime} · R${' '}
                          {b.totalPriceReais.toFixed(2).replace('.', ',')}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          b.status === 'cancelled' ? 'text-[#DC2626]' : 'text-[#6B7280]'
                        }`}
                      >
                        {b.status === 'cancelled' ? 'Cancelado' : 'Anterior'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
