import { useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Lock,
  LogOut,
  MessageCircle,
  Save,
  Settings,
  ShieldCheck,
  Unlock,
  UserX,
  XCircle,
} from 'lucide-react';
import { auth, db, googleProvider } from '../firebase';
import { formatCurrency, formatDuration, SHOP_INFO } from '../data/catalog';
import {
  blockEntireDay,
  blockTimeSlot,
  saveShopConfig,
  subscribeAdminBookingsForDate,
  subscribeSlotsForDate,
  unblockAllBlockedForDate,
  unblockTimeSlot,
  updateBookingStatus,
  type BookingRecord,
  type BookingStatus,
  type SlotRecord,
} from '../services/firestoreService';
import {
  buildClientWhatsAppUrl,
  formatDateLongPt,
  getAllDayTimeSlots,
  makeSlotId,
  parseIsoDate,
  toIsoDate,
  WEEKDAY_NAMES_SHORT,
  type ShopConfigData,
} from '../utils/scheduling';

interface AdminPanelProps {
  shopConfig: ShopConfigData;
  onConfigUpdated: (next: ShopConfigData) => void;
  onBackToCatalog: () => void;
}

type AdminTab = 'agenda' | 'bloqueios' | 'config';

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

export function AdminPanel({
  shopConfig,
  onConfigUpdated,
  onBackToCatalog,
}: AdminPanelProps) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeTab, setActiveTab] = useState<AdminTab>('agenda');
  const [selectedDate, setSelectedDate] = useState<string>(() => toIsoDate(new Date()));
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [slots, setSlots] = useState<SlotRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string>('');
  const [blockReason, setBlockReason] = useState<string>('Almoço / Indisponível');

  // Config editor draft
  const [draftConfig, setDraftConfig] = useState<ShopConfigData>(shopConfig);
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    setDraftConfig(shopConfig);
  }, [shopConfig]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (current) => {
      setUser(current);
      if (!current) {
        setIsAdminUser(false);
        setAuthReady(true);
        return;
      }

      if (
        current.emailVerified &&
        current.email?.toLowerCase() === SHOP_INFO.bootstrappedAdminEmail.toLowerCase()
      ) {
        setIsAdminUser(true);
        setAuthReady(true);
        return;
      }

      try {
        const snap = await getDoc(doc(db, 'admins', current.uid));
        setIsAdminUser(snap.exists() && current.emailVerified);
      } catch {
        setIsAdminUser(false);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  // Subscribe to bookings and slots for the selected date when authenticated as admin
  useEffect(() => {
    if (!authReady || !isAdminUser) return;
    setLoadingData(true);

    const unsubBookings = subscribeAdminBookingsForDate(
      selectedDate,
      (list) => {
        setBookings(list);
        setLoadingData(false);
      },
      () => {
        setLoadingData(false);
      }
    );

    const unsubSlots = subscribeSlotsForDate(selectedDate, (list) => {
      setSlots(list);
    });

    return () => {
      unsubBookings();
      unsubSlots();
    };
  }, [authReady, isAdminUser, selectedDate]);

  const showToast = (msg: string) => {
    setFeedbackMsg(msg);
    window.setTimeout(() => {
      setFeedbackMsg((curr) => (curr === msg ? '' : curr));
    }, 3200);
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Não foi possível entrar com o Google. Verifique se o popup foi permitido.');
      }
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

  const allDayTimes = useMemo(() => getAllDayTimeSlots(shopConfig), [shopConfig]);

  const slotById = useMemo(() => {
    const map = new Map<string, SlotRecord>();
    for (const s of slots) map.set(s.id, s);
    return map;
  }, [slots]);

  const kpis = useMemo(() => {
    const active = bookings.filter(
      (b) => b.status === 'confirmed' || b.status === 'completed'
    );
    const completed = bookings.filter((b) => b.status === 'completed');
    const revenue = active.reduce((sum, b) => sum + b.totalPriceReais, 0);
    const occupiedCount = slots.length;
    const freeCount = Math.max(0, allDayTimes.length - occupiedCount);
    return {
      totalActive: active.length,
      completedCount: completed.length,
      revenue,
      freeCount,
    };
  }, [bookings, slots, allDayTimes]);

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
    setSavingConfig(true);
    try {
      await saveShopConfig(draftConfig);
      onConfigUpdated(draftConfig);
      showToast('Configurações de funcionamento salvas com sucesso.');
    } catch {
      showToast('Erro ao salvar configurações.');
    } finally {
      setSavingConfig(false);
    }
  };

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
              <p className="text-xs text-white/70 truncate">
                {SHOP_INFO.brandName}
              </p>
            </div>
          </div>

          {user && (
            <div className="flex items-center gap-3 shrink-0">
              <span className="hidden md:inline text-xs text-white/75 truncate max-w-[200px]">
                {user.email}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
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
                src={SHOP_INFO.logoImage}
                alt="Barbearia Maicon Douglas"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-full"
              />
            </div>

            <div>
              <h2 className="font-display text-xl font-bold text-[#111215]">
                Acesso do Barbeiro
              </h2>
              <p className="mt-1.5 text-sm text-[#52525B] leading-relaxed">
                Entre com a conta Google autorizada para gerenciar agendamentos, bloquear horários e ajustar o funcionamento.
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
              onClick={handleGoogleSignIn}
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
              Você entrou como <span className="font-semibold text-[#111215]">{user.email}</span>, mas esta conta não está cadastrada como administradora da Barbearia Maicon Douglas.
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleSignOut}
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
            {/* Feedback Banner */}
            {feedbackMsg && (
              <div className="rounded-xl bg-[#111215] text-white px-4 py-3 text-sm font-medium flex items-center gap-2 shadow-md">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{feedbackMsg}</span>
              </div>
            )}

            {/* Navigation Tabs + Date Controls */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div
                role="tablist"
                aria-label="Seções do painel"
                className="inline-flex items-center gap-1 p-1 bg-white rounded-xl border border-[#E5E7EB] self-start"
              >
                {(
                  [
                    { id: 'agenda', label: 'Agenda do Dia', icon: Calendar },
                    { id: 'bloqueios', label: 'Bloquear Horários', icon: Ban },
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
                      className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#111215] text-white'
                          : 'text-[#52525B] hover:text-[#111215] hover:bg-[#F4F5F7]'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {activeTab !== 'config' && (
                <div className="flex items-center gap-2 bg-white rounded-xl border border-[#E5E7EB] p-1.5 self-start md:self-auto">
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
            {activeTab !== 'config' && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
                  <p className="text-xs text-[#71717A]">Agendamentos ativos</p>
                  <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#111215]">
                    {kpis.totalActive}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
                  <p className="text-xs text-[#71717A]">Concluídos</p>
                  <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#16A34A]">
                    {kpis.completedCount}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
                  <p className="text-xs text-[#71717A]">Previsto no dia</p>
                  <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#111215]">
                    {formatCurrency(kpis.revenue)}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4">
                  <p className="text-xs text-[#71717A]">Horários livres</p>
                  <p className="mt-1 font-mono tabular-nums text-2xl font-bold text-[#111215]">
                    {kpis.freeCount}
                  </p>
                </div>
              </div>
            )}

            {/* ==================== TAB 1: AGENDA DO DIA ==================== */}
            {activeTab === 'agenda' && (
              <section className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
                <div className="px-5 py-4 border-b border-[#F0F1F3] flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#111215]">
                      {formatDateLongPt(selectedDate)}
                    </h2>
                    <p className="text-xs text-[#71717A]">
                      Atualização em tempo real conforme clientes agendam pelo link
                    </p>
                  </div>
                </div>

                {loadingData ? (
                  <div className="p-8 text-center text-sm text-[#71717A]">
                    Carregando agenda...
                  </div>
                ) : bookings.length === 0 ? (
                  <div className="p-10 text-center space-y-1.5">
                    <Calendar className="w-8 h-8 text-[#A1A1AA] mx-auto" />
                    <p className="font-display text-sm font-bold text-[#111215]">
                      Nenhum agendamento nesta data
                    </p>
                    <p className="text-xs text-[#71717A]">
                      Quando um cliente marcar um horário para este dia, ele aparecerá aqui na hora.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#F0F1F3]">
                    {bookings.map((b) => {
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
                            <a
                              href={buildClientWhatsAppUrl(
                                b.customerPhone,
                                b.customerName,
                                b.date,
                                b.startTime,
                                b.serviceNames
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#16A34A] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#15803D] transition-colors"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              WhatsApp
                            </a>

                            {b.status !== 'completed' && b.status !== 'cancelled' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleStatusChange(b, 'completed')}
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
                                onClick={() => handleStatusChange(b, 'no_show')}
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
                                onClick={() => handleStatusChange(b, 'cancelled')}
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
                )}
              </section>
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
                      disabled={actionBusyId !== null}
                      onClick={handleBlockWholeDay}
                      className="min-h-[38px] px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Fechar dia inteiro
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyId !== null}
                      onClick={handleUnblockWholeDay}
                      className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#E5E7EB] text-[#111215] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F5F7] disabled:opacity-50 cursor-pointer"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      Liberar bloqueios
                    </button>
                  </div>
                </div>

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
                        onClick={() => handleToggleSlotBlock(timeStr)}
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
              </section>
            )}

            {/* ==================== TAB 3: CONFIGURAÇÕES ==================== */}
            {activeTab === 'config' && (
              <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 max-w-2xl space-y-6">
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

                <div>
                  <label
                    htmlFor="cfg-notice"
                    className="block text-sm font-semibold text-[#111215] mb-1.5"
                  >
                    Aviso no topo da vitrine <span className="font-normal text-[#71717A]">(opcional)</span>
                  </label>
                  <input
                    id="cfg-notice"
                    type="text"
                    maxLength={200}
                    placeholder="Ex: Feriado sexta-feira: atendimento especial das 09h às 15h"
                    value={draftConfig.notice ?? ''}
                    onChange={(e) =>
                      setDraftConfig((p) => ({ ...p, notice: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215]"
                  />
                </div>

                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={handleSaveConfig}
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
            )}
          </div>
        )}
      </main>
    </div>
  );
}
