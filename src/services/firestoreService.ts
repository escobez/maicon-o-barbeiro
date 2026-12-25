import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DEFAULT_MONTHLY_PLANS,
  DEFAULT_SERVICES,
  DEFAULT_SHOP_PROFILE,
  type BarbershopService,
  type MonthlyPlan,
  type ServiceCategoryId,
  type ShopProfileData,
} from '../data/catalog';
import {
  DEFAULT_REMINDER_TEMPLATE,
  DEFAULT_SHOP_CONFIG,
  makeSlotId,
  normalizeMinCancelHours,
  normalizePhoneDigits,
  normalizeReminderLeadMinutes,
  type DateScheduleOverride,
  type NoticeTone,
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
  reminderSentAt?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AdminEmailRecord {
  email: string;
  name: string;
  role: 'admin';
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

export interface LocalClientBooking {
  id: string;
  clientToken: string;
  customerName: string;
  customerPhone: string;
  serviceIds: string[];
  serviceNames: string[];
  totalPriceReais: number;
  totalDurationMin: number;
  date: string;
  startTime: string;
  primarySlotId: string;
  slotIds: string[];
  barberName: string;
  status: 'confirmed' | 'cancelled';
  createdAtIso: string;
}

const LOCAL_CLIENT_BOOKINGS_KEY = 'bmd_client_bookings_v1';

export function generateClientToken(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  const bytes = new Uint8Array(32);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function getLocalClientBookings(): LocalClientBooking[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_CLIENT_BOOKINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (b): b is LocalClientBooking =>
          Boolean(b) &&
          typeof b === 'object' &&
          typeof b.id === 'string' &&
          typeof b.clientToken === 'string' &&
          typeof b.date === 'string' &&
          typeof b.startTime === 'string' &&
          Array.isArray(b.slotIds)
      )
      .sort((a, b) => {
        const cmp = a.date.localeCompare(b.date);
        return cmp !== 0 ? cmp : a.startTime.localeCompare(b.startTime);
      });
  } catch {
    return [];
  }
}

function writeLocalClientBookings(items: LocalClientBooking[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_CLIENT_BOOKINGS_KEY, JSON.stringify(items.slice(0, 25)));
    window.dispatchEvent(new CustomEvent('bmd:client-bookings-updated'));
  } catch {
    // Ignore storage quota or private mode issues
  }
}

export function saveLocalClientBooking(booking: LocalClientBooking): LocalClientBooking[] {
  const existing = getLocalClientBookings().filter((b) => b.id !== booking.id);
  const next = [...existing, booking].sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    return cmp !== 0 ? cmp : a.startTime.localeCompare(b.startTime);
  });
  writeLocalClientBookings(next);
  return next;
}

export function updateLocalClientBooking(
  bookingId: string,
  patch: Partial<LocalClientBooking>
): LocalClientBooking[] {
  const next = getLocalClientBookings().map((b) =>
    b.id === bookingId ? { ...b, ...patch } : b
  );
  writeLocalClientBookings(next);
  return next;
}

export function removeLocalClientBooking(bookingId: string): LocalClientBooking[] {
  const next = getLocalClientBookings().filter((b) => b.id !== bookingId);
  writeLocalClientBookings(next);
  return next;
}

function parseNoticeTone(val: unknown): NoticeTone {
  if (val === 'promo' || val === 'price' || val === 'holiday' || val === 'info') {
    return val;
  }
  return 'info';
}

function sanitizeDateOverrides(raw: unknown): DateScheduleOverride[] {
  if (!Array.isArray(raw)) return [];
  const byDate = new Map<string, DateScheduleOverride>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const date = typeof rec.date === 'string' ? rec.date.trim() : '';
    const openHour = typeof rec.openHour === 'string' ? rec.openHour.trim() : '';
    const closeHour = typeof rec.closeHour === 'string' ? rec.closeHour.trim() : '';
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !/^\d{2}:\d{2}$/.test(openHour) ||
      !/^\d{2}:\d{2}$/.test(closeHour)
    ) {
      continue;
    }
    const cleanLabel =
      typeof rec.label === 'string' ? rec.label.trim().slice(0, 60) : '';
    const entry: DateScheduleOverride = {
      date,
      isOpen: rec.isOpen !== false,
      openHour,
      closeHour,
      ...(cleanLabel ? { label: cleanLabel } : {}),
    };
    byDate.set(date, entry);
  }
  return Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 30);
}

