import { DEFAULT_SHOP_PROFILE, type ShopProfileData } from '../data/catalog';

export type NoticeTone = 'promo' | 'price' | 'holiday' | 'info';
export type ReminderLeadMinutes = 30 | 60 | 120 | 1440;

export const REMINDER_LEAD_OPTIONS: {
  minutes: ReminderLeadMinutes;
  shortLabel: string;
  longLabel: string;
}[] = [
  { minutes: 30, shortLabel: '30 min', longLabel: '30 minutos antes' },
  { minutes: 60, shortLabel: '1 hora', longLabel: '1 hora antes' },
  { minutes: 120, shortLabel: '2 horas', longLabel: '2 horas antes' },
  { minutes: 1440, shortLabel: '1 dia', longLabel: '1 dia antes' },
];

export const DEFAULT_REMINDER_TEMPLATE =
  'Olá {nome}! Passando para lembrar do seu horário na Barbearia Maicon Douglas no dia {data} às {horario} ({servicos}). Endereço: {endereco}. Qualquer imprevisto, é só avisar por aqui!';

export const REMINDER_TEMPLATE_TOKENS = [
  { token: '{nome}', label: 'Nome' },
  { token: '{data}', label: 'Data' },
  { token: '{horario}', label: 'Horário' },
  { token: '{servicos}', label: 'Serviços' },
  { token: '{barbeiro}', label: 'Barbeiro' },
  { token: '{endereco}', label: 'Endereço' },
  { token: '{antecedencia}', label: 'Antecedência' },
] as const;

export function normalizeReminderLeadMinutes(val: unknown): ReminderLeadMinutes {
  if (val === 30 || val === 60 || val === 120 || val === 1440) {
    return val;
  }
  return 120;
}

export function getReminderLeadLabel(minutes: ReminderLeadMinutes): string {
  return (
    REMINDER_LEAD_OPTIONS.find((opt) => opt.minutes === minutes)?.longLabel ??
    '2 horas antes'
  );
}

export interface DateScheduleOverride {
  date: string; // YYYY-MM-DD
  isOpen: boolean;
  openHour: string; // HH:MM
  closeHour: string; // HH:MM
  label?: string;
}

export interface EffectiveDaySchedule {
  isOpen: boolean;
  openHour: string;
  closeHour: string;
  isSpecial: boolean;
  label?: string;
}

export type MinCancelHours = 0 | 1 | 2 | 4 | 12 | 24;

export const MIN_CANCEL_HOURS_OPTIONS: {
  hours: MinCancelHours;
  shortLabel: string;
  longLabel: string;
}[] = [
  { hours: 0, shortLabel: 'Livre', longLabel: 'A qualquer momento' },
  { hours: 1, shortLabel: '1 hora', longLabel: 'Até 1 hora antes' },
  { hours: 2, shortLabel: '2 horas', longLabel: 'Até 2 horas antes' },
  { hours: 4, shortLabel: '4 horas', longLabel: 'Até 4 horas antes' },
  { hours: 12, shortLabel: '12 horas', longLabel: 'Até 12 horas antes' },
  { hours: 24, shortLabel: '24 horas', longLabel: 'Até 24 horas antes' },
];

export function normalizeMinCancelHours(val: unknown): MinCancelHours {
  if (val === 0 || val === 1 || val === 2 || val === 4 || val === 12 || val === 24) {
    return val;
  }
  return 2;
}

export function getMinCancelHoursLabel(hours: MinCancelHours): string {
  return (
    MIN_CANCEL_HOURS_OPTIONS.find((opt) => opt.hours === hours)?.longLabel ??
    'Até 2 horas antes'
  );
}

export interface ShopConfigData {
  openDays: number[];
  openHour: string;
  closeHour: string;
  slotIntervalMin: number;
  notice?: string;
  noticeEnabled?: boolean;
  noticeTone?: NoticeTone;
  noticeLabel?: string;
  soundAlerts?: boolean;
  reminderEnabled?: boolean;
  reminderLeadMinutes?: ReminderLeadMinutes;
  reminderMessageTemplate?: string;
  barberPreAlertEnabled?: boolean;
  minCancelHours?: MinCancelHours;
  dateOverrides?: DateScheduleOverride[];
}

