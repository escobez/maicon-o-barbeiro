import type { BarbershopService } from '../data/catalog';
import type { BookingRecord } from '../services/firestoreService';
import { parseIsoDate, toIsoDate, WEEKDAY_NAMES_SHORT } from './scheduling';

export type FinancialPeriodKey = 'today' | 'week' | 'month' | 'last_month';

export interface PeriodBounds {
  key: FinancialPeriodKey;
  label: string;
  rangeLabel: string;
  startIso: string;
  endIso: string;
  prevStartIso: string;
  prevEndIso: string;
}

export interface DailyRevenuePoint {
  dateIso: string;
  dayLabel: string;
  weekday: string;
  realized: number;
  projected: number;
  total: number;
  count: number;
}

export interface TopServiceMetric {
  name: string;
  count: number;
  realizedRevenue: number;
  totalRevenue: number;
  sharePct: number;
}

export interface FinancialPeriodSummary {
  bounds: PeriodBounds;
  realizedRevenue: number;
  projectedRevenue: number;
  totalExpectedRevenue: number;
  lostRevenue: number;
  completedCount: number;
  confirmedCount: number;
  cancelledCount: number;
  noShowCount: number;
  totalCount: number;
  averageTicket: number;
  ticketBasis: 'completed' | 'active';
  attendanceRatePct: number | null;
  prevRealizedRevenue: number;
  prevTotalExpectedRevenue: number;
  realizedDeltaPct: number | null;
  expectedDeltaPct: number | null;
  dailySeries: DailyRevenuePoint[];
  topServices: TopServiceMetric[];
  bookings: BookingRecord[];
}

export interface QuickPeriodBucket {
  realized: number;
  projected: number;
  total: number;
  completedCount: number;
  activeCount: number;
}

export interface QuickTripleSummary {
  today: QuickPeriodBucket;
  week: QuickPeriodBucket;
  month: QuickPeriodBucket;
}

function addDays(date: Date, delta: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
  next.setDate(next.getDate() + delta);
  return next;
}

function formatShortBr(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

function getMondayOfWeek(d: Date): Date {
  const base = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
  const dow = base.getDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  base.setDate(base.getDate() + diffToMon);
  return base;
}

export function getPeriodBounds(
  period: FinancialPeriodKey,
  now: Date = new Date()
): PeriodBounds {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);

  if (period === 'today') {
    const startIso = toIsoDate(today);
    const yesterdayIso = toIsoDate(addDays(today, -1));
    return {
      key: 'today',
      label: 'Hoje',
      rangeLabel: formatShortBr(startIso),
      startIso,
      endIso: startIso,
      prevStartIso: yesterdayIso,
      prevEndIso: yesterdayIso,
    };
  }

  if (period === 'week') {
    const mon = getMondayOfWeek(today);
    const sun = addDays(mon, 6);
    const prevMon = addDays(mon, -7);
    const prevSun = addDays(mon, -1);
    const startIso = toIsoDate(mon);
    const endIso = toIsoDate(sun);
    return {
      key: 'week',
      label: 'Esta Semana',
      rangeLabel: `${formatShortBr(startIso)} a ${formatShortBr(endIso)}`,
      startIso,
      endIso,
      prevStartIso: toIsoDate(prevMon),
      prevEndIso: toIsoDate(prevSun),
    };
  }

  if (period === 'month') {
    const first = new Date(today.getFullYear(), today.getMonth(), 1, 12, 0, 0);
    const last = new Date(today.getFullYear(), today.getMonth() + 1, 0, 12, 0, 0);
    const prevFirst = new Date(today.getFullYear(), today.getMonth() - 1, 1, 12, 0, 0);
    const prevLast = new Date(today.getFullYear(), today.getMonth(), 0, 12, 0, 0);
    const monthName = first.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    return {
      key: 'month',
      label: 'Este Mês',
      rangeLabel: monthName.charAt(0).toUpperCase() + monthName.slice(1),
      startIso: toIsoDate(first),
      endIso: toIsoDate(last),
      prevStartIso: toIsoDate(prevFirst),
      prevEndIso: toIsoDate(prevLast),
    };
  }

  // last_month
  const first = new Date(today.getFullYear(), today.getMonth() - 1, 1, 12, 0, 0);
  const last = new Date(today.getFullYear(), today.getMonth(), 0, 12, 0, 0);
  const prevFirst = new Date(today.getFullYear(), today.getMonth() - 2, 1, 12, 0, 0);
  const prevLast = new Date(today.getFullYear(), today.getMonth() - 1, 0, 12, 0, 0);
  const monthName = first.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return {
    key: 'last_month',
    label: 'Mês Anterior',
    rangeLabel: monthName.charAt(0).toUpperCase() + monthName.slice(1),
    startIso: toIsoDate(first),
    endIso: toIsoDate(last),
    prevStartIso: toIsoDate(prevFirst),
    prevEndIso: toIsoDate(prevLast),
  };
}

