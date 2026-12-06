import { useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  Scissors,
  User,
} from 'lucide-react';
import {
  formatCurrency,
  formatDuration,
  SERVICE_CATEGORIES,
  SERVICES,
  SHOP_INFO,
} from '../data/catalog';
import {
  createAtomicBooking,
  lookupLocalClientProfile,
  subscribeSlotsForDate,
  type BookingRecord,
  type SlotRecord,
} from '../services/firestoreService';
import {
  buildBookingWhatsAppUrl,
  downloadBookingIcs,
  formatBrazilPhoneInput,
  formatDateLongPt,
  formatDateShortPt,
  getAllDayTimeSlots,
  getNextOpenDateIso,
  getRequiredSlotTimes,
  isDateOpen,
  makeSlotId,
  MONTH_NAMES,
  normalizePhoneDigits,
  parseIsoDate,
  timeToMinutes,
  toIsoDate,
  WEEKDAY_NAMES_SHORT,
  type ShopConfigData,
} from '../utils/scheduling';
import { ServiceImage } from './ServiceImage';

interface BookingWizardProps {
  shopConfig: ShopConfigData;
  selectedServiceIds: string[];
  initialStep?: 1 | 2;
  onToggleService: (serviceId: string) => void;
  onExit: (resetSelection?: boolean) => void;
}

type WizardStep = 1 | 2 | 3 | 4 | 5;