export const DEFAULT_SHOP_CONFIG: ShopConfigData = {
  openDays: [2, 3, 4, 5, 6], // Terça a Sábado
  openHour: '09:00',
  closeHour: '20:00',
  slotIntervalMin: 30,
  notice: '',
  noticeEnabled: false,
  noticeTone: 'info',
  noticeLabel: '',
  soundAlerts: true,
  reminderEnabled: true,
  reminderLeadMinutes: 120,
  reminderMessageTemplate: DEFAULT_REMINDER_TEMPLATE,
  barberPreAlertEnabled: true,
  minCancelHours: 2,
  dateOverrides: [],
};

export interface NoticeToneVisual {
  id: NoticeTone;
  name: string;
  defaultLabel: string;
  description: string;
  barClass: string;
  labelClass: string;
  iconClass: string;
  swatchClass: string;
}

export const NOTICE_TONE_META: Record<NoticeTone, NoticeToneVisual> = {
  promo: {
    id: 'promo',
    name: 'Promoção',
    defaultLabel: 'Promoção',
    description: 'Ofertas, combos com desconto e campanhas',
    barClass: 'bg-[#FEF3C7] text-[#78350F] border-b border-[#F59E0B]/35',
    labelClass: 'text-[#92400E] font-bold',
    iconClass: 'text-[#B45309]',
    swatchClass: 'bg-[#D97706]',
  },
  price: {
    id: 'price',
    name: 'Reajuste / Valores',
    defaultLabel: 'Aviso de Valores',
    description: 'Atualização de tabela ou mudança de preço',
    barClass: 'bg-[#FFEDD5] text-[#7C2D12] border-b border-[#EA580C]/30',
    labelClass: 'text-[#9A3412] font-bold',
    iconClass: 'text-[#C2410C]',
    swatchClass: 'bg-[#EA580C]',
  },
  holiday: {
    id: 'holiday',
    name: 'Feriado / Horário',
    defaultLabel: 'Horário Especial',
    description: 'Feriados, domingos ou horário reduzido',
    barClass: 'bg-[#E0F2FE] text-[#0C4A6E] border-b border-[#0284C7]/25',
    labelClass: 'text-[#075985] font-bold',
    iconClass: 'text-[#0369A1]',
    swatchClass: 'bg-[#0284C7]',
  },
  info: {
    id: 'info',
    name: 'Aviso Geral',
    defaultLabel: 'Aviso',
    description: 'Comunicados gerais, recesso ou recados',
    barClass: 'bg-[#18181B] text-white border-b border-white/10',
    labelClass: 'text-amber-300 font-bold',
    iconClass: 'text-amber-300',
    swatchClass: 'bg-[#18181B]',
  },
};

export interface NoticePreset {
  id: string;
  title: string;
  tone: NoticeTone;
  label: string;
  text: string;
}

export const NOTICE_PRESETS: NoticePreset[] = [
  {
    id: 'promo-combo',
    title: 'Promoção de corte',
    tone: 'promo',
    label: 'Promoção',
    text: 'Promoção especial: Corte + Barba de R$ 65 por R$ 55 nesta semana!',
  },
  {
    id: 'reajuste-corte',
    title: 'Reajuste de valor',
    tone: 'price',
    label: 'Novo valor',
    text: 'A partir do próximo mês, o corte passa de R$ 40 para R$ 45. Agradecemos a preferência!',
  },
  {
    id: 'feriado-reduzido',
    title: 'Feriado / horário reduzido',
    tone: 'holiday',
    label: 'Horário especial',
    text: 'Feriado e domingo atendimento reduzido — garanta seu horário antecipado.',
  },
  {
    id: 'recesso',
    title: 'Recesso / fechado',
    tone: 'info',
    label: 'Comunicado',
    text: 'Estaremos fechados no feriado e retornamos normalmente no dia seguinte às 09h.',
  },
];

export function isNoticeBannerVisible(config: ShopConfigData): boolean {
  const hasText = Boolean(config.notice && config.notice.trim().length > 0);
  if (!hasText) return false;
  return config.noticeEnabled !== false;
}

export const WEEKDAY_NAMES_FULL = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
] as const;

export const WEEKDAY_NAMES_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

export function toIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