function summarizeRange(bookings: BookingRecord[], startIso: string, endIso: string): QuickPeriodBucket {
  let realized = 0;
  let projected = 0;
  let completedCount = 0;
  let activeCount = 0;

  for (const b of bookings) {
    if (b.date < startIso || b.date > endIso) continue;
    if (b.status === 'completed') {
      realized += b.totalPriceReais;
      completedCount += 1;
      activeCount += 1;
    } else if (b.status === 'confirmed') {
      projected += b.totalPriceReais;
      activeCount += 1;
    }
  }

  return {
    realized,
    projected,
    total: realized + projected,
    completedCount,
    activeCount,
  };
}

export function computeQuickTripleSummary(
  bookings: BookingRecord[],
  now: Date = new Date()
): QuickTripleSummary {
  const todayBounds = getPeriodBounds('today', now);
  const weekBounds = getPeriodBounds('week', now);
  const monthBounds = getPeriodBounds('month', now);

  return {
    today: summarizeRange(bookings, todayBounds.startIso, todayBounds.endIso),
    week: summarizeRange(bookings, weekBounds.startIso, weekBounds.endIso),
    month: summarizeRange(bookings, monthBounds.startIso, monthBounds.endIso),
  };
}

function computeDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export function computeFinancialSummary(
  allBookings: BookingRecord[],
  period: FinancialPeriodKey,
  catalogServices: BarbershopService[] = [],
  now: Date = new Date()
): FinancialPeriodSummary {
  const bounds = getPeriodBounds(period, now);
  const inPeriod = allBookings.filter(
    (b) => b.date >= bounds.startIso && b.date <= bounds.endIso
  );
  const prevBucket = summarizeRange(allBookings, bounds.prevStartIso, bounds.prevEndIso);

  let realizedRevenue = 0;
  let projectedRevenue = 0;
  let lostRevenue = 0;
  let completedCount = 0;
  let confirmedCount = 0;
  let cancelledCount = 0;
  let noShowCount = 0;

  const byDay = new Map<string, { realized: number; projected: number; count: number }>();

  const priceById = new Map<string, number>();
  const priceByName = new Map<string, number>();
  for (const svc of catalogServices) {
    priceById.set(svc.id, svc.priceReais);
    priceByName.set(svc.name.trim().toLowerCase(), svc.priceReais);
  }

  const serviceAgg = new Map<
    string,
    { name: string; count: number; realizedRevenue: number; totalRevenue: number }
  >();

  for (const b of inPeriod) {
    if (b.status === 'completed') {
      realizedRevenue += b.totalPriceReais;
      completedCount += 1;
    } else if (b.status === 'confirmed') {
      projectedRevenue += b.totalPriceReais;
      confirmedCount += 1;
    } else if (b.status === 'cancelled') {
      lostRevenue += b.totalPriceReais;
      cancelledCount += 1;
    } else if (b.status === 'no_show') {
      lostRevenue += b.totalPriceReais;
      noShowCount += 1;
    }

    if (b.status === 'completed' || b.status === 'confirmed') {
      const existingDay = byDay.get(b.date) || { realized: 0, projected: 0, count: 0 };
      if (b.status === 'completed') {
        existingDay.realized += b.totalPriceReais;
      } else {
        existingDay.projected += b.totalPriceReais;
      }
      existingDay.count += 1;
      byDay.set(b.date, existingDay);

      // Attribute booking revenue across included services proportionally
      const names = b.serviceNames.length > 0 ? b.serviceNames : ['Atendimento'];
      const weights = names.map((name, idx) => {
        const sid = b.serviceIds[idx];
        const p =
          (sid ? priceById.get(sid) : undefined) ?? priceByName.get(name.trim().toLowerCase());
        return p && p > 0 ? p : 1;
      });
      const weightSum = weights.reduce((acc, w) => acc + w, 0) || 1;

      names.forEach((rawName, idx) => {
        const cleanName = rawName.trim() || 'Atendimento';
        const share = (b.totalPriceReais * weights[idx]) / weightSum;
        const curr = serviceAgg.get(cleanName) || {
          name: cleanName,
          count: 0,
          realizedRevenue: 0,
          totalRevenue: 0,
        };
        curr.count += 1;
        curr.totalRevenue += share;
        if (b.status === 'completed') {
          curr.realizedRevenue += share;
        }
        serviceAgg.set(cleanName, curr);
      });
    }
  }

  const totalExpectedRevenue = realizedRevenue + projectedRevenue;
  const activeCount = completedCount + confirmedCount;
  const ticketBasis: 'completed' | 'active' = completedCount > 0 ? 'completed' : 'active';
  const averageTicket =
    completedCount > 0
      ? realizedRevenue / completedCount
      : activeCount > 0
      ? totalExpectedRevenue / activeCount
      : 0;

  const finalizedCount = completedCount + noShowCount + cancelledCount;
  const attendanceRatePct =
    finalizedCount > 0 ? Math.round((completedCount / finalizedCount) * 100) : null;

  // Build daily series
  const dailySeries: DailyRevenuePoint[] = [];
  const startDate = parseIsoDate(bounds.startIso);
  const endDate = parseIsoDate(bounds.endIso);
  const cursor = new Date(startDate.getTime());
  let guard = 0;
  while (cursor <= endDate && guard < 35) {
    guard += 1;
    const iso = toIsoDate(cursor);
    const entry = byDay.get(iso);
    const realized = entry?.realized ?? 0;
    const projected = entry?.projected ?? 0;
    dailySeries.push({
      dateIso: iso,
      dayLabel: period === 'week' ? WEEKDAY_NAMES_SHORT[cursor.getDay()] : iso.slice(8, 10),
      weekday: WEEKDAY_NAMES_SHORT[cursor.getDay()],
      realized,
      projected,
      total: realized + projected,
      count: entry?.count ?? 0,
    });
    cursor.setDate(cursor.getDate() + 1);
  }

  const totalServiceCounts = Array.from(serviceAgg.values()).reduce((acc, s) => acc + s.count, 0);
  const topServices: TopServiceMetric[] = Array.from(serviceAgg.values())
    .sort((a, b) => b.totalRevenue - a.totalRevenue || b.count - a.count)
    .slice(0, 8)
    .map((item) => ({
      ...item,
      sharePct:
        totalServiceCounts > 0 ? Math.round((item.count / totalServiceCounts) * 100) : 0,
    }));

  return {
    bounds,
    realizedRevenue,
    projectedRevenue,
    totalExpectedRevenue,
    lostRevenue,
    completedCount,
    confirmedCount,
    cancelledCount,
    noShowCount,
    totalCount: inPeriod.length,
    averageTicket,
    ticketBasis,
    attendanceRatePct,
    prevRealizedRevenue: prevBucket.realized,
    prevTotalExpectedRevenue: prevBucket.total,
    realizedDeltaPct: computeDeltaPct(realizedRevenue, prevBucket.realized),
    expectedDeltaPct: computeDeltaPct(totalExpectedRevenue, prevBucket.total),
    dailySeries,
    topServices,
    bookings: inPeriod,
  };
}

const STATUS_LABEL_PT: Record<string, string> = {
  confirmed: 'Confirmado',
  completed: 'Concluído',
  cancelled: 'Cancelado',
  no_show: 'Faltou',
};

export function exportFinancialCsv(summary: FinancialPeriodSummary): void {
  const escapeCell = (val: string) => {
    const clean = val.replace(/"/g, '""');
    return /[;"\n\r]/.test(clean) ? `"${clean}"` : clean;
  };

  const header = [
    'Data',
    'Horário',
    'Cliente',
    'Telefone',
    'Serviços',
    'Status',
    'Valor (R$)',
  ];

  const rows = summary.bookings
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
    .map((b) => [
      formatShortBr(b.date) + '/' + b.date.slice(0, 4),
      b.startTime,
      b.customerName,
      b.customerPhone,
      b.serviceNames.join(' + '),
      STATUS_LABEL_PT[b.status] || b.status,
      b.totalPriceReais.toFixed(2).replace('.', ','),
    ]);

  const lines = [
    header.map(escapeCell).join(';'),
    ...rows.map((row) => row.map(escapeCell).join(';')),
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `financeiro-${summary.bounds.key}-${summary.bounds.startIso}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