// --- Shop Config ---
function parseShopConfigDoc(data: Record<string, unknown>): ShopConfigData {
  const notice = typeof data.notice === 'string' ? data.notice : '';
  const noticeEnabled =
    typeof data.noticeEnabled === 'boolean' ? data.noticeEnabled : notice.trim().length > 0;
  return {
    openDays:
      Array.isArray(data.openDays) && data.openDays.length > 0
        ? (data.openDays as number[])
        : DEFAULT_SHOP_CONFIG.openDays,
    openHour: typeof data.openHour === 'string' ? data.openHour : DEFAULT_SHOP_CONFIG.openHour,
    closeHour:
      typeof data.closeHour === 'string' ? data.closeHour : DEFAULT_SHOP_CONFIG.closeHour,
    slotIntervalMin:
      typeof data.slotIntervalMin === 'number'
        ? data.slotIntervalMin
        : DEFAULT_SHOP_CONFIG.slotIntervalMin,
    notice,
    noticeEnabled,
    noticeTone: parseNoticeTone(data.noticeTone),
    noticeLabel: typeof data.noticeLabel === 'string' ? data.noticeLabel : '',
    soundAlerts:
      typeof data.soundAlerts === 'boolean' ? data.soundAlerts : DEFAULT_SHOP_CONFIG.soundAlerts,
    reminderEnabled:
      typeof data.reminderEnabled === 'boolean'
        ? data.reminderEnabled
        : DEFAULT_SHOP_CONFIG.reminderEnabled,
    reminderLeadMinutes: normalizeReminderLeadMinutes(data.reminderLeadMinutes),
    reminderMessageTemplate:
      typeof data.reminderMessageTemplate === 'string' &&
      data.reminderMessageTemplate.trim().length > 0
        ? data.reminderMessageTemplate
        : DEFAULT_REMINDER_TEMPLATE,
    barberPreAlertEnabled:
      typeof data.barberPreAlertEnabled === 'boolean'
        ? data.barberPreAlertEnabled
        : DEFAULT_SHOP_CONFIG.barberPreAlertEnabled,
    minCancelHours: normalizeMinCancelHours(data.minCancelHours),
    dateOverrides: sanitizeDateOverrides(data.dateOverrides),
  };
}

export function subscribeShopConfig(onData: (config: ShopConfigData) => void): Unsubscribe {
  return onSnapshot(
    doc(db, 'shopConfig', 'main'),
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_SHOP_CONFIG);
        return;
      }
      onData(parseShopConfigDoc(snap.data()));
    },
    (error) => {
      console.warn('Could not subscribe to shopConfig/main:', error);
    }
  );
}