export function formatDateLongPt(iso: string): string {
  const d = parseIsoDate(iso);
  const weekday = WEEKDAY_NAMES_FULL[d.getDay()];
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${weekday}, ${day}/${month}/${year}`;
}

export function formatDateShortPt(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMin: number): string {
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function makeSlotId(dateIso: string, timeHHMM: string): string {
  return `${dateIso}_${timeHHMM.replace(':', '-')}`;
}

export function getEffectiveScheduleForDate(
  dateIso: string,
  config: ShopConfigData
): EffectiveDaySchedule {
  const override = config.dateOverrides?.find((item) => item.date === dateIso);
  if (override) {
    return {
      isOpen: override.isOpen,
      openHour: override.openHour || config.openHour,
      closeHour: override.closeHour || config.closeHour,
      isSpecial: true,
      label: override.label?.trim() || undefined,
    };
  }
  const d = parseIsoDate(dateIso);
  return {
    isOpen: config.openDays.includes(d.getDay()),
    openHour: config.openHour,
    closeHour: config.closeHour,
    isSpecial: false,
  };
}

export function expandDateRangeIso(
  startIso: string,
  endIso?: string,
  maxDays = 14
): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startIso)) return [];
  const finalEnd = endIso && /^\d{4}-\d{2}-\d{2}$/.test(endIso) ? endIso : startIso;
  if (finalEnd < startIso) return [];

  const result: string[] = [];
  const cursor = parseIsoDate(startIso);
  for (let i = 0; i < maxDays; i++) {
    const iso = toIsoDate(cursor);
    result.push(iso);
    if (iso >= finalEnd) break;
    cursor.setDate(cursor.getDate() + 1);
  }
  return result;
}

export function getAllDayTimeSlots(config: ShopConfigData, dateIso?: string): string[] {
  const schedule = dateIso
    ? getEffectiveScheduleForDate(dateIso, config)
    : {
        isOpen: true,
        openHour: config.openHour,
        closeHour: config.closeHour,
      };
  if (dateIso && !schedule.isOpen) return [];
  const start = timeToMinutes(schedule.openHour);
  const end = timeToMinutes(schedule.closeHour);
  const step = config.slotIntervalMin || 30;
  const slots: string[] = [];
  for (let t = start; t < end; t += step) {
    slots.push(minutesToTime(t));
  }
  return slots;
}

export function getRequiredSlotTimes(
  startTime: string,
  durationMin: number,
  config: ShopConfigData
): string[] {
  const step = config.slotIntervalMin || 30;
  const slotsNeeded = Math.max(1, Math.ceil(durationMin / step));
  const startMin = timeToMinutes(startTime);
  const result: string[] = [];
  for (let i = 0; i < slotsNeeded; i++) {
    result.push(minutesToTime(startMin + i * step));
  }
  return result;
}

export function isDateOpen(dateIso: string, config: ShopConfigData): boolean {
  return getEffectiveScheduleForDate(dateIso, config).isOpen;
}

export function getNextOpenDateIso(fromDate: Date, config: ShopConfigData): string {
  const cursor = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate(), 12, 0, 0);
  const todayIso = toIsoDate(cursor);
  const nowMinutes = fromDate.getHours() * 60 + fromDate.getMinutes();

  for (let i = 0; i < 45; i++) {
    const iso = toIsoDate(cursor);
    const schedule = getEffectiveScheduleForDate(iso, config);
    if (schedule.isOpen) {
      const closeMinutes = timeToMinutes(schedule.closeHour);
      if (iso !== todayIso || nowMinutes < closeMinutes - 30) {
        return iso;
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return todayIso;
}

export function getLiveOpenStatus(config: ShopConfigData): {
  isOpenNow: boolean;
  label: string;
} {
  const now = new Date();
  const todayIso = toIsoDate(now);
  const todaySchedule = getEffectiveScheduleForDate(todayIso, config);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const openMin = timeToMinutes(todaySchedule.openHour);
  const closeMin = timeToMinutes(todaySchedule.closeHour);

  if (todaySchedule.isOpen && nowMin >= openMin && nowMin < closeMin) {
    return {
      isOpenNow: true,
      label: todaySchedule.isSpecial
        ? `Aberto hoje até ${todaySchedule.closeHour} · horário especial`
        : `Aberto hoje até ${todaySchedule.closeHour}`,
    };
  }

  if (todaySchedule.isOpen && nowMin < openMin) {
    return {
      isOpenNow: false,
      label: todaySchedule.isSpecial
        ? `Abre hoje às ${todaySchedule.openHour} · horário especial`
        : `Abre hoje às ${todaySchedule.openHour}`,
    };
  }

  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12, 0, 0);
  for (let i = 0; i < 14; i++) {
    const iso = toIsoDate(cursor);
    const nextSchedule = getEffectiveScheduleForDate(iso, config);
    if (nextSchedule.isOpen) {
      const dayLabel = i === 0 ? 'amanhã' : WEEKDAY_NAMES_FULL[cursor.getDay()];
      return {
        isOpenNow: false,
        label: `Fechado agora · Abre ${dayLabel.toLowerCase()} às ${nextSchedule.openHour}`,
      };
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return {
    isOpenNow: false,
    label: `Atendimento das ${config.openHour} às ${config.closeHour}`,
  };
}

export function formatBrazilPhoneInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function formatWhatsappDisplayFromDigits(digitsRaw: string): string {
  const digits = digitsRaw.replace(/\D/g, '');
  const local = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
  return formatBrazilPhoneInput(local) || DEFAULT_SHOP_PROFILE.whatsappDisplay;
}

export function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

export function buildBookingWhatsAppMessage(
  params: {
    customerName: string;
    customerPhone: string;
    serviceNames: string[];
    dateIso: string;
    startTime: string;
    totalPriceReais: number;
    notes?: string;
  },
  profile: ShopProfileData = DEFAULT_SHOP_PROFILE
): string {
  const dateFormatted = formatDateLongPt(params.dateIso);
  const servicesText = params.serviceNames.join(' + ');
  const priceText = `R$ ${params.totalPriceReais.toFixed(2).replace('.', ',')}`;
  const lines = [
    `*NOVO AGENDAMENTO - ${profile.brandName}*`,
    ``,
    `*Nome:* ${params.customerName}`,
    `*Telefone:* ${params.customerPhone}`,
    `*Serviços:* ${servicesText}`,
    `*Data:* ${dateFormatted} às ${params.startTime}`,
    `*Valor total:* ${priceText}`,
  ];
  if (params.notes && params.notes.trim()) {
    lines.push(`*Observações:* ${params.notes.trim()}`);
  }
  return lines.join('\n');
}

export function buildBookingWhatsAppUrl(
  params: {
    customerName: string;
    customerPhone: string;
    serviceNames: string[];
    dateIso: string;
    startTime: string;
    totalPriceReais: number;
    notes?: string;
  },
  profile: ShopProfileData = DEFAULT_SHOP_PROFILE
): string {
  const message = buildBookingWhatsAppMessage(params, profile);
  const cleanNumber =
    profile.whatsappNumber.replace(/\D/g, '') || DEFAULT_SHOP_PROFILE.whatsappNumber;
  return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(message)}`;
}

