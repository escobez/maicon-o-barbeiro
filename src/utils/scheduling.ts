import { SHOP_INFO } from '../data/catalog';

export interface ShopConfigData {
  openDays: number[]; // 0 = Sun, 1 = Mon, 2 = Tue ... 6 = Sat
  openHour: string;   // "09:00"
  closeHour: string;  // "20:00"
  slotIntervalMin: number; // 30
  notice?: string;
}

export const DEFAULT_SHOP_CONFIG: ShopConfigData = {
  openDays: [2, 3, 4, 5, 6], // Terça a Sábado
  openHour: '09:00',
  closeHour: '20:00',
  slotIntervalMin: 30,
  notice: '',
};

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

export const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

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

export function getAllDayTimeSlots(config: ShopConfigData): string[] {
  const start = timeToMinutes(config.openHour);
  const end = timeToMinutes(config.closeHour);
  const step = config.slotIntervalMin || 30;
  const slots: string[] = [];
  for (let t = start; t < end; t += step) {
    slots.push(minutesToTime(t));
  }
  return slots;
}

/**
 * Given a start time and total duration in minutes, compute all interval slot IDs
 * required so multi-slot appointments (e.g., 70min = 3 x 30min slots) block contiguous slots.
 */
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
  const d = parseIsoDate(dateIso);
  return config.openDays.includes(d.getDay());
}

export function getNextOpenDateIso(fromDate: Date, config: ShopConfigData): string {
  const cursor = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate(), 12, 0, 0);
  const todayIso = toIsoDate(cursor);
  const nowMinutes = fromDate.getHours() * 60 + fromDate.getMinutes();
  const closeMinutes = timeToMinutes(config.closeHour);

  for (let i = 0; i < 30; i++) {
    const iso = toIsoDate(cursor);
    if (isDateOpen(iso, config)) {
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
  const todayDay = now.getDay();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const openMin = timeToMinutes(config.openHour);
  const closeMin = timeToMinutes(config.closeHour);

  if (config.openDays.includes(todayDay) && nowMin >= openMin && nowMin < closeMin) {
    return {
      isOpenNow: true,
      label: `Aberto hoje até ${config.closeHour}`,
    };
  }

  if (config.openDays.includes(todayDay) && nowMin < openMin) {
    return {
      isOpenNow: false,
      label: `Abre hoje às ${config.openHour}`,
    };
  }

  // Find next open day
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12, 0, 0);
  for (let i = 0; i < 7; i++) {
    if (config.openDays.includes(cursor.getDay())) {
      const dayLabel = i === 0 ? 'amanhã' : WEEKDAY_NAMES_FULL[cursor.getDay()];
      return {
        isOpenNow: false,
        label: `Fechado agora · Abre ${dayLabel.toLowerCase()} às ${config.openHour}`,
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

export function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

export function buildBookingWhatsAppUrl(params: {
  customerName: string;
  serviceNames: string[];
  dateIso: string;
  startTime: string;
  totalPriceReais: number;
  notes?: string;
}): string {
  const dateFormatted = formatDateLongPt(params.dateIso);
  const servicesText = params.serviceNames.join(' + ');
  const priceText = `R$ ${params.totalPriceReais.toFixed(2).replace('.', ',')}`;
  const lines = [
    `Olá Maicon! Acabei de confirmar meu agendamento pelo site:`,
    ``,
    `*Cliente:* ${params.customerName}`,
    `*Serviço:* ${servicesText}`,
    `*Data:* ${dateFormatted} às ${params.startTime}`,
    `*Valor:* ${priceText}`,
  ];
  if (params.notes && params.notes.trim()) {
    lines.push(`*Observações:* ${params.notes.trim()}`);
  }
  lines.push(``, `Endereço: ${SHOP_INFO.addressShort}`);
  return `https://wa.me/${SHOP_INFO.whatsappNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildPlanWhatsAppUrl(planName: string, priceReais: number): string {
  const text = `Olá Maicon! Tenho interesse em assinar o *${planName}* (R$ ${priceReais},00/mês) da Barbearia Maicon Douglas. Pode me passar os detalhes?`;
  return `https://wa.me/${SHOP_INFO.whatsappNumber}?text=${encodeURIComponent(text)}`;
}

export function buildClientWhatsAppUrl(phone: string, customerName: string, dateIso: string, startTime: string, serviceNames: string[]): string {
  const digits = normalizePhoneDigits(phone);
  const fullNumber = digits.startsWith('55') ? digits : `55${digits}`;
  const dateShort = formatDateShortPt(dateIso);
  const text = [
    `${customerName}, seu horário marcado na ${SHOP_INFO.brandName} está confirmado!`,
    ``,
    `Serviço: ${serviceNames.join(' + ')} com ${SHOP_INFO.barberName}`,
    `Data e hora: ${dateShort} às ${startTime}`,
    `Endereço: ${SHOP_INFO.addressShort}`,
    `Mapa: ${SHOP_INFO.mapsDirectUrl}`,
  ].join('\n');
  return `https://wa.me/${fullNumber}?text=${encodeURIComponent(text)}`;
}

export function downloadBookingIcs(params: {
  bookingId: string;
  serviceNames: string[];
  dateIso: string;
  startTime: string;
  durationMin: number;
  totalPriceReais: number;
}): void {
  const [year, month, day] = params.dateIso.split('-').map(Number);
  const [hour, minute] = params.startTime.split(':').map(Number);

  const startDate = new Date(year, month - 1, day, hour, minute, 0);
  const endDate = new Date(startDate.getTime() + params.durationMin * 60_000);

  const formatIcsLocal = (dt: Date) => {
    const y = dt.getFullYear();
    const mo = String(dt.getMonth() + 1).padStart(2, '0');
    const da = String(dt.getDate()).padStart(2, '0');
    const ho = String(dt.getHours()).padStart(2, '0');
    const mi = String(dt.getMinutes()).padStart(2, '0');
    return `${y}${mo}${da}T${ho}${mi}00`;
  };

  const nowStamp = formatIcsLocal(new Date());
  const summary = `${params.serviceNames.join(' + ')} — ${SHOP_INFO.brandName}`;
  const description = `Agendamento com ${SHOP_INFO.barberName}\\nServiços: ${params.serviceNames.join(', ')}\\nValor: R$ ${params.totalPriceReais.toFixed(2).replace('.', ',')}\\nWhatsApp: ${SHOP_INFO.whatsappDisplay}`;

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
    `LOCATION:${SHOP_INFO.address}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Lembrete do seu horário na Barbearia Maicon Douglas',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([icsLines], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `agendamento-maicon-douglas-${params.dateIso}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