export async function saveShopConfig(config: ShopConfigData): Promise<void> {
  const path = 'shopConfig/main';
  try {
    const cleanNotice = (config.notice ?? '').trim().slice(0, 200);
    const cleanLabel = (config.noticeLabel ?? '').trim().slice(0, 30);
    const tone = parseNoticeTone(config.noticeTone);
    const cleanTemplate = (config.reminderMessageTemplate ?? DEFAULT_REMINDER_TEMPLATE)
      .trim()
      .slice(0, 500);
    const cleanOverrides = sanitizeDateOverrides(config.dateOverrides ?? []);

    const payload: Record<string, unknown> = {
      openDays: config.openDays.slice(0, 7),
      openHour: config.openHour.slice(0, 5),
      closeHour: config.closeHour.slice(0, 5),
      slotIntervalMin: config.slotIntervalMin,
      notice: cleanNotice,
      noticeEnabled: Boolean(config.noticeEnabled) && cleanNotice.length > 0,
      noticeTone: tone,
      noticeLabel: cleanLabel,
      soundAlerts: config.soundAlerts !== false,
      reminderEnabled: config.reminderEnabled !== false,
      reminderLeadMinutes: normalizeReminderLeadMinutes(config.reminderLeadMinutes),
      reminderMessageTemplate: cleanTemplate || DEFAULT_REMINDER_TEMPLATE,
      barberPreAlertEnabled: config.barberPreAlertEnabled !== false,
      minCancelHours: normalizeMinCancelHours(config.minCancelHours),
      dateOverrides: cleanOverrides,
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'shopConfig', 'main'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Shop Profile ---
function parseShopProfileDoc(d: Record<string, unknown>): ShopProfileData {
  return {
    brandName: typeof d.brandName === 'string' ? d.brandName : DEFAULT_SHOP_PROFILE.brandName,
    barberName: typeof d.barberName === 'string' ? d.barberName : DEFAULT_SHOP_PROFILE.barberName,
    tagline: typeof d.tagline === 'string' ? d.tagline : DEFAULT_SHOP_PROFILE.tagline,
    welcomeText:
      typeof d.welcomeText === 'string' ? d.welcomeText : DEFAULT_SHOP_PROFILE.welcomeText,
    address: typeof d.address === 'string' ? d.address : DEFAULT_SHOP_PROFILE.address,
    addressShort:
      typeof d.addressShort === 'string' ? d.addressShort : DEFAULT_SHOP_PROFILE.addressShort,
    mapsDirectUrl:
      typeof d.mapsDirectUrl === 'string' ? d.mapsDirectUrl : DEFAULT_SHOP_PROFILE.mapsDirectUrl,
    whatsappNumber:
      typeof d.whatsappNumber === 'string'
        ? d.whatsappNumber
        : DEFAULT_SHOP_PROFILE.whatsappNumber,
    whatsappDisplay:
      typeof d.whatsappDisplay === 'string'
        ? d.whatsappDisplay
        : DEFAULT_SHOP_PROFILE.whatsappDisplay,
    instagramHandle:
      typeof d.instagramHandle === 'string'
        ? d.instagramHandle
        : DEFAULT_SHOP_PROFILE.instagramHandle,
    instagramUrl:
      typeof d.instagramUrl === 'string' ? d.instagramUrl : DEFAULT_SHOP_PROFILE.instagramUrl,
    logoImage: typeof d.logoImage === 'string' ? d.logoImage : DEFAULT_SHOP_PROFILE.logoImage,
    headerBgImage:
      typeof d.headerBgImage === 'string' ? d.headerBgImage : DEFAULT_SHOP_PROFILE.headerBgImage,
    paymentMethods:
      typeof d.paymentMethods === 'string'
        ? d.paymentMethods
        : DEFAULT_SHOP_PROFILE.paymentMethods,
    shopPolicies:
      typeof d.shopPolicies === 'string' ? d.shopPolicies : DEFAULT_SHOP_PROFILE.shopPolicies,
    cortesTitle:
      typeof d.cortesTitle === 'string' && d.cortesTitle.trim()
        ? d.cortesTitle
        : DEFAULT_SHOP_PROFILE.cortesTitle,
    cortesSubtitle:
      typeof d.cortesSubtitle === 'string' && d.cortesSubtitle.trim()
        ? d.cortesSubtitle
        : DEFAULT_SHOP_PROFILE.cortesSubtitle,
    adicionaisTitle:
      typeof d.adicionaisTitle === 'string' && d.adicionaisTitle.trim()
        ? d.adicionaisTitle
        : DEFAULT_SHOP_PROFILE.adicionaisTitle,
    adicionaisSubtitle:
      typeof d.adicionaisSubtitle === 'string' && d.adicionaisSubtitle.trim()
        ? d.adicionaisSubtitle
        : DEFAULT_SHOP_PROFILE.adicionaisSubtitle,
    tratamentosTitle:
      typeof d.tratamentosTitle === 'string' && d.tratamentosTitle.trim()
        ? d.tratamentosTitle
        : DEFAULT_SHOP_PROFILE.tratamentosTitle,
    tratamentosSubtitle:
      typeof d.tratamentosSubtitle === 'string' && d.tratamentosSubtitle.trim()
        ? d.tratamentosSubtitle
        : DEFAULT_SHOP_PROFILE.tratamentosSubtitle,
    planosTitle:
      typeof d.planosTitle === 'string' && d.planosTitle.trim()
        ? d.planosTitle
        : DEFAULT_SHOP_PROFILE.planosTitle,
    planosSubtitle:
      typeof d.planosSubtitle === 'string' && d.planosSubtitle.trim()
        ? d.planosSubtitle
        : DEFAULT_SHOP_PROFILE.planosSubtitle,
    aboutEnabled:
      typeof d.aboutEnabled === 'boolean' ? d.aboutEnabled : DEFAULT_SHOP_PROFILE.aboutEnabled,
    aboutTitle:
      typeof d.aboutTitle === 'string' && d.aboutTitle.trim()
        ? d.aboutTitle
        : DEFAULT_SHOP_PROFILE.aboutTitle,
    aboutExperienceHighlight:
      typeof d.aboutExperienceHighlight === 'string'
        ? d.aboutExperienceHighlight
        : DEFAULT_SHOP_PROFILE.aboutExperienceHighlight,
    aboutStory:
      typeof d.aboutStory === 'string' ? d.aboutStory : DEFAULT_SHOP_PROFILE.aboutStory,
    aboutQuote:
      typeof d.aboutQuote === 'string' ? d.aboutQuote : DEFAULT_SHOP_PROFILE.aboutQuote,
    aboutImageUrl:
      typeof d.aboutImageUrl === 'string' && d.aboutImageUrl.trim()
        ? d.aboutImageUrl
        : DEFAULT_SHOP_PROFILE.aboutImageUrl,
  };
}

export function subscribeShopProfile(onData: (profile: ShopProfileData) => void): Unsubscribe {
  return onSnapshot(
    doc(db, 'shopProfile', 'main'),
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_SHOP_PROFILE);
        return;
      }
      onData(parseShopProfileDoc(snap.data()));
    },
    (error) => {
      console.warn('Could not subscribe to shopProfile/main:', error);
    }
  );
}

function trimMediaField(url: string): string {
  const trimmed = url.trim();
  if (trimmed.startsWith('data:image/')) {
    return trimmed.slice(0, 350_000);
  }
  return trimmed.slice(0, 500);
}