export function buildBookingChangeWhatsAppUrl(
  params: {
    action: 'cancelled' | 'rescheduled' | 'contact';
    customerName: string;
    serviceNames: string[];
    oldDateIso: string;
    oldStartTime: string;
    newDateIso?: string;
    newStartTime?: string;
  },
  profile: ShopProfileData = DEFAULT_SHOP_PROFILE
): string {
  const oldDateFormatted = formatDateLongPt(params.oldDateIso);
  const servicesText = params.serviceNames.join(' + ');
  let text = '';
  if (params.action === 'cancelled') {
    text = [
      `Olá ${profile.barberName}!`,
      `Acabei de cancelar pelo site meu horário de *${oldDateFormatted} às ${params.oldStartTime}* (${servicesText}).`,
      `Nome: ${params.customerName}`,
    ].join('\n');
  } else if (params.action === 'rescheduled' && params.newDateIso && params.newStartTime) {
    const newDateFormatted = formatDateLongPt(params.newDateIso);
    text = [
      `Olá ${profile.barberName}!`,
      `Acabei de remarcar pelo site meu horário (${servicesText}):`,
      `De: ${oldDateFormatted} às ${params.oldStartTime}`,
      `Para: *${newDateFormatted} às ${params.newStartTime}*`,
      `Nome: ${params.customerName}`,
    ].join('\n');
  } else {
    text = [
      `Olá ${profile.barberName}!`,
      `Preciso falar sobre meu agendamento de *${oldDateFormatted} às ${params.oldStartTime}* (${servicesText}).`,
      `Nome: ${params.customerName}`,
    ].join('\n');
  }
  const cleanNumber =
    profile.whatsappNumber.replace(/\D/g, '') || DEFAULT_SHOP_PROFILE.whatsappNumber;
  return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(text)}`;
}

export function buildPlanWhatsAppUrl(
  planName: string,
  priceReais: number,
  profile: ShopProfileData = DEFAULT_SHOP_PROFILE
): string {
  const formattedPrice = priceReais.toFixed(2).replace('.', ',');
  const text = `Olá ${profile.barberName}! Tenho interesse em assinar o *${planName}* (R$ ${formattedPrice}/mês) da ${profile.brandName}. Pode me passar os detalhes?`;
  const cleanNumber = profile.whatsappNumber.replace(/\D/g, '') || DEFAULT_SHOP_PROFILE.whatsappNumber;
  return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(text)}`;
}

