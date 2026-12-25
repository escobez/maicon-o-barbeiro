import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Download,
  Scissors,
  TrendingUp,
} from 'lucide-react';
import { formatCurrency, type BarbershopService } from '../data/catalog';
import type { BookingRecord } from '../services/firestoreService';
import {
  computeFinancialSummary,
  exportFinancialCsv,
  type FinancialPeriodKey,
} from '../utils/financialMetrics';
import { formatDateShortPt } from '../utils/scheduling';

interface AdminFinancialDashboardProps {
  allBookings: BookingRecord[];
  services: BarbershopService[];
  onGoToAgenda: () => void;
}

const PERIOD_OPTIONS: { key: FinancialPeriodKey; label: string }[] = [
  { key: 'today', label: 'Hoje' },
  { key: 'week', label: 'Esta Semana' },
  { key: 'month', label: 'Este Mês' },
  { key: 'last_month', label: 'Mês Anterior' },
];

export const AdminFinancialDashboard: React.FC<AdminFinancialDashboardProps> = ({
  allBookings,
  services,
  onGoToAgenda,
}) => {
  const [period, setPeriod] = useState<FinancialPeriodKey>('month');
  const [hoveredDayIso, setHoveredDayIso] = useState<string | null>(null);

  const summary = useMemo(
    () => computeFinancialSummary(allBookings, period, services),
    [allBookings, period, services]
  );

  const maxDailyTotal = useMemo(() => {
    let maxVal = 0;
    for (const pt of summary.dailySeries) {
      if (pt.total > maxVal) maxVal = pt.total;
    }
    return maxVal;
  }, [summary.dailySeries]);

  const hoveredDay = useMemo(
    () => summary.dailySeries.find((d) => d.dateIso === hoveredDayIso) ?? null,
    [summary.dailySeries, hoveredDayIso]
  );

  const totalStatusCount =
    summary.completedCount +
    summary.confirmedCount +
    summary.cancelledCount +
    summary.noShowCount;

  const pctOf = (n: number) =>
    totalStatusCount > 0 ? Math.round((n / totalStatusCount) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Top Bar: Period Selector & Export CTA */}
      <div className="bg-white rounded-2xl border border-[#E4E6EC] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#111215] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base sm:text-lg font-bold text-[#111215] tracking-tight">
              Resumo Financeiro
            </h2>
          </div>
          <p className="text-xs text-[#6B7280] mt-0.5 font-mono tabular-nums">
            Período: {summary.bounds.label} · {summary.bounds.rangeLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Selecionar período financeiro"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB]"
          >
            {PERIOD_OPTIONS.map((opt) => {
              const active = period === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setPeriod(opt.key);
                    setHoveredDayIso(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#111215] text-white'
                      : 'text-[#525760] hover:text-[#111215]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={summary.bookings.length === 0}
            onClick={() => exportFinancialCsv(summary)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E4E6EC] bg-white hover:bg-[#FAFAFB] disabled:opacity-45 text-xs font-semibold text-[#111215] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </div>

      {/* 4 Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* 1. Faturamento Realizado */}
        <div className="bg-white rounded-2xl border border-[#E4E6EC] p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
              Realizado
            </span>
            {summary.realizedDeltaPct !== null && (
              <span
                className={`inline-flex items-center gap-0.5 text-[11px] font-mono tabular-nums font-bold ${
                  summary.realizedDeltaPct >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                }`}
              >
                {summary.realizedDeltaPct >= 0 ? (
                  <ArrowUpRight className="w-3 h-3" />
                ) : (
                  <ArrowDownRight className="w-3 h-3" />
                )}
                {summary.realizedDeltaPct >= 0 ? '+' : ''}
                {summary.realizedDeltaPct}%
              </span>
            )}
          </div>
          <p className="mt-2 font-mono tabular-nums text-2xl sm:text-[26px] font-bold text-[#16A34A] tracking-tight">
            {formatCurrency(summary.realizedRevenue)}
          </p>
          <p className="mt-1.5 text-xs text-[#6B7280] font-mono tabular-nums">
            {summary.completedCount}{' '}
            {summary.completedCount === 1 ? 'corte concluído' : 'cortes concluídos'}
          </p>
        </div>

        {/* 2. Previsto Confirmado */}
        <div className="bg-white rounded-2xl border border-[#E4E6EC] p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
              Previsto na Agenda
            </span>
            <span className="text-[11px] font-mono tabular-nums text-[#6B7280]">
              Total: {formatCurrency(summary.totalExpectedRevenue)}
            </span>
          </div>
          <p className="mt-2 font-mono tabular-nums text-2xl sm:text-[26px] font-bold text-[#D97706] tracking-tight">
            {formatCurrency(summary.projectedRevenue)}
          </p>
          <p className="mt-1.5 text-xs text-[#6B7280] font-mono tabular-nums">
            {summary.confirmedCount}{' '}
            {summary.confirmedCount === 1 ? 'horário confirmado' : 'horários confirmados'}
          </p>
        </div>

        {/* 3. Ticket Médio */}
        <div className="bg-white rounded-2xl border border-[#E4E6EC] p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
              Ticket Médio
            </span>
            <TrendingUp className="w-3.5 h-3.5 text-[#8C93A0]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono tabular-nums text-2xl sm:text-[26px] font-bold text-[#111215] tracking-tight">
            {formatCurrency(summary.averageTicket)}
          </p>
          <p className="mt-1.5 text-xs text-[#6B7280]">
            {summary.ticketBasis === 'completed'
              ? 'Média por atendimento concluído'
              : 'Média dos horários ativos'}
          </p>
        </div>

        {/* 4. Comparecimento */}
        <div className="bg-white rounded-2xl border border-[#E4E6EC] p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
              Comparecimento
            </span>
            {summary.lostRevenue > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-[#DC2626] font-semibold">
                -{formatCurrency(summary.lostRevenue)}
              </span>
            )}
          </div>
          <p className="mt-2 font-mono tabular-nums text-2xl sm:text-[26px] font-bold text-[#111215] tracking-tight">
            {summary.attendanceRatePct !== null ? `${summary.attendanceRatePct}%` : '—'}
          </p>
          <p className="mt-1.5 text-xs text-[#6B7280] font-mono tabular-nums">
            {summary.noShowCount} {summary.noShowCount === 1 ? 'falta' : 'faltas'} ·{' '}
            {summary.cancelledCount}{' '}
            {summary.cancelledCount === 1 ? 'cancelado' : 'cancelados'}
          </p>
        </div>
      </div>

      {/* Empty State when no bookings exist in selected period */}
      {summary.totalCount === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E4E6EC] p-8 text-center space-y-3">
          <div className="w-11 h-11 rounded-xl bg-[#F4F5F7] border border-[#E5E7EB] flex items-center justify-center mx-auto text-[#525760]">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#111215]">
              Nenhum agendamento registrado em {summary.bounds.label.toLowerCase()}
            </p>
            <p className="text-xs text-[#6B7280] mt-1 max-w-sm mx-auto leading-relaxed">
              Assim que novos clientes agendarem e você marcar os cortes como concluídos na Agenda, o faturamento e os serviços mais pedidos aparecerão aqui automaticamente.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToAgenda}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#111215] hover:bg-[#272A30] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Ir para a Agenda</span>
          </button>
        </div>
      ) : (
        <>
          {/* Middle Grid: Daily Revenue Bar Chart (7 cols) + Status Breakdown (5 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Daily Evolution Chart */}
            <section className="lg:col-span-7 bg-white rounded-2xl border border-[#E4E6EC] p-4 sm:p-5 flex flex-col justify-between gap-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#111215]">
                    Evolução Diária do Faturamento
                  </h3>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    {hoveredDay ? (
                      <span className="font-mono tabular-nums text-[#111215] font-semibold">
                        {formatDateShortPt(hoveredDay.dateIso)} ({hoveredDay.weekday}) · Realizado:{' '}
                        <span className="text-[#16A34A]">{formatCurrency(hoveredDay.realized)}</span> · Previsto:{' '}
                        <span className="text-[#D97706]">{formatCurrency(hoveredDay.projected)}</span> ({hoveredDay.count}{' '}
                        {hoveredDay.count === 1 ? 'atend.' : 'atend.'})
                      </span>
                    ) : (
                      'Passe ou toque nas barras para ver o detalhe de cada dia'
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-3 text-[11px] text-[#525760] shrink-0">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#16A34A]" />
                    Realizado
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#F59E0B]/70" />
                    Previsto
                  </span>
                </div>
              </div>

              {maxDailyTotal === 0 ? (
                <div className="h-44 flex items-center justify-center rounded-xl bg-[#FAFAFB] border border-[#F0F1F4] text-xs text-[#6B7280]">
                  Sem valores confirmados ou concluídos neste período.
                </div>
              ) : (
                <div className="pt-2">
                  <div className="h-44 flex items-end gap-1 sm:gap-1.5 border-b border-[#EAECEF] pb-2">
                    {summary.dailySeries.map((pt) => {
                      const totalHeightPct =
                        maxDailyTotal > 0 ? Math.max(pt.total > 0 ? 6 : 0, (pt.total / maxDailyTotal) * 100) : 0;
                      const realizedPctOfBar =
                        pt.total > 0 ? (pt.realized / pt.total) * 100 : 0;
                      const projectedPctOfBar =
                        pt.total > 0 ? (pt.projected / pt.total) * 100 : 0;
                      const isHovered = hoveredDayIso === pt.dateIso;

                      return (
                        <button
                          key={pt.dateIso}
                          type="button"
                          onMouseEnter={() => setHoveredDayIso(pt.dateIso)}
                          onFocus={() => setHoveredDayIso(pt.dateIso)}
                          onClick={() => setHoveredDayIso(pt.dateIso)}
                          aria-label={`${formatDateShortPt(pt.dateIso)}: ${formatCurrency(pt.total)}`}
                          className="flex-1 min-w-0 h-full flex flex-col justify-end items-center group cursor-pointer focus:outline-none"
                        >
                          <div
                            style={{ height: `${totalHeightPct}%` }}
                            className={`w-full max-w-[34px] rounded-t-md overflow-hidden flex flex-col justify-end transition-opacity ${
                              pt.total === 0
                                ? 'bg-[#F0F1F4] h-[2px]'
                                : isHovered
                                ? 'ring-2 ring-[#111215] ring-offset-1'
                                : 'opacity-90 group-hover:opacity-100'
                            }`}
                          >
                            {projectedPctOfBar > 0 && (
                              <div
                                style={{ height: `${projectedPctOfBar}%` }}
                                className="w-full bg-[#F59E0B]/75"
                              />
                            )}
                            {realizedPctOfBar > 0 && (
                              <div
                                style={{ height: `${realizedPctOfBar}%` }}
                                className="w-full bg-[#16A34A]"
                              />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-1 sm:gap-1.5 pt-1.5">
                    {summary.dailySeries.map((pt, idx) => {
                      // Avoid crowding labels on 30-day months
                      const showLabel =
                        summary.dailySeries.length <= 10 ||
                        idx === 0 ||
                        idx === summary.dailySeries.length - 1 ||
                        idx % 5 === 0;
                      return (
                        <div
                          key={pt.dateIso}
                          className="flex-1 min-w-0 text-center text-[10px] font-mono tabular-nums text-[#6B7280] truncate"
                        >
                          {showLabel ? pt.dayLabel : ''}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Status Breakdown */}
            <section className="lg:col-span-5 bg-white rounded-2xl border border-[#E4E6EC] p-4 sm:p-5 flex flex-col justify-between gap-4">
              <div>
                <h3 className="font-display text-sm font-bold text-[#111215]">
                  Distribuição de Agendamentos
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5 font-mono tabular-nums">
                  {totalStatusCount} {totalStatusCount === 1 ? 'registro total' : 'registros totais'} no período
                </p>

                {/* Stacked Proportion Bar */}
                {totalStatusCount > 0 && (
                  <div className="mt-4 h-2.5 w-full rounded-full overflow-hidden flex bg-[#F0F1F4]">
                    {summary.completedCount > 0 && (
                      <div
                        style={{ width: `${(summary.completedCount / totalStatusCount) * 100}%` }}
                        className="bg-[#16A34A] h-full"
                        title="Concluídos"
                      />
                    )}
                    {summary.confirmedCount > 0 && (
                      <div
                        style={{ width: `${(summary.confirmedCount / totalStatusCount) * 100}%` }}
                        className="bg-[#D97706] h-full"
                        title="Confirmados"
                      />
                    )}
                    {summary.noShowCount > 0 && (
                      <div
                        style={{ width: `${(summary.noShowCount / totalStatusCount) * 100}%` }}
                        className="bg-[#F97316] h-full"
                        title="Faltas"
                      />
                    )}
                    {summary.cancelledCount > 0 && (
                      <div
                        style={{ width: `${(summary.cancelledCount / totalStatusCount) * 100}%` }}
                        className="bg-[#DC2626] h-full"
                        title="Cancelados"
                      />
                    )}
                  </div>
                )}

                <div className="mt-4 divide-y divide-[#F0F1F4] border-t border-[#F0F1F4]">
                  <div className="py-2.5 flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#111215]">
                      <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
                      Concluídos (recebido)
                    </span>
                    <span className="font-mono tabular-nums text-[#111215] font-semibold">
                      {summary.completedCount} ({pctOf(summary.completedCount)}%) ·{' '}
                      <span className="text-[#16A34A]">{formatCurrency(summary.realizedRevenue)}</span>
                    </span>
                  </div>

                  <div className="py-2.5 flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#111215]">
                      <span className="w-2 h-2 rounded-full bg-[#D97706]" />
                      Confirmados (a realizar)
                    </span>
                    <span className="font-mono tabular-nums text-[#111215] font-semibold">
                      {summary.confirmedCount} ({pctOf(summary.confirmedCount)}%) ·{' '}
                      <span className="text-[#D97706]">{formatCurrency(summary.projectedRevenue)}</span>
                    </span>
                  </div>

                  <div className="py-2.5 flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#111215]">
                      <span className="w-2 h-2 rounded-full bg-[#DC2626]" />
                      Cancelados
                    </span>
                    <span className="font-mono tabular-nums text-[#525760]">
                      {summary.cancelledCount} ({pctOf(summary.cancelledCount)}%)
                    </span>
                  </div>

                  <div className="py-2.5 flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#111215]">
                      <span className="w-2 h-2 rounded-full bg-[#F97316]" />
                      Faltas (no-show)
                    </span>
                    <span className="font-mono tabular-nums text-[#525760]">
                      {summary.noShowCount} ({pctOf(summary.noShowCount)}%)
                    </span>
                  </div>
                </div>
              </div>

              {summary.prevTotalExpectedRevenue > 0 && (
                <div className="pt-3 border-t border-[#EAECEF] flex items-center justify-between text-xs">
                  <span className="text-[#6B7280]">Período anterior (realizado + previsto)</span>
                  <span className="font-mono tabular-nums font-semibold text-[#111215]">
                    {formatCurrency(summary.prevTotalExpectedRevenue)}
                  </span>
                </div>
              )}
            </section>
          </div>

          {/* Top Services Ranking Table */}
          <section className="bg-white rounded-2xl border border-[#E4E6EC] overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-[#EAECEF] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scissors className="w-4 h-4 text-[#111215]" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold text-[#111215]">
                  Serviços Mais Pedidos
                </h3>
              </div>
              <span className="text-xs text-[#6B7280]">
                Baseado em horários confirmados e concluídos
              </span>
            </div>

            {summary.topServices.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#6B7280]">
                Nenhum serviço confirmado ou concluído neste período.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#EAECEF] bg-[#FAFAFB] text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                      <th className="py-2.5 px-4 sm:px-5">Serviço</th>
                      <th className="py-2.5 px-3 text-right">Pedidos</th>
                      <th className="py-2.5 px-3 text-right">Participação</th>
                      <th className="py-2.5 px-3 text-right">Realizado</th>
                      <th className="py-2.5 px-4 sm:px-5 text-right">Total (Real. + Prev.)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F1F4] text-xs sm:text-sm">
                    {summary.topServices.map((svc, idx) => (
                      <tr
                        key={svc.name}
                        className="hover:bg-[#FAFAFB] transition-colors h-11"
                      >
                        <td className="py-2.5 px-4 sm:px-5 font-medium text-[#111215]">
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono tabular-nums text-[11px] text-[#8C93A0] w-4">
                              {idx + 1}.
                            </span>
                            <span className="truncate">{svc.name}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#111215]">
                          {svc.count}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#525760]">
                          {svc.sharePct}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#16A34A] font-semibold">
                          {formatCurrency(svc.realizedRevenue)}
                        </td>
                        <td className="py-2.5 px-4 sm:px-5 text-right font-mono tabular-nums font-bold text-[#111215]">
                          {formatCurrency(svc.totalRevenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {allBookings.length >= 200 && (
        <p className="text-[11px] text-[#6B7280] text-center">
          Exibindo indicadores calculados sobre os 200 agendamentos mais recentes da barbearia.
        </p>
      )}
    </div>
  );
};