export async function saveShopProfile(profile: ShopProfileData): Promise<void> {
  const path = 'shopProfile/main';
  try {
    const cleanPhoneDigits = profile.whatsappNumber.replace(/\D/g, '').slice(0, 15);
    await setDoc(doc(db, 'shopProfile', 'main'), {
      brandName: profile.brandName.trim().slice(0, 80),
      barberName: profile.barberName.trim().slice(0, 60),
      tagline: profile.tagline.trim().slice(0, 140),
      welcomeText: profile.welcomeText.trim().slice(0, 200),
      address: profile.address.trim().slice(0, 200),
      addressShort: profile.addressShort.trim().slice(0, 140),
      mapsDirectUrl: profile.mapsDirectUrl.trim().slice(0, 500),
      whatsappNumber: cleanPhoneDigits,
      whatsappDisplay: profile.whatsappDisplay.trim().slice(0, 24),
      instagramHandle: profile.instagramHandle.trim().slice(0, 60),
      instagramUrl: profile.instagramUrl.trim().slice(0, 500),
      logoImage: trimMediaField(profile.logoImage),
      headerBgImage: trimMediaField(profile.headerBgImage),
      paymentMethods: (profile.paymentMethods ?? '').trim().slice(0, 160),
      shopPolicies: (profile.shopPolicies ?? '').trim().slice(0, 240),
      cortesTitle: (profile.cortesTitle ?? '').trim().slice(0, 80),
      cortesSubtitle: (profile.cortesSubtitle ?? '').trim().slice(0, 160),
      adicionaisTitle: (profile.adicionaisTitle ?? '').trim().slice(0, 80),
      adicionaisSubtitle: (profile.adicionaisSubtitle ?? '').trim().slice(0, 160),
      tratamentosTitle: (profile.tratamentosTitle ?? '').trim().slice(0, 80),
      tratamentosSubtitle: (profile.tratamentosSubtitle ?? '').trim().slice(0, 160),
      planosTitle: (profile.planosTitle ?? '').trim().slice(0, 80),
      planosSubtitle: (profile.planosSubtitle ?? '').trim().slice(0, 160),
      aboutEnabled: profile.aboutEnabled !== false,
      aboutTitle: (profile.aboutTitle ?? '').trim().slice(0, 60) || DEFAULT_SHOP_PROFILE.aboutTitle,
      aboutExperienceHighlight: (profile.aboutExperienceHighlight ?? '').trim().slice(0, 80),
      aboutStory: (profile.aboutStory ?? '').trim().slice(0, 800),
      aboutQuote: (profile.aboutQuote ?? '').trim().slice(0, 220),
      aboutImageUrl: profile.aboutImageUrl?.trim() ? trimMediaField(profile.aboutImageUrl) : '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Dynamic Services Catalog ---
function parseServiceDoc(id: string, data: Record<string, unknown>): BarbershopService {
  const cat =
    data.categoryId === 'adicionais' || data.categoryId === 'tratamentos'
      ? (data.categoryId as ServiceCategoryId)
      : 'cortes';
  const imageUrl =
    typeof data.imageUrl === 'string'
      ? data.imageUrl
      : '/assets/aistudio/foto1_47aa8cee.jpeg';
  const gallery =
    Array.isArray(data.galleryImages) && data.galleryImages.length > 0
      ? data.galleryImages.map(String)
      : [imageUrl];
  const rawOriginal =
    typeof data.originalPriceReais === 'number' && Number.isFinite(data.originalPriceReais)
      ? data.originalPriceReais
      : undefined;
  return {
    id,
    categoryId: cat,
    name: String(data.name ?? ''),
    description: String(data.description ?? ''),
    includedNote: typeof data.includedNote === 'string' ? data.includedNote : undefined,
    priceReais: Number(data.priceReais ?? 0),
    originalPriceReais: rawOriginal && rawOriginal > 0 ? rawOriginal : undefined,
    promoLabel:
      typeof data.promoLabel === 'string' && data.promoLabel.trim()
        ? data.promoLabel.trim()
        : undefined,
    durationMin: Number(data.durationMin ?? 30),
    imageUrl,
    galleryImages: gallery,
    featured: Boolean(data.featured),
    active: data.active !== false,
    sortOrder: Number(data.sortOrder ?? 99),
  };
}

export function subscribeServicesCatalog(
  includeInactive: boolean,
  onData: (result: { items: BarbershopService[]; isCustom: boolean }) => void
): Unsubscribe {
  const q = includeInactive
    ? query(collection(db, 'services'), limit(100))
    : query(collection(db, 'services'), where('active', '==', true), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        // Never overwrite UI/state with defaults if this is just an empty local cache before server sync
        if (snap.metadata.fromCache) return;
        onData({ items: DEFAULT_SERVICES, isCustom: false });
        return;
      }
      const items = snap.docs
        .map((d) => parseServiceDoc(d.id, d.data()))
        .sort((a, b) => a.sortOrder - b.sortOrder);
      onData({ items, isCustom: true });
    },
    (error) => {
      console.warn('Could not subscribe to dynamic services:', error);
    }
  );
}

export async function saveServiceItem(service: BarbershopService): Promise<void> {
  const path = `services/${service.id}`;
  try {
    const cleanPrimary = trimMediaField(service.imageUrl);
    const uniqueExtras: string[] = [];
    let totalBytes = cleanPrimary.length;
    for (const raw of service.galleryImages) {
      const candidate = trimMediaField(raw);
      if (!candidate || candidate === cleanPrimary || uniqueExtras.includes(candidate)) continue;
      // Keep the Firestore document safely below the 1 MB hard limit (max ~680 KB of image data)
      if (totalBytes + candidate.length > 680_000) continue;
      uniqueExtras.push(candidate);
      totalBytes += candidate.length;
      if (uniqueExtras.length >= 4) break;
    }
    const gallery = [cleanPrimary, ...uniqueExtras];

    const rawPrice = Number(service.priceReais);
    const safePrice = Number.isFinite(rawPrice) ? Math.round(Math.max(0, Math.min(5000, rawPrice)) * 100) / 100 : 0;
    const rawDuration = Number(service.durationMin);
    const safeDuration = Number.isFinite(rawDuration) ? Math.max(5, Math.min(360, Math.round(rawDuration))) : 30;
    const rawOrder = Number(service.sortOrder ?? 1);
    const safeOrder = Number.isFinite(rawOrder) ? Math.max(0, Math.min(1000, Math.round(rawOrder))) : 1;

    const payload: Record<string, unknown> = {
      categoryId: service.categoryId,
      name: service.name.trim().slice(0, 80),
      description: service.description.trim().slice(0, 260),
      priceReais: safePrice,
      durationMin: safeDuration,
      imageUrl: cleanPrimary,
      galleryImages: gallery,
      featured: Boolean(service.featured),
      active: service.active !== false,
      sortOrder: safeOrder,
      updatedAt: serverTimestamp(),
    };
    if (service.includedNote && service.includedNote.trim()) {
      payload.includedNote = service.includedNote.trim().slice(0, 160);
    }
    const rawOriginalPrice =
      service.originalPriceReais !== undefined ? Number(service.originalPriceReais) : NaN;
    if (Number.isFinite(rawOriginalPrice) && rawOriginalPrice > 0 && rawOriginalPrice <= 5000) {
      payload.originalPriceReais = Math.round(rawOriginalPrice * 100) / 100;
    }
    if (service.promoLabel && service.promoLabel.trim()) {
      payload.promoLabel = service.promoLabel.trim().slice(0, 30);
    }
    await setDoc(doc(db, 'services', service.id), payload);
    servicesConfirmedInCloud = true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteServiceItem(serviceId: string): Promise<void> {
  const path = `services/${serviceId}`;
  try {
    await deleteDoc(doc(db, 'services', serviceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

let servicesConfirmedInCloud = false;

/**
 * Non-destructive one-time initializer for `/services`.
 * Always verifies directly against the Firestore server first and NEVER overwrites
 * existing documents — preventing custom cut prices or photos from ever resetting.
 */
export async function seedDefaultServicesToFirestore(): Promise<void> {
  if (servicesConfirmedInCloud) return;
  const path = 'services';
  try {
    const checkQuery = query(collection(db, 'services'), limit(1));
    let existingSnap;
    try {
      existingSnap = await getDocsFromServer(checkQuery);
    } catch {
      existingSnap = await getDocs(checkQuery);
    }

    if (!existingSnap.empty) {
      servicesConfirmedInCloud = true;
      return;
    }

    const batch = writeBatch(db);
    for (const s of DEFAULT_SERVICES) {
      const payload: Record<string, unknown> = {
        categoryId: s.categoryId,
        name: s.name,
        description: s.description,
        priceReais: s.priceReais,
        durationMin: s.durationMin,
        imageUrl: s.imageUrl,
        galleryImages: s.galleryImages,
        featured: Boolean(s.featured),
        active: true,
        sortOrder: s.sortOrder,
        updatedAt: serverTimestamp(),
      };
      if (s.includedNote) payload.includedNote = s.includedNote;
      batch.set(doc(db, 'services', s.id), payload);
    }
    await batch.commit();
    servicesConfirmedInCloud = true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Dynamic Monthly Plans ---
function parsePlanDoc(id: string, data: Record<string, unknown>): MonthlyPlan {
  return {
    id,
    name: String(data.name ?? ''),
    subtitle: String(data.subtitle ?? ''),
    priceReais: Number(data.priceReais ?? 0),
    billingCycle: String(data.billingCycle ?? '/mês'),
    description: String(data.description ?? ''),
    features: Array.isArray(data.features) ? data.features.map(String) : [],
    featured: Boolean(data.featured),
    active: data.active !== false,
    sortOrder: Number(data.sortOrder ?? 99),
  };
}

export function subscribePlansCatalog(
  includeInactive: boolean,
  onData: (result: { items: MonthlyPlan[]; isCustom: boolean }) => void
): Unsubscribe {
  const q = includeInactive
    ? query(collection(db, 'plans'), limit(30))
    : query(collection(db, 'plans'), where('active', '==', true), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        if (snap.metadata.fromCache) return;
        onData({ items: DEFAULT_MONTHLY_PLANS, isCustom: false });
        return;
      }
      const items = snap.docs
        .map((d) => parsePlanDoc(d.id, d.data()))
        .sort((a, b) => a.sortOrder - b.sortOrder);
      onData({ items, isCustom: true });
    },
    (error) => {
      console.warn('Could not subscribe to dynamic plans:', error);
    }
  );
}

export async function savePlanItem(plan: MonthlyPlan): Promise<void> {
  const path = `plans/${plan.id}`;
  try {
    const cleanFeatures = plan.features
      .map((f) => f.trim().slice(0, 140))
      .filter((f) => f.length > 0)
      .slice(0, 8);
    const rawPrice = Number(plan.priceReais);
    const safePrice = Number.isFinite(rawPrice) ? Math.round(Math.max(0, Math.min(5000, rawPrice)) * 100) / 100 : 0;
    const rawOrder = Number(plan.sortOrder ?? 1);
    const safeOrder = Number.isFinite(rawOrder) ? Math.max(0, Math.min(1000, Math.round(rawOrder))) : 1;

    await setDoc(doc(db, 'plans', plan.id), {
      name: plan.name.trim().slice(0, 80),
      subtitle: plan.subtitle.trim().slice(0, 60),
      priceReais: safePrice,
      billingCycle: plan.billingCycle.trim().slice(0, 20) || '/mês',
      description: plan.description.trim().slice(0, 240),
      features: cleanFeatures.length > 0 ? cleanFeatures : ['Corte masculino incluso'],
      featured: Boolean(plan.featured),
      active: plan.active !== false,
      sortOrder: safeOrder,
      updatedAt: serverTimestamp(),
    });
    plansConfirmedInCloud = true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePlanItem(planId: string): Promise<void> {
  const path = `plans/${planId}`;
  try {
    await deleteDoc(doc(db, 'plans', planId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

let plansConfirmedInCloud = false;

/**
 * Non-destructive one-time initializer for `/plans`.
 * Always verifies directly against the Firestore server first and NEVER overwrites
 * existing monthly plans.
 */
export async function seedDefaultPlansToFirestore(): Promise<void> {
  if (plansConfirmedInCloud) return;
  const path = 'plans';
  try {
    const checkQuery = query(collection(db, 'plans'), limit(1));
    let existingSnap;
    try {
      existingSnap = await getDocsFromServer(checkQuery);
    } catch {
      existingSnap = await getDocs(checkQuery);
    }

    if (!existingSnap.empty) {
      plansConfirmedInCloud = true;
      return;
    }

    const batch = writeBatch(db);
    for (const p of DEFAULT_MONTHLY_PLANS) {
      batch.set(doc(db, 'plans', p.id), {
        name: p.name,
        subtitle: p.subtitle,
        priceReais: p.priceReais,
        billingCycle: p.billingCycle,
        description: p.description,
        features: p.features,
        featured: Boolean(p.featured),
        active: true,
        sortOrder: p.sortOrder,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    plansConfirmedInCloud = true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Authorized Admin Emails ---
export async function fetchAuthorizedAdminEmails(): Promise<AdminEmailRecord[]> {
  const path = 'adminEmails';
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        email: String(data.email ?? d.id).toLowerCase(),
        name: String(data.name ?? 'Administrador'),
        role: 'admin',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addAuthorizedAdminEmail(emailRaw: string, nameRaw: string): Promise<void> {
  const email = emailRaw.trim().toLowerCase();
  const path = `adminEmails/${email}`;
  try {
    await setDoc(doc(db, 'adminEmails', email), {
      email,
      name: nameRaw.trim().slice(0, 80) || 'Barbeiro',
      role: 'admin',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeAuthorizedAdminEmail(emailRaw: string): Promise<void> {
  const email = emailRaw.trim().toLowerCase();
  const path = `adminEmails/${email}`;
  try {
    await deleteDoc(doc(db, 'adminEmails', email));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Slots & Bookings ---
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
  barberName: string;
}

export async function createAtomicBooking(input: CreateBookingInput): Promise<BookingRecord> {
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  const bookingId = `bk_${Date.now()}_${randomSuffix}`;
  const clientToken = generateClientToken();
  const slotIds = input.requiredTimes.map((t) => makeSlotId(input.date, t));
  const primarySlotId = slotIds[0];

  const cleanName = input.customerName.trim().slice(0, 80);
  const cleanPhone = input.customerPhone.trim().slice(0, 20);
  const cleanBirthDate = input.customerBirthDate?.trim().slice(0, 20) || '';
  const cleanNotes = input.notes?.trim().slice(0, 300) || '';
  const cleanBarber = input.barberName.trim().slice(0, 60) || DEFAULT_SHOP_PROFILE.barberName;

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
    barberName: cleanBarber,
    status: 'confirmed',
    clientToken,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (cleanBirthDate) bookingPayload.customerBirthDate = cleanBirthDate;
  if (cleanNotes) bookingPayload.notes = cleanNotes;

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
    saveLocalClientBooking({
      id: bookingId,
      clientToken,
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
      barberName: cleanBarber,
      status: 'confirmed',
      createdAtIso: new Date().toISOString(),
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
      barberName: cleanBarber,
      status: 'confirmed',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `bookings/${bookingId}`);
  }
}

export async function verifyClientBookingLiveStatus(
  booking: LocalClientBooking
): Promise<'confirmed' | 'inactive' | 'error'> {
  try {
    const snap = await getDoc(doc(db, 'slots', booking.primarySlotId));
    if (!snap.exists()) return 'inactive';
    const data = snap.data();
    if (data.kind === 'booking' && data.bookingId === booking.id) {
      return 'confirmed';
    }
    return 'inactive';
  } catch {
    return 'error';
  }
}

export async function cancelClientBooking(booking: LocalClientBooking): Promise<void> {
  const path = `bookings/${booking.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'bookings', booking.id), {
      status: 'cancelled',
      clientActionProof: booking.clientToken,
      updatedAt: serverTimestamp(),
    });
    for (const sid of booking.slotIds) {
      batch.delete(doc(db, 'slots', sid));
    }
    await batch.commit();
    updateLocalClientBooking(booking.id, { status: 'cancelled' });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rescheduleClientBooking(
  booking: LocalClientBooking,
  nextDateIso: string,
  nextStartTime: string,
  nextRequiredTimes: string[]
): Promise<LocalClientBooking> {
  const path = `bookings/${booking.id}`;
  const nextSlotIds = nextRequiredTimes.map((t) => makeSlotId(nextDateIso, t));
  const nextPrimarySlotId = nextSlotIds[0];

  let nextClientToken = generateClientToken();
  if (nextClientToken === booking.clientToken) {
    nextClientToken = generateClientToken();
  }

  const oldSet = new Set(booking.slotIds);
  const newSet = new Set(nextSlotIds);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'bookings', booking.id), {
      date: nextDateIso,
      startTime: nextStartTime,
      primarySlotId: nextPrimarySlotId,
      slotIds: nextSlotIds,
      clientActionProof: booking.clientToken,
      clientToken: nextClientToken,
      updatedAt: serverTimestamp(),
    });

    for (let i = 0; i < nextRequiredTimes.length; i++) {
      const sid = nextSlotIds[i];
      if (!oldSet.has(sid)) {
        batch.set(doc(db, 'slots', sid), {
          date: nextDateIso,
          time: nextRequiredTimes[i],
          kind: 'booking',
          bookingId: booking.id,
          createdAt: serverTimestamp(),
        });
      }
    }

    for (const oldSid of booking.slotIds) {
      if (!newSet.has(oldSid)) {
        batch.delete(doc(db, 'slots', oldSid));
      }
    }

    await batch.commit();

    const updated: LocalClientBooking = {
      ...booking,
      date: nextDateIso,
      startTime: nextStartTime,
      primarySlotId: nextPrimarySlotId,
      slotIds: nextSlotIds,
      clientToken: nextClientToken,
      status: 'confirmed',
    };
    saveLocalClientBooking(updated);
    return updated;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function parseBookingDoc(id: string, data: Record<string, unknown>): BookingRecord {
  return {
    id,
    customerName: String(data.customerName ?? ''),
    customerPhone: String(data.customerPhone ?? ''),
    customerBirthDate:
      typeof data.customerBirthDate === 'string' ? data.customerBirthDate : undefined,
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    serviceIds: Array.isArray(data.serviceIds) ? data.serviceIds.map(String) : [],
    serviceNames: Array.isArray(data.serviceNames) ? data.serviceNames.map(String) : [],
    totalPriceReais: Number(data.totalPriceReais ?? 0),
    totalDurationMin: Number(data.totalDurationMin ?? 30),
    date: String(data.date ?? ''),
    startTime: String(data.startTime ?? ''),
    primarySlotId: String(data.primarySlotId ?? ''),
    slotIds: Array.isArray(data.slotIds) ? data.slotIds.map(String) : [],
    barberName: String(data.barberName ?? DEFAULT_SHOP_PROFILE.barberName),
    status: (data.status as BookingStatus) || 'confirmed',
    reminderSentAt:
      typeof data.reminderSentAt === 'string' && data.reminderSentAt.trim().length > 0
        ? data.reminderSentAt
        : undefined,
    createdAt: data.createdAt as Timestamp | undefined,
    updatedAt: data.updatedAt as Timestamp | undefined,
  };
}

export function subscribeAllAdminBookings(
  onData: (bookings: BookingRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'bookings';
  const q = query(collection(db, path), orderBy('date', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => parseBookingDoc(d.id, d.data()));
      items.sort((a, b) => {
        const byDate = a.date.localeCompare(b.date);
        return byDate !== 0 ? byDate : a.startTime.localeCompare(b.startTime);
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

export async function markBookingReminderSent(
  bookingId: string,
  sentIso = new Date().toISOString()
): Promise<string> {
  const path = `bookings/${bookingId}`;
  const cleanIso = sentIso.slice(0, 40);
  try {
    await updateDoc(doc(db, 'bookings', bookingId), {
      reminderSentAt: cleanIso,
      updatedAt: serverTimestamp(),
    });
    return cleanIso;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function blockTimeSlot(
  dateIso: string,
  timeHHMM: string,
  reason = 'Bloqueado pelo barbeiro'
): Promise<void> {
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

export async function blockEntireDay(
  dateIso: string,
  times: string[],
  existingSlotIds: Set<string>
): Promise<void> {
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
    if (count > 0) await batch.commit();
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
    if (count > 0) await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Cloud Gallery Photos (Stored directly in Firestore — works on Cloudflare Workers & everywhere) ---
export interface GalleryPhotoRecord {
  id: string;
  label: string;
  imageUrl: string;
}

export async function fetchGalleryPhotos(): Promise<GalleryPhotoRecord[]> {
  const path = 'galleryPhotos';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const ts =
          data.createdAt && typeof (data.createdAt as Timestamp).toMillis === 'function'
            ? (data.createdAt as Timestamp).toMillis()
            : 0;
        return {
          id: d.id,
          label: String(data.label ?? 'Foto enviada'),
          imageUrl: String(data.imageUrl ?? ''),
          _ts: ts,
        };
      })
      .filter((item) => item.imageUrl.length > 0)
      .sort((a, b) => b._ts - a._ts)
      .map(({ id, label, imageUrl }) => ({ id, label, imageUrl }));
  } catch {
    return [];
  }
}

export async function deleteGalleryPhoto(photoId: string): Promise<void> {
  const path = `galleryPhotos/${photoId}`;
  try {
    await deleteDoc(doc(db, 'galleryPhotos', photoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function compressFileToDataUrl(file: File, targetMaxChars = 150_000): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      const attempts: { maxDim: number; quality: number }[] = [
        { maxDim: 800, quality: 0.78 },
        { maxDim: 640, quality: 0.72 },
        { maxDim: 500, quality: 0.65 },
        { maxDim: 400, quality: 0.58 },
      ];

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Não foi possível processar a imagem neste navegador.'));
        return;
      }

      let best = '';
      for (const { maxDim, quality } of attempts) {
        let width = img.naturalWidth;
        let height = img.naturalHeight;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        canvas.width = width;
        canvas.height = height;
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const webp = canvas.toDataURL('image/webp', quality);
        const candidate = webp.startsWith('data:image/webp;base64,')
          ? webp
          : canvas.toDataURL('image/jpeg', quality);
        best = candidate;
        if (candidate.length <= targetMaxChars) {
          resolve(candidate);
          return;
        }
      }

      if (best.length <= 340_000) {
        resolve(best);
      } else {
        reject(new Error('A imagem ficou muito grande. Tente outra foto ou recorte menor.'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Formato de imagem não suportado. Use JPG, PNG ou WebP.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Saves an already-edited/compressed data URL directly into Firestore `/galleryPhotos`.
 */
export async function uploadAdminPhotoDataUrl(
  dataUrl: string,
  customLabel?: string
): Promise<GalleryPhotoRecord> {
  const { auth } = await import('../firebaseAuth');
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Faça login com sua conta Google autorizada para enviar fotos.');
  }

  const trimmed = dataUrl.trim();
  if (!trimmed.startsWith('data:image/') || trimmed.length > 350_000) {
    throw new Error('A imagem processada excedeu o limite permitido. Tente outra foto.');
  }

  const photoId = `photo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const rawName = (customLabel || 'Foto editada').trim().slice(0, 80);
  const label = rawName || 'Foto editada';

  const path = `galleryPhotos/${photoId}`;
  try {
    await setDoc(doc(db, 'galleryPhotos', photoId), {
      label,
      imageUrl: trimmed,
      createdAt: serverTimestamp(),
    });
    return { id: photoId, label, imageUrl: trimmed };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Best-effort archival of an uploaded photo into `/galleryPhotos` so it never
 * blocks publishing the photo to the main storefront (`shopProfile` / `services`).
 */
export async function trySavePhotoToCloudGallery(
  dataUrl: string,
  customLabel?: string
): Promise<GalleryPhotoRecord | null> {
  if (!dataUrl.startsWith('data:image/')) return null;
  try {
    return await uploadAdminPhotoDataUrl(dataUrl, customLabel);
  } catch {
    return null;
  }
}

/**
 * Compresses a browser File into a crisp lightweight WebP/JPEG and saves it
 * directly into Firestore `/galleryPhotos` so it persists across devices and works
 * on both Cloudflare Workers and AI Studio without requiring a Node server.
 */
export async function uploadAdminPhoto(
  file: File,
  customLabel?: string
): Promise<GalleryPhotoRecord> {
  const { auth } = await import('../firebaseAuth');
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Faça login com sua conta Google autorizada para enviar fotos.');
  }

  const dataUrl = await compressFileToDataUrl(file);
  const rawName = (customLabel || file.name.replace(/\.[^.]+$/, '') || 'Foto enviada')
    .trim()
    .slice(0, 80);
  return uploadAdminPhotoDataUrl(dataUrl, rawName || 'Foto enviada');
}