export function buildClientWhatsAppUrl(
  phone: string,
  customerName: string,
  dateIso: string,
  startTime: string,
  serviceNames: string[],
  profile: ShopProfileData = DEFAULT_SHOP_PROFILE
): string {
  const digits = normalizePhoneDigits(phone);
  const fullNumber = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
  const dateShort = formatDateShortPt(dateIso);
  const text = [
    `${customerName}, seu horário marcado na ${profile.brandName} está confirmado!`,
    ``,
    `Serviço: ${serviceNames.join(' + ')} com ${profile.barberName}`,
    `Data e hora: ${dateShort} às ${startTime}`,
    `Endereço: ${profile.addressShort}`,
    `Mapa: ${profile.mapsDirectUrl}`,
  ].join('\n');
  return `https://wa.me/${fullNumber}?text=${encodeURIComponent(text)}`;
}

export function buildBookingStartDate(dateIso: string, startTime: string): Date {
  const [year, month, day] = dateIso.split('-').map(Number);
  const [hour, minute] = startTime.split(':').map(Number);
  return new Date(year, month - 1, day, hour || 0, minute || 0, 0, 0);
}

export function getMinutesUntilBooking(
  dateIso: string,
  startTime: string,
  now: Date = new Date()
): number {
  const start = buildBookingStartDate(dateIso, startTime);
  return Math.round((start.getTime() - now.getTime()) / 60_000);
}