export function BookingWizard({
  shopConfig,
  selectedServiceIds,
  initialStep = 1,
  onToggleService,
  onExit,
}: BookingWizardProps) {
  const [step, setStep] = useState<WizardStep>(
    selectedServiceIds.length > 0 ? initialStep : 1
  );

  // Step 2: Date & Time
  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const tomorrowIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toIsoDate(d);
  }, []);

  const defaultDateIso = useMemo(
    () => getNextOpenDateIso(new Date(), shopConfig),
    [shopConfig]
  );

  const [selectedDate, setSelectedDate] = useState<string>(defaultDateIso);
  const [showCalendar, setShowCalendar] = useState<boolean>(false);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const d = parseIsoDate(defaultDateIso);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedTime, setSelectedTime] = useState<string>('');
  const [occupiedSlots, setOccupiedSlots] = useState<SlotRecord[]>([]);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);
  const [slotError, setSlotError] = useState<string>('');

  // Step 3 & 4: Customer Info
  const [phone, setPhone] = useState<string>('');
  const [lookingUpPhone, setLookingUpPhone] = useState<boolean>(false);
  const [isReturningClient, setIsReturningClient] = useState<boolean>(false);
  const [customerName, setCustomerName] = useState<string>('');
  const [birthDate, setBirthDate] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Step 5: Confirmed Booking
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);

  const selectedServices = useMemo(
    () => SERVICES.filter((s) => selectedServiceIds.includes(s.id)),
    [selectedServiceIds]
  );

  const totalPrice = useMemo(
    () => selectedServices.reduce((sum, s) => sum + s.priceReais, 0),
    [selectedServices]
  );

  const totalDuration = useMemo(
    () => selectedServices.reduce((sum, s) => sum + s.durationMin, 0),
    [selectedServices]
  );

  // Subscribe to real-time occupied slots for the selected date when on Step 2 or Step 4
  useEffect(() => {
    if (step !== 2 && step !== 4) return;
    setLoadingSlots(true);
    setSlotError('');
    const unsub = subscribeSlotsForDate(
      selectedDate,
      (slots) => {
        setOccupiedSlots(slots);
        setLoadingSlots(false);
      },
      () => {
        setSlotError('Não foi possível carregar os horários. Verifique sua conexão.');
        setLoadingSlots(false);
      }
    );
    return () => unsub();
  }, [selectedDate, step]);

  // Trigger celebratory confetti on Step 5
  useEffect(() => {
    if (step !== 5) return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = window.setTimeout(() => {
      confetti({
        particleCount: 70,
        spread: 65,
        origin: { y: 0.55 },
        colors: ['#16A34A', '#111215', '#2563EB', '#DC2626', '#F59E0B'],
      });
    }, 150);

    return () => window.clearTimeout(timer);
  }, [step]);

  const occupiedSlotIdSet = useMemo(
    () => new Set(occupiedSlots.map((s) => s.id)),
    [occupiedSlots]
  );

  const availableTimes = useMemo(() => {
    if (!isDateOpen(selectedDate, shopConfig)) return [];
    const allSlots = getAllDayTimeSlots(shopConfig);
    const closeMin = timeToMinutes(shopConfig.closeHour);
    const now = new Date();
    const isToday = selectedDate === toIsoDate(now);
    const nowPlusBufferMin = now.getHours() * 60 + now.getMinutes() + 15;
    const duration = Math.max(15, totalDuration || 30);

    return allSlots.filter((timeStr) => {
      const startMin = timeToMinutes(timeStr);
      if (isToday && startMin < nowPlusBufferMin) return false;

      const requiredTimes = getRequiredSlotTimes(timeStr, duration, shopConfig);
      // Ensure every needed slot falls within operating hours and is free
      for (const reqTime of requiredTimes) {
        if (timeToMinutes(reqTime) >= closeMin) return false;
        const sid = makeSlotId(selectedDate, reqTime);
        if (occupiedSlotIdSet.has(sid)) return false;
      }
      return true;
    });
  }, [selectedDate, shopConfig, occupiedSlotIdSet, totalDuration]);

  const groupedTimes = useMemo(() => {
    const manha: string[] = [];
    const tarde: string[] = [];
    const noite: string[] = [];
    for (const t of availableTimes) {
      const m = timeToMinutes(t);
      if (m < 12 * 60) manha.push(t);
      else if (m < 18 * 60) tarde.push(t);
      else noite.push(t);
    }
    return { manha, tarde, noite };
  }, [availableTimes]);

  const handleBack = () => {
    setFormError('');
    if (step === 1) {
      onExit(false);
    } else if (step === 2) {
      setStep(1);
    } else if (step === 3) {
      setStep(2);
    } else if (step === 4) {
      setStep(3);
    } else {
      onExit(true);
    }
  };

  const handlePhoneContinue = () => {
    setFormError('');
    const digits = normalizePhoneDigits(phone);
    if (digits.length < 10 || digits.length > 11) {
      setFormError('Informe um telefone válido com DDD (10 ou 11 dígitos).');
      return;
    }

    setLookingUpPhone(true);
    window.setTimeout(() => {
      const existingProfile = lookupLocalClientProfile(phone);
      if (existingProfile) {
        setIsReturningClient(true);
        if (!customerName.trim()) setCustomerName(existingProfile.name);
        if (!birthDate.trim() && existingProfile.birthDate) {
          setBirthDate(existingProfile.birthDate);
        }
      } else {
        setIsReturningClient(false);
      }
      setLookingUpPhone(false);
      setStep(4);
    }, 260);
  };

  const handleConfirmBooking = async () => {
    setFormError('');
    const trimmedName = customerName.trim();
    const digits = normalizePhoneDigits(phone);

    if (trimmedName.length < 2) {
      setFormError('Informe seu nome completo para confirmar o horário.');
      return;
    }
    if (digits.length < 10 || digits.length > 11) {
      setFormError('Informe um telefone válido com DDD.');
      return;
    }
    if (selectedServices.length === 0 || !selectedTime) {
      setFormError('Selecione ao menos um serviço e um horário.');
      return;
    }

    const requiredTimes = getRequiredSlotTimes(selectedTime, totalDuration, shopConfig);
    // Pre-check client-side against live snapshot
    const hasConflict = requiredTimes.some((t) =>
      occupiedSlotIdSet.has(makeSlotId(selectedDate, t))
    );
    if (hasConflict) {
      setFormError(
        'Este horário acabou de ser reservado por outro cliente. Escolha outro horário disponível.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const created = await createAtomicBooking({
        customerName: trimmedName,
        customerPhone: phone,
        customerBirthDate: birthDate.trim() || undefined,
        notes: notes.trim() || undefined,
        serviceIds: selectedServices.map((s) => s.id),
        serviceNames: selectedServices.map((s) => s.name),
        totalPriceReais: totalPrice,
        totalDurationMin: totalDuration,
        date: selectedDate,
        startTime: selectedTime,
        requiredTimes,
      });
      setConfirmedBooking(created);
      setStep(5);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg.includes('Missing or insufficient permissions') || msg.includes('ALREADY_EXISTS')) {
        setFormError(
          'Esse horário acabou de ficar indisponível. Volte e selecione outro horário livre.'
        );
      } else {
        setFormError(
          'Não foi possível salvar seu agendamento agora. Tente novamente em instantes.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Calendar grid helper
  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (string | null)[] = [];
    for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push(toIsoDate(new Date(year, month, day, 12, 0, 0)));
    }
    return cells;
  }, [calendarMonth]);

  const isTodayOpen = isDateOpen(todayIso, shopConfig);
  const isTomorrowOpen = isDateOpen(tomorrowIso, shopConfig);
  const isCustomDateSelected = selectedDate !== todayIso && selectedDate !== tomorrowIso;

  return (
    <div className="min-h-screen bg-[#F4F5F7] flex flex-col">
      {/* Sticky Dark Top App Bar (Steps 1–4, identical to reference video) */}
      {step !== 5 && (
        <header className="sticky top-0 z-30 bg-[#111215] text-white border-b border-white/10">
          <div className="max-w-2xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={handleBack}
                aria-label="Voltar"
                className="w-10 h-10 -ml-1.5 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-base font-bold leading-tight truncate">
                  Agendar
                </h1>
                <p className="text-xs text-white/75 font-mono tabular-nums truncate">
                  {selectedServices.length === 0
                    ? 'Escolha os serviços'
                    : `${selectedServices.length} ${
                        selectedServices.length === 1 ? 'serviço' : 'serviços'
                      } · ${formatCurrency(totalPrice)} · ${formatDuration(totalDuration)}`}
                </p>
              </div>
            </div>

            <div className="w-9 h-9 rounded-full bg-white p-0.5 shrink-0 overflow-hidden">
              <img
                src={SHOP_INFO.logoImage}
                alt="Barbearia Maicon Douglas"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-full"
              />
            </div>
          </div>
        </header>
      )}

      {/* Main Centered Container */}
      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-5 pb-28">
        {/* Summary Strip on Steps 2, 3, 4 */}
        {(step === 2 || step === 3 || step === 4) && (
          <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#52525B] bg-white rounded-xl border border-[#E5E7EB] px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 font-medium text-[#111215] hover:underline cursor-pointer"
            >
              <Scissors className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-[200px] sm:max-w-xs">
                {selectedServices.map((s) => s.name).join(' + ')}
              </span>
              <span className="font-mono tabular-nums text-[#52525B]">
                · {formatCurrency(totalPrice)}
              </span>
            </button>
            <span className="text-[#D4D4D8]" aria-hidden="true">
              |
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-[#111215]">
              <User className="w-3.5 h-3.5" aria-hidden="true" />
              {SHOP_INFO.barberName}
            </span>
            {(step === 3 || step === 4) && selectedTime && (
              <>
                <span className="text-[#D4D4D8]" aria-hidden="true">
                  |
                </span>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-[#111215] hover:underline cursor-pointer"
                >
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                  {formatDateShortPt(selectedDate)} · {selectedTime}
                </button>
              </>
            )}
          </div>
        )}

        {/* ==================== STEP 1: SELECT SERVICES ==================== */}
        {step === 1 && (
          <div className="space-y-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#111215]">
                Quais serviços?
              </h2>
              <p className="mt-1 text-sm text-[#52525B]">
                Você pode escolher mais de um — eles serão agendados em sequência.
              </p>
            </div>

            {SERVICE_CATEGORIES.map((category) => {
              const items = SERVICES.filter((s) => s.categoryId === category.id);
              return (
                <div key={category.id} className="space-y-2.5">
                  <div className="inline-flex items-center gap-1.5 bg-[#111215] text-white text-xs font-semibold px-3 py-1.5 rounded-lg">
                    <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{category.title}</span>
                  </div>

                  <div className="space-y-2">
                    {items.map((service) => {
                      const checked = selectedServiceIds.includes(service.id);
                      return (
                        <button
                          key={service.id}
                          type="button"
                          onClick={() => onToggleService(service.id)}
                          aria-pressed={checked}
                          className={`w-full text-left p-3.5 rounded-2xl bg-white border-2 flex items-center gap-3.5 transition-all cursor-pointer ${
                            checked
                              ? 'border-[#111215] shadow-xs'
                              : 'border-[#E5E7EB] hover:border-[#D4D4D8]'
                          }`}
                        >
                          <ServiceImage
                            src={service.imageUrl}
                            alt={service.name}
                            className="w-14 h-14 rounded-xl shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="font-display text-sm sm:text-base font-bold text-[#111215] truncate">
                              {service.name}
                            </p>
                            <p className="mt-0.5 text-xs sm:text-sm text-[#52525B] font-mono tabular-nums">
                              {formatCurrency(service.priceReais)} · {formatDuration(service.durationMin)}
                            </p>
                          </div>
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border-2 transition-colors ${
                              checked
                                ? 'bg-[#111215] border-[#111215] text-white'
                                : 'border-[#D4D4D8] bg-white'
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ==================== STEP 2: CHOOSE DATE & TIME ==================== */}
        {step === 2 && (
          <div className="space-y-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#111215]">
                Escolha o dia com {SHOP_INFO.barberName}
              </h2>
              <p className="mt-1 text-sm text-[#52525B]">
                Selecione hoje, amanhã ou toque em “Outro dia” para abrir o calendário.
              </p>
            </div>

            {/* Quick Date Buttons Card */}
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!isTodayOpen}
                  onClick={() => {
                    setSelectedDate(todayIso);
                    setShowCalendar(false);
                  }}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-semibold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    selectedDate === todayIso && !showCalendar
                      ? 'bg-[#111215] text-white border-[#111215]'
                      : 'bg-white text-[#111215] border-[#E5E7EB] hover:bg-[#F4F5F7]'
                  }`}
                >
                  Hoje
                </button>

                <button
                  type="button"
                  disabled={!isTomorrowOpen}
                  onClick={() => {
                    setSelectedDate(tomorrowIso);
                    setShowCalendar(false);
                  }}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-semibold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    selectedDate === tomorrowIso && !showCalendar
                      ? 'bg-[#111215] text-white border-[#111215]'
                      : 'bg-white text-[#111215] border-[#E5E7EB] hover:bg-[#F4F5F7]'
                  }`}
                >
                  Amanhã
                </button>

                {isCustomDateSelected && (
                  <button
                    type="button"
                    onClick={() => setShowCalendar((v) => !v)}
                    className="min-h-[42px] px-4 py-2 rounded-xl text-sm font-semibold font-mono tabular-nums bg-[#111215] text-white border border-[#111215] cursor-pointer"
                  >
                    {selectedDate.split('-').reverse().join('/')}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowCalendar((v) => !v)}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    showCalendar
                      ? 'bg-[#111215] text-white border-[#111215]'
                      : 'bg-white text-[#111215] border-[#E5E7EB] hover:bg-[#F4F5F7]'
                  }`}
                >
                  <Calendar className="w-4 h-4" aria-hidden="true" />
                  Outro dia
                </button>
              </div>

              {/* Expandable Interactive Calendar */}
              {showCalendar && (
                <div className="pt-2 border-t border-[#F0F1F3]">
                  <div className="flex items-center justify-between mb-3">
                    <button
                      type="button"
                      onClick={() =>
                        setCalendarMonth(
                          new Date(
                            calendarMonth.getFullYear(),
                            calendarMonth.getMonth() - 1,
                            1
                          )
                        )
                      }
                      aria-label="Mês anterior"
                      className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#F4F5F7] text-[#111215] cursor-pointer"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <span className="font-display text-sm font-bold text-[#111215]">
                      {MONTH_NAMES[calendarMonth.getMonth()]} {calendarMonth.getFullYear()}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCalendarMonth(
                          new Date(
                            calendarMonth.getFullYear(),
                            calendarMonth.getMonth() + 1,
                            1
                          )
                        )
                      }
                      aria-label="Próximo mês"
                      className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-[#F4F5F7] text-[#111215] cursor-pointer"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-[#71717A] mb-1.5">
                    {WEEKDAY_NAMES_SHORT.map((d) => (
                      <div key={d} className="py-1">
                        {d}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {calendarDays.map((iso, idx) => {
                      if (!iso) return <div key={`empty-${idx}`} />;
                      const isPast = iso < todayIso;
                      const open = isDateOpen(iso, shopConfig);
                      const disabled = isPast || !open;
                      const isSelected = iso === selectedDate;
                      const dayNum = Number(iso.split('-')[2]);

                      return (
                        <button
                          key={iso}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            setSelectedDate(iso);
                            setShowCalendar(false);
                          }}
                          className={`h-10 rounded-xl text-sm font-mono tabular-nums font-medium transition-colors ${
                            isSelected
                              ? 'bg-[#111215] text-white font-bold'
                              : disabled
                              ? 'text-[#D4D4D8] cursor-not-allowed'
                              : 'text-[#111215] hover:bg-[#F4F5F7] cursor-pointer'
                          }`}
                        >
                          {dayNum}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-2.5 text-xs text-[#71717A] text-center">
                    Domingos e Segundas estão fechados conforme horário da barbearia.
                  </p>
                </div>
              )}
            </div>

            {/* Available Time Slots Card */}
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 sm:p-5 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-[#111215]">
                  {formatDateLongPt(selectedDate)}
                </h3>
                <span className="text-xs text-[#71717A] font-mono tabular-nums">
                  {formatDuration(totalDuration)}
                </span>
              </div>

              {slotError && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{slotError}</span>
                </div>
              )}

              {loadingSlots ? (
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-11 rounded-xl bg-[#F4F5F7] animate-pulse"
                    />
                  ))}
                </div>
              ) : !isDateOpen(selectedDate, shopConfig) ? (
                <div className="py-8 text-center">
                  <p className="text-sm font-semibold text-[#111215]">
                    Barbearia fechada neste dia
                  </p>
                  <p className="mt-1 text-xs text-[#71717A]">
                    Toque em “Outro dia” para escolher de Terça a Sábado.
                  </p>
                </div>
              ) : availableTimes.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-sm font-semibold text-[#111215]">
                    Sem horários livres para esta data
                  </p>
                  <p className="mt-1 text-xs text-[#71717A]">
                    Todos os horários já foram preenchidos ou encerraram por hoje. Escolha outro dia acima.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {(
                    [
                      { label: 'Manhã', items: groupedTimes.manha },
                      { label: 'Tarde', items: groupedTimes.tarde },
                      { label: 'Noite', items: groupedTimes.noite },
                    ] as const
                  ).map(
                    (period) =>
                      period.items.length > 0 && (
                        <div key={period.label} className="space-y-2.5">
                          <p className="text-xs font-semibold text-[#71717A] flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{period.label}</span>
                          </p>
                          <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                            {period.items.map((timeStr) => {
                              const active = selectedTime === timeStr;
                              return (
                                <button
                                  key={timeStr}
                                  type="button"
                                  onClick={() => {
                                    setSelectedTime(timeStr);
                                    setStep(3);
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                  }}
                                  className={`min-h-[44px] rounded-xl border text-sm font-mono tabular-nums font-semibold transition-all active:scale-[0.97] cursor-pointer ${
                                    active
                                      ? 'bg-[#111215] text-white border-[#111215]'
                                      : 'bg-white text-[#111215] border-[#E5E7EB] hover:border-[#111215] hover:bg-[#FAFAFB]'
                                  }`}
                                >
                                  {timeStr}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== STEP 3: PHONE IDENTIFICATION ==================== */}
        {step === 3 && (
          <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="font-display text-xl font-bold text-[#111215]">
                Quase lá!
              </h2>
              <p className="mt-1 text-sm text-[#52525B] leading-relaxed">
                Informe seu telefone para continuar. Se você já agendou neste aparelho, agilizamos seu cadastro automaticamente.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handlePhoneContinue();
              }}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="booking-phone"
                  className="block text-sm font-semibold text-[#111215] mb-1.5"
                >
                  Telefone (com DDD)
                </label>
                <div className="flex items-center rounded-xl border-2 border-[#D4D4D8] focus-within:border-[#111215] bg-white overflow-hidden transition-colors">
                  <div className="px-3.5 py-3 bg-[#F4F5F7] border-r border-[#E5E7EB] text-sm font-semibold text-[#111215] flex items-center gap-1.5 shrink-0 select-none">
                    <span className="text-xs font-mono">BR</span>
                    <span className="font-mono">+55</span>
                  </div>
                  <input
                    id="booking-phone"
                    type="tel"
                    inputMode="tel"
                    autoFocus
                    placeholder="(11) 99999-9999"
                    value={phone}
                    onChange={(e) => {
                      setFormError('');
                      setPhone(formatBrazilPhoneInput(e.target.value));
                    }}
                    className="w-full px-3.5 py-3 text-base font-mono tabular-nums text-[#111215] placeholder:text-[#A1A1AA] focus:outline-none"
                  />
                </div>
              </div>

              {formError && (
                <p className="text-xs font-medium text-red-600 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={lookingUpPhone}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#111215] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#27272A] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {lookingUpPhone ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Buscando...
                  </>
                ) : (
                  <>
                    Continuar
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        )}

        {/* ==================== STEP 4: CONFIRM BOOKING ==================== */}
        {step === 4 && (
          <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
            <h2 className="font-display text-xl font-bold text-[#111215]">
              Confirme seu agendamento
            </h2>

            {/* Structured Summary Box */}
            <div className="rounded-xl bg-[#F4F5F7] p-4 space-y-2 text-sm text-[#111215]">
              <div className="flex items-start gap-2.5">
                <Scissors className="w-4 h-4 text-[#52525B] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <span className="font-semibold">
                    {selectedServices.map((s) => s.name).join(' + ')}
                  </span>
                  <span className="ml-2 text-xs text-[#71717A] font-mono tabular-nums">
                    {formatDuration(totalDuration)}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <User className="w-4 h-4 text-[#52525B] shrink-0" aria-hidden="true" />
                <span>{SHOP_INFO.barberName}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Calendar className="w-4 h-4 text-[#52525B] shrink-0" aria-hidden="true" />
                <span className="font-medium">
                  {formatDateLongPt(selectedDate)} ·{' '}
                  <span className="font-mono tabular-nums">{selectedTime}</span>
                </span>
              </div>
              <div className="flex items-center gap-2.5 pt-1 border-t border-[#E5E7EB]">
                <span className="font-mono tabular-nums font-bold text-base text-[#111215]">
                  {formatCurrency(totalPrice)}
                </span>
                <span className="text-xs text-[#71717A]">
                  · Pagamento no local
                </span>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleConfirmBooking();
              }}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="confirm-name"
                  className="block text-sm font-semibold text-[#111215] mb-1.5"
                >
                  Nome completo
                </label>
                <input
                  id="confirm-name"
                  type="text"
                  required
                  maxLength={80}
                  placeholder="Seu nome e sobrenome"
                  value={customerName}
                  onChange={(e) => {
                    setFormError('');
                    setCustomerName(e.target.value);
                  }}
                  className="w-full px-3.5 py-3 rounded-xl border border-[#D4D4D8] focus:border-[#111215] focus:outline-none text-sm text-[#111215]"
                />
              </div>

              <div>
                <label
                  htmlFor="confirm-phone"
                  className="block text-sm font-semibold text-[#111215] mb-1.5"
                >
                  Telefone
                </label>
                <div className="flex items-center rounded-xl border border-[#D4D4D8] focus-within:border-[#111215] overflow-hidden">
                  <div className="px-3 py-3 bg-[#F4F5F7] border-r border-[#E5E7EB] text-xs font-mono font-semibold text-[#111215]">
                    BR +55
                  </div>
                  <input
                    id="confirm-phone"
                    type="tel"
                    inputMode="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(formatBrazilPhoneInput(e.target.value))}
                    className="w-full px-3.5 py-3 text-sm font-mono tabular-nums text-[#111215] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="confirm-birth"
                  className="block text-sm font-semibold text-[#111215] mb-1.5"
                >
                  Data de nascimento <span className="font-normal text-[#71717A]">(opcional)</span>
                </label>
                <input
                  id="confirm-birth"
                  type="text"
                  maxLength={20}
                  placeholder="Ex: 24/03/2001"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full px-3.5 py-3 rounded-xl border border-[#D4D4D8] focus:border-[#111215] focus:outline-none text-sm text-[#111215]"
                />
              </div>

              <div>
                <label
                  htmlFor="confirm-notes"
                  className="block text-sm font-semibold text-[#111215] mb-1.5"
                >
                  Observações <span className="font-normal text-[#71717A]">(opcional)</span>
                </label>
                <textarea
                  id="confirm-notes"
                  rows={2}
                  maxLength={300}
                  placeholder="Ex: degradê navalhado, risco lateral, preferência de horário..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] focus:border-[#111215] focus:outline-none text-sm text-[#111215] resize-none"
                />
              </div>

              {isReturningClient && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-center">
                  <p className="text-xs font-bold text-emerald-800">
                    Bem-vindo(a) de volta!
                  </p>
                  <p className="text-xs text-emerald-700 mt-0.5">
                    Confira seus dados antes de confirmar.
                  </p>
                </div>
              )}

              {formError && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p>{formError}</p>
                    {formError.includes('horário') && (
                      <button
                        type="button"
                        onClick={() => {
                          setFormError('');
                          setStep(2);
                        }}
                        className="mt-1.5 underline font-semibold cursor-pointer"
                      >
                        Escolher outro horário
                      </button>
                    )}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#111215] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#27272A] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Confirmando...
                  </>
                ) : (
                  'Confirmar agendamento'
                )}
              </button>
            </form>
          </div>
        )}

        {/* ==================== STEP 5: SUCCESS SCREEN ==================== */}
        {step === 5 && confirmedBooking && (
          <div className="pt-4 sm:pt-8 space-y-5">
            <div className="text-center space-y-2">
              <div className="w-16 h-16 rounded-full bg-[#16A34A] text-white flex items-center justify-center mx-auto shadow-lg shadow-emerald-600/25">
                <Check className="w-9 h-9 stroke-[3]" />
              </div>
              <h1 className="font-display text-2xl font-extrabold text-[#111215]">
                Agendamento confirmado!
              </h1>
              <p className="text-sm text-[#52525B]">
                Guarde estas informações — te esperamos lá.
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-3.5 text-sm shadow-2xs">
              <div className="flex items-start gap-3">
                <Scissors className="w-4 h-4 text-[#111215] shrink-0 mt-0.5" aria-hidden="true" />
                <p className="font-display font-bold text-[#111215]">
                  {SHOP_INFO.brandName}
                </p>
              </div>

              <div className="flex items-start gap-3 text-[#3F3F46]">
                <MapPin className="w-4 h-4 text-[#52525B] shrink-0 mt-0.5" aria-hidden="true" />
                <p className="leading-snug">
                  {SHOP_INFO.addressShort} —{' '}
                  <a
                    href={SHOP_INFO.mapsDirectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#111215] underline underline-offset-2 inline-flex items-center gap-0.5 hover:text-[#27272A]"
                  >
                    ver no mapa
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </p>
              </div>

              <div className="flex items-center gap-3 text-[#111215]">
                <Calendar className="w-4 h-4 text-[#52525B] shrink-0" aria-hidden="true" />
                <span className="font-semibold">
                  {formatDateLongPt(confirmedBooking.date)} ·{' '}
                  <span className="font-mono tabular-nums">{confirmedBooking.startTime}</span>
                </span>
              </div>

              <div className="flex items-start gap-3 text-[#111215]">
                <Clock className="w-4 h-4 text-[#52525B] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <span>{confirmedBooking.serviceNames.join(' + ')}</span>
                  <span className="ml-2 text-xs text-[#71717A] font-mono tabular-nums">
                    {formatDuration(confirmedBooking.totalDurationMin)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 text-[#111215]">
                <User className="w-4 h-4 text-[#52525B] shrink-0" aria-hidden="true" />
                <span>{confirmedBooking.barberName}</span>
              </div>

              <div className="pt-2.5 border-t border-[#F0F1F3] flex items-center justify-between">
                <span className="text-xs text-[#71717A]">Valor total</span>
                <span className="font-mono tabular-nums text-base font-bold text-[#111215]">
                  {formatCurrency(confirmedBooking.totalPriceReais)}
                </span>
              </div>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() =>
                  downloadBookingIcs({
                    bookingId: confirmedBooking.id,
                    serviceNames: confirmedBooking.serviceNames,
                    dateIso: confirmedBooking.date,
                    startTime: confirmedBooking.startTime,
                    durationMin: confirmedBooking.totalDurationMin,
                    totalPriceReais: confirmedBooking.totalPriceReais,
                  })
                }
                className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#111215] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#27272A] active:scale-[0.98] transition-all cursor-pointer"
              >
                <CalendarPlus className="w-4 h-4" aria-hidden="true" />
                Adicionar à Agenda (.ics)
              </button>

              <p className="text-center text-xs text-[#71717A] pt-1">
                Envie seu comprovante ou avise se precisar remarcar pelo WhatsApp:
              </p>

              <a
                href={buildBookingWhatsAppUrl({
                  customerName: confirmedBooking.customerName,
                  serviceNames: confirmedBooking.serviceNames,
                  dateIso: confirmedBooking.date,
                  startTime: confirmedBooking.startTime,
                  totalPriceReais: confirmedBooking.totalPriceReais,
                  notes: confirmedBooking.notes,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#16A34A] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#15803D] active:scale-[0.98] transition-all"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                Chamar no WhatsApp
              </a>

              <button
                type="button"
                onClick={() => onExit(true)}
                className="w-full min-h-[44px] text-sm font-semibold text-[#52525B] hover:text-[#111215] transition-colors cursor-pointer"
              >
                Voltar ao início
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Step 1 Sticky Bottom CTA */}
      {step === 1 && (
        <div className="fixed bottom-0 inset-x-0 z-30 p-3.5 bg-gradient-to-t from-[#F4F5F7] via-[#F4F5F7]/95 to-transparent">
          <div className="max-w-2xl mx-auto">
            <button
              type="button"
              disabled={selectedServices.length === 0}
              onClick={() => {
                setStep(2);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#111215] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xl shadow-black/15 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#27272A] active:scale-[0.98] transition-all cursor-pointer"
            >
              <span>
                {selectedServices.length === 0
                  ? 'Selecione ao menos 1 serviço'
                  : `Continuar · ${formatCurrency(totalPrice)}`}
              </span>
              {selectedServices.length > 0 && <ArrowRight className="w-4 h-4" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
