import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { SHOP_INFO } from '../data/catalog';
import {
  DEFAULT_SHOP_CONFIG,
  makeSlotId,
  normalizePhoneDigits,
  type ShopConfigData,
} from '../utils/scheduling';

export type SlotKind = 'booking' | 'blocked';

export interface SlotRecord {
  id: string;
  date: string;
  time: string;
  kind: SlotKind;
  bookingId?: string;
  reason?: string;
}

export type BookingStatus = 'confirmed' | 'completed' | 'cancelled' | 'no_show';

export interface BookingRecord {
  id: string;
  customerName: string;
  customerPhone: string;
  customerBirthDate?: string;
  notes?: string;
  serviceIds: string[];
  serviceNames: string[];
  totalPriceReais: number;
  totalDurationMin: number;
  date: string;
  startTime: string;
  primarySlotId: string;
  slotIds: string[];
  barberName: string;
  status: BookingStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface LocalClientProfile {
  name: string;
  phone: string;
  birthDate?: string;
  lastBookedAt: string;
}

const LOCAL_PROFILES_KEY = 'maicon_douglas_client_profiles_v1';

export function lookupLocalClientProfile(phone: string): LocalClientProfile | null {
  try {
    const digits = normalizePhoneDigits(phone);
    if (digits.length < 10) return null;
    const raw = localStorage.getItem(LOCAL_PROFILES_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, LocalClientProfile>;
    return map[digits] ?? null;
  } catch {
    return null;
  }
}

export function saveLocalClientProfile(profile: {
  name: string;
  phone: string;
  birthDate?: string;
}): void {
  try {
    const digits = normalizePhoneDigits(profile.phone);
    if (digits.length < 10) return;
    const raw = localStorage.getItem(LOCAL_PROFILES_KEY);
    const map: Record<string, LocalClientProfile> = raw ? JSON.parse(raw) : {};
    map[digits] = {
      name: profile.name.trim(),
      phone: profile.phone.trim(),
      birthDate: profile.birthDate?.trim() || '',
      lastBookedAt: new Date().toISOString(),
    };
    localStorage.setItem(LOCAL_PROFILES_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private mode issues
  }
}

export async function fetchShopConfig(): Promise<ShopConfigData> {
  const path = 'shopConfig/main';
  try {
    const snap = await getDoc(doc(db, 'shopConfig', 'main'));
    if (!snap.exists()) {
      return DEFAULT_SHOP_CONFIG;
    }
    const data = snap.data();
    return {
      openDays: Array.isArray(data.openDays) && data.openDays.length > 0 ? data.openDays : DEFAULT_SHOP_CONFIG.openDays,
      openHour: typeof data.openHour === 'string' ? data.openHour : DEFAULT_SHOP_CONFIG.openHour,
      closeHour: typeof data.closeHour === 'string' ? data.closeHour : DEFAULT_SHOP_CONFIG.closeHour,
      slotIntervalMin:
        typeof data.slotIntervalMin === 'number' ? data.slotIntervalMin : DEFAULT_SHOP_CONFIG.slotIntervalMin,
      notice: typeof data.notice === 'string' ? data.notice : '',
    };
  } catch (error) {
    // If permission denied or offline, fall back gracefully only after logging structured context
    console.warn('Could not read shopConfig/main, using defaults:', error);
    return DEFAULT_SHOP_CONFIG;
  }
}

export async function saveShopConfig(config: ShopConfigData): Promise<void> {
  const path = 'shopConfig/main';
  try {
    const payload: Record<string, unknown> = {
      openDays: config.openDays.slice(0, 7),
      openHour: config.openHour.slice(0, 5),
      closeHour: config.closeHour.slice(0, 5),
      slotIntervalMin: config.slotIntervalMin,
      updatedAt: serverTimestamp(),
    };
    if (config.notice && config.notice.trim()) {
      payload.notice = config.notice.trim().slice(0, 200);
    }
    await setDoc(doc(db, 'shopConfig', 'main'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchSlotsForDate(dateIso: string): Promise<SlotRecord[]> {
  const path = 'slots';
  try {
    const q = query(collection(db, path), where('date', '==', dateIso), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        date: String(data.date),
        time: String(data.time),
        kind: (data.kind === 'blocked' ? 'blocked' : 'booking') as SlotKind,
        bookingId: typeof data.bookingId === 'string' ? data.bookingId : undefined,
        reason: typeof data.reason === 'string' ? data.reason : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeSlotsForDate(
  dateIso: string,
  onData: (slots: SlotRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'slots';
  const q = query(collection(db, path), where('date', '==', dateIso), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          date: String(data.date),
          time: String(data.time),
          kind: (data.kind === 'blocked' ? 'blocked' : 'booking') as SlotKind,
          bookingId: typeof data.bookingId === 'string' ? data.bookingId : undefined,
          reason: typeof data.reason === 'string' ? data.reason : undefined,
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) onError(wrapped as Error);
      }
    }
  );
}

export interface CreateBookingInput {
  customerName: string;
  customerPhone: string;
  customerBirthDate?: string;
  notes?: string;
  serviceIds: string[];
  serviceNames: string[];
  totalPriceReais: number;
  totalDurationMin: number;
  date: string;
  startTime: string;
  requiredTimes: string[];
}

export async function createAtomicBooking(input: CreateBookingInput): Promise<BookingRecord> {
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  const bookingId = `bk_${Date.now()}_${randomSuffix}`;
  const slotIds = input.requiredTimes.map((t) => makeSlotId(input.date, t));
  const primarySlotId = slotIds[0];

  const cleanName = input.customerName.trim().slice(0, 80);
  const cleanPhone = input.customerPhone.trim().slice(0, 20);
  const cleanBirthDate = input.customerBirthDate?.trim().slice(0, 20) || '';
  const cleanNotes = input.notes?.trim().slice(0, 300) || '';

  const bookingPayload: Record<string, unknown> = {
    customerName: cleanName,
    customerPhone: cleanPhone,
    serviceIds: input.serviceIds.slice(0, 10),
    serviceNames: input.serviceNames.slice(0, 10),
    totalPriceReais: Math.round(input.totalPriceReais * 100) / 100,
    totalDurationMin: Math.max(5, Math.min(360, Math.round(input.totalDurationMin))),
    date: input.date,
    startTime: input.startTime,
    primarySlotId,
    slotIds: slotIds.slice(0, 12),
    barberName: SHOP_INFO.barberName,
    status: 'confirmed',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (cleanBirthDate) {
    bookingPayload.customerBirthDate = cleanBirthDate;
  }
  if (cleanNotes) {
    bookingPayload.notes = cleanNotes;
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'bookings', bookingId), bookingPayload);

  for (let i = 0; i < input.requiredTimes.length; i++) {
    const t = input.requiredTimes[i];
    const sid = slotIds[i];
    batch.set(doc(db, 'slots', sid), {
      date: input.date,
      time: t,
      kind: 'booking',
      bookingId,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    saveLocalClientProfile({
      name: cleanName,
      phone: cleanPhone,
      birthDate: cleanBirthDate,
    });
    return {
      id: bookingId,
      customerName: cleanName,
      customerPhone: cleanPhone,
      customerBirthDate: cleanBirthDate || undefined,
      notes: cleanNotes || undefined,
      serviceIds: input.serviceIds,
      serviceNames: input.serviceNames,
      totalPriceReais: input.totalPriceReais,
      totalDurationMin: input.totalDurationMin,
      date: input.date,
      startTime: input.startTime,
      primarySlotId,
      slotIds,
      barberName: SHOP_INFO.barberName,
      status: 'confirmed',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `bookings/${bookingId}`);
  }
}

export function subscribeAdminBookingsForDate(
  dateIso: string,
  onData: (bookings: BookingRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'bookings';
  const q = query(collection(db, path), where('date', '==', dateIso), limit(80));
  return onSnapshot(
    q,
    (snap) => {
      const items: BookingRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          customerName: String(data.customerName ?? ''),
          customerPhone: String(data.customerPhone ?? ''),
          customerBirthDate: typeof data.customerBirthDate === 'string' ? data.customerBirthDate : undefined,
          notes: typeof data.notes === 'string' ? data.notes : undefined,
          serviceIds: Array.isArray(data.serviceIds) ? data.serviceIds.map(String) : [],
          serviceNames: Array.isArray(data.serviceNames) ? data.serviceNames.map(String) : [],
          totalPriceReais: Number(data.totalPriceReais ?? 0),
          totalDurationMin: Number(data.totalDurationMin ?? 30),
          date: String(data.date ?? ''),
          startTime: String(data.startTime ?? ''),
          primarySlotId: String(data.primarySlotId ?? ''),
          slotIds: Array.isArray(data.slotIds) ? data.slotIds.map(String) : [],
          barberName: String(data.barberName ?? SHOP_INFO.barberName),
          status: (data.status as BookingStatus) || 'confirmed',
          createdAt: data.createdAt as Timestamp | undefined,
          updatedAt: data.updatedAt as Timestamp | undefined,
        };
      });
      items.sort((a, b) => a.startTime.localeCompare(b.startTime));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) onError(wrapped as Error);
      }
    }
  );
}

export async function fetchRecentAdminBookings(): Promise<BookingRecord[]> {
  const path = 'bookings';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          customerName: String(data.customerName ?? ''),
          customerPhone: String(data.customerPhone ?? ''),
          customerBirthDate: typeof data.customerBirthDate === 'string' ? data.customerBirthDate : undefined,
          notes: typeof data.notes === 'string' ? data.notes : undefined,
          serviceIds: Array.isArray(data.serviceIds) ? data.serviceIds.map(String) : [],
          serviceNames: Array.isArray(data.serviceNames) ? data.serviceNames.map(String) : [],
          totalPriceReais: Number(data.totalPriceReais ?? 0),
          totalDurationMin: Number(data.totalDurationMin ?? 30),
          date: String(data.date ?? ''),
          startTime: String(data.startTime ?? ''),
          primarySlotId: String(data.primarySlotId ?? ''),
          slotIds: Array.isArray(data.slotIds) ? data.slotIds.map(String) : [],
          barberName: String(data.barberName ?? SHOP_INFO.barberName),
          status: (data.status as BookingStatus) || 'confirmed',
          createdAt: data.createdAt as Timestamp | undefined,
          updatedAt: data.updatedAt as Timestamp | undefined,
        };
      })
      .sort((a, b) => `${b.date}_${b.startTime}`.localeCompare(`${a.date}_${a.startTime}`));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateBookingStatus(
  booking: BookingRecord,
  nextStatus: BookingStatus
): Promise<void> {
  const path = `bookings/${booking.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'bookings', booking.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });

    // If cancelled, release the occupied slots so other clients can book them
    if (nextStatus === 'cancelled') {
      for (const sid of booking.slotIds) {
        batch.delete(doc(db, 'slots', sid));
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function blockTimeSlot(dateIso: string, timeHHMM: string, reason = 'Bloqueado pelo barbeiro'): Promise<void> {
  const slotId = makeSlotId(dateIso, timeHHMM);
  const path = `slots/${slotId}`;
  try {
    await setDoc(doc(db, 'slots', slotId), {
      date: dateIso,
      time: timeHHMM,
      kind: 'blocked',
      reason: reason.trim().slice(0, 120) || 'Bloqueado pelo barbeiro',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function unblockTimeSlot(slotId: string): Promise<void> {
  const path = `slots/${slotId}`;
  try {
    await deleteDoc(doc(db, 'slots', slotId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function blockEntireDay(dateIso: string, times: string[], existingSlotIds: Set<string>): Promise<void> {
  const path = 'slots';
  try {
    const batch = writeBatch(db);
    let count = 0;
    for (const t of times) {
      const sid = makeSlotId(dateIso, t);
      if (!existingSlotIds.has(sid)) {
        batch.set(doc(db, 'slots', sid), {
          date: dateIso,
          time: t,
          kind: 'blocked',
          reason: 'Agenda fechada',
          createdAt: serverTimestamp(),
        });
        count++;
      }
    }
    if (count > 0) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function unblockAllBlockedForDate(slots: SlotRecord[]): Promise<void> {
  const path = 'slots';
  try {
    const batch = writeBatch(db);
    let count = 0;
    for (const s of slots) {
      if (s.kind === 'blocked') {
        batch.delete(doc(db, 'slots', s.id));
        count++;
      }
    }
    if (count > 0) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