export function formatTimeRemainingPt(minutesUntil: number): string {
  if (minutesUntil <= 0) return 'agora';
  if (minutesUntil < 60) return `em ${minutesUntil} min`;
  const hours = Math.floor(minutesUntil / 60);
  const mins = minutesUntil % 60;
  if (hours < 24) {
    return mins > 0 ? `em ${hours}h ${mins}min` : `em ${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `em ${days}d ${remHours}h` : `em ${days}d`;
}

export function buildReminderMessage(
  params: {
    customerName: string;
    dateIso: string;
    startTime: string;
    serviceNames: string[];
    template?: string;
    leadMinutes?: ReminderLeadMinutes;
  },
  profile: ShopProfileData = DEFAULT_SHOP_PROFILE
): string {
  const rawTemplate = (params.template ?? '').trim() || DEFAULT_REMINDER_TEMPLATE;
  const dateObj = parseIsoDate(params.dateIso);
  const weekday = WEEKDAY_NAMES_SHORT[dateObj.getDay()];
  const dateFormatted = `${formatDateShortPt(params.dateIso)} (${weekday})`;
  const servicesText = params.serviceNames.join(' + ');
  const leadText = getReminderLeadLabel(normalizeReminderLeadMinutes(params.leadMinutes));

  return rawTemplate
    .replace(/\{nome\}/gi, params.customerName.trim() || 'cliente')
    .replace(/\{data\}/gi, dateFormatted)
    .replace(/\{horario\}/gi, params.startTime)
    .replace(/\{servicos\}/gi, servicesText)
    .replace(/\{barbeiro\}/gi, profile.barberName)
    .replace(/\{endereco\}/gi, profile.addressShort)
    .replace(/\{antecedencia\}/gi, leadText);
}

export function buildClientReminderWhatsAppUrl(phone: string, message: string): string {
  const digits = normalizePhoneDigits(phone);
  const fullNumber = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
  return `https://wa.me/${fullNumber}?text=${encodeURIComponent(message)}`;
}

export function buildGoogleCalendarUrl(
  params: {
    serviceNames: string[];
    dateIso: string;
    startTime: string;
    durationMin: number;
    totalPriceReais: number;
    reminderText?: string;
  },
  profile: ShopProfileData = DEFAULT_SHOP_PROFILE
): string {
  const startDate = buildBookingStartDate(params.dateIso, params.startTime);
  const endDate = new Date(startDate.getTime() + params.durationMin * 60_000);

  const fmt = (dt: Date) => {
    const y = dt.getFullYear();
    const mo = String(dt.getMonth() + 1).padStart(2, '0');
    const da = String(dt.getDate()).padStart(2, '0');
    const ho = String(dt.getHours()).padStart(2, '0');
    const mi = String(dt.getMinutes()).padStart(2, '0');
    return `${y}${mo}${da}T${ho}${mi}00`;
  };

  const title = `${params.serviceNames.join(' + ')} — ${profile.brandName}`;
  const detailsParts = [
    `Agendamento com ${profile.barberName}`,
    `Serviços: ${params.serviceNames.join(', ')}`,
    `Valor: R$ ${params.totalPriceReais.toFixed(2).replace('.', ',')}`,
    `WhatsApp: ${profile.whatsappDisplay}`,
  ];
  if (params.reminderText?.trim()) {
    detailsParts.push('', params.reminderText.trim());
  }

  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${fmt(startDate)}/${fmt(endDate)}`,
    details: detailsParts.join('\n'),
    location: profile.address,
  });

  return `https://calendar.google.com/calendar/render?${query.toString()}`;
}

export function downloadBookingIcs(
  params: {
    bookingId: string;
    serviceNames: string[];
    dateIso: string;
    startTime: string;
    durationMin: number;
    totalPriceReais: number;
    includeAlarm?: boolean;
    reminderLeadMinutes?: ReminderLeadMinutes;
    reminderMessage?: string;
  },
  profile: ShopProfileData = DEFAULT_SHOP_PROFILE
): void {
  const startDate = buildBookingStartDate(params.dateIso, params.startTime);
  const endDate = new Date(startDate.getTime() + params.durationMin * 60_000);

  const formatIcsLocal = (dt: Date) => {
    const y = dt.getFullYear();
    const mo = String(dt.getMonth() + 1).padStart(2, '0');
    const da = String(dt.getDate()).padStart(2, '0');
    const ho = String(dt.getHours()).padStart(2, '0');
    const mi = String(dt.getMinutes()).padStart(2, '0');
    return `${y}${mo}${da}T${ho}${mi}00`;
  };

  const escapeIcsText = (raw: string) =>
    raw.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');

  const includeAlarm = params.includeAlarm !== false;
  const leadMin = normalizeReminderLeadMinutes(params.reminderLeadMinutes);
  const alarmTrigger = leadMin === 1440 ? '-P1D' : `-PT${leadMin}M`;
  const alarmDescription = params.reminderMessage?.trim()
    ? escapeIcsText(params.reminderMessage.trim())
    : escapeIcsText(`Lembrete do seu horário na ${profile.brandName}`);

  const nowStamp = formatIcsLocal(new Date());
  const summary = escapeIcsText(`${params.serviceNames.join(' + ')} — ${profile.brandName}`);
  const description = escapeIcsText(
    `Agendamento com ${profile.barberName}\nServiços: ${params.serviceNames.join(', ')}\nValor: R$ ${params.totalPriceReais.toFixed(2).replace('.', ',')}\nWhatsApp: ${profile.whatsappDisplay}${
      params.reminderMessage?.trim() ? `\n\n${params.reminderMessage.trim()}` : ''
    }`
  );

  const icsLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Barbearia Maicon Douglas//Agendamento//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${params.bookingId}@barbeariamaicondouglas.com`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${formatIcsLocal(startDate)}`,
    `DTEND:${formatIcsLocal(endDate)}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    `LOCATION:${escapeIcsText(profile.address)}`,
    ...(includeAlarm
      ? [
          'BEGIN:VALARM',
          `TRIGGER:${alarmTrigger}`,
          'ACTION:DISPLAY',
          `DESCRIPTION:${alarmDescription}`,
          'END:VALARM',
        ]
      : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([icsLines], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `agendamento-${params.dateIso}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
