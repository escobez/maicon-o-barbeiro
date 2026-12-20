import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  Crop,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Plus,
  RotateCcw,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BUILT_IN_GALLERY_PHOTOS,
  formatCurrencyCompact,
  SERVICE_CATEGORIES,
  type BarbershopService,
  type ServiceCategoryId,
  type ShopProfileData,
} from '../data/catalog';
import {
  compressFileToDataUrl,
  deleteGalleryPhoto,
  fetchGalleryPhotos,
  saveServiceItem,
  saveShopProfile,
  seedDefaultServicesToFirestore,
  trySavePhotoToCloudGallery,
  uploadAdminPhoto,
  type GalleryPhotoRecord,
} from '../services/firestoreService';
import { PhotoEditorModal, type PhotoEditorAspect } from './PhotoEditorModal';
import { ServiceImage } from './ServiceImage';

interface AdminPhotoManagerProps {
  shopProfile: ShopProfileData;
  services: BarbershopService[];
  onProfileChanged: (next: ShopProfileData) => void;
  onServicesChanged: (next: BarbershopService[]) => void;
  onBackToCatalog: () => void;
  onNotify: (message: string) => void;
}

type TargetKey = 'logo' | 'header' | `service:${string}`;

type FilePickerIntent =
  | { kind: 'stage'; key: TargetKey; label: string }
  | { kind: 'service-extra'; serviceId: string; label: string };

interface StagedPhoto {
  url: string;
  label: string;
}

interface CropEditorSession {
  key: TargetKey;
  title: string;
  label: string;
  sourceUrl: string;
  aspect: PhotoEditorAspect;
  circularPreview?: boolean;
}

function formatReadablePublishError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (raw.includes('permission-denied') || raw.includes('PERMISSION_DENIED')) {
    return 'Sem permissão para salvar no Firebase. Saia e entre novamente com sua conta Google autorizada.';
  }
  if (raw.includes('offline') || raw.includes('network')) {
    return 'Sem conexão com a internet. Verifique o sinal e tente novamente.';
  }
  if (raw.includes('exceeds the maximum') || raw.includes('muito grande')) {
    return 'A foto ficou pesada demais. Tente outra imagem ou use "Recortar" para diminuir.';
  }
  if (raw && !raw.startsWith('{')) {
    return raw;
  }
  return 'Não foi possível publicar a foto no site. Verifique sua conexão e tente novamente.';
}

export function AdminPhotoManager({
  shopProfile,
  services,
  onProfileChanged,
  onServicesChanged,
  onBackToCatalog,
  onNotify,
}: AdminPhotoManagerProps) {
  const [catFilter, setCatFilter] = useState<'all' | ServiceCategoryId>('all');
  const [cloudPhotos, setCloudPhotos] = useState<GalleryPhotoRecord[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(true);

  // Staged photos awaiting user confirmation via the black button
  const [stagedByKey, setStagedByKey] = useState<Record<string, StagedPhoto>>({});
  const [justPublishedKeys, setJustPublishedKeys] = useState<Record<string, boolean>>({});
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({});
  const [publishingKey, setPublishingKey] = useState<string | null>(null);
  const [globalError, setGlobalError] = useState('');

  // Hidden file inputs
  const singleFileInputRef = useRef<HTMLInputElement | null>(null);
  const batchUploadRef = useRef<HTMLInputElement | null>(null);
  const pendingIntentRef = useRef<FilePickerIntent | null>(null);
  const publishedTimersRef = useRef<Map<string, number>>(new Map());

  // Optional crop/zoom/rotate editor modal
  const [cropSession, setCropSession] = useState<CropEditorSession | null>(null);

  // Quick gallery picker modal
  const [galleryPickerKey, setGalleryPickerKey] = useState<TargetKey | null>(null);

  useEffect(() => {
    setLoadingCloud(true);
    void fetchGalleryPhotos()
      .then(setCloudPhotos)
      .finally(() => setLoadingCloud(false));

    const timers = publishedTimersRef.current;
    return () => {
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  const ensureServicesSeeded = async () => {
    await seedDefaultServicesToFirestore();
  };

  const markPublishedBriefly = (key: string) => {
    const existingTimer = publishedTimersRef.current.get(key);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
    }
    setJustPublishedKeys((prev) => ({ ...prev, [key]: true }));
    const timerId = window.setTimeout(() => {
      publishedTimersRef.current.delete(key);
      setJustPublishedKeys((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }, 3500);
    publishedTimersRef.current.set(key, timerId);
  };

  const clearCardError = (key: string) => {
    setCardErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const stagePhoto = (key: TargetKey, url: string, label: string) => {
    clearCardError(key);
    setGlobalError('');
    setStagedByKey((prev) => ({ ...prev, [key]: { url, label } }));
  };

  const discardStaged = (key: TargetKey) => {
    clearCardError(key);
    setStagedByKey((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const openDevicePicker = (intent: FilePickerIntent) => {
    setGlobalError('');
    pendingIntentRef.current = intent;
    singleFileInputRef.current?.click();
  };

  const handleSingleFileChosen = async (file: File | undefined) => {
    const intent = pendingIntentRef.current;
    pendingIntentRef.current = null;
    if (singleFileInputRef.current) singleFileInputRef.current.value = '';
    if (!file || !intent) return;

    const targetKey =
      intent.kind === 'stage' ? intent.key : (`service:${intent.serviceId}` as TargetKey);
    const maxBytes = intent.kind === 'stage' && intent.key === 'header' ? 180_000 : 145_000;

    clearCardError(targetKey);
    setGlobalError('');
    setPublishingKey(`compress:${targetKey}`);

    try {
      const compressed = await compressFileToDataUrl(file, maxBytes);

      if (intent.kind === 'stage') {
        stagePhoto(intent.key, compressed, intent.label);
      } else {
        // Extra gallery photo for a service -> save directly to service
        const svc = services.find((s) => s.id === intent.serviceId);
        if (!svc) return;
        await ensureServicesSeeded();
        const baseGallery = svc.galleryImages.length > 0 ? svc.galleryImages : [svc.imageUrl];
        const updated: BarbershopService = {
          ...svc,
          galleryImages: [...baseGallery, compressed].slice(0, 4),
        };
        await saveServiceItem(updated);
        onServicesChanged(
          services.map((s) => (s.id === updated.id ? updated : s))
        );
        void trySavePhotoToCloudGallery(compressed, svc.name).then((saved) => {
          if (saved) setCloudPhotos((prev) => [saved, ...prev]);
        });
        onNotify(`Foto extra publicada em "${svc.name}"!`);
      }
    } catch (err) {
      const message = formatReadablePublishError(err);
      setCardErrors((prev) => ({ ...prev, [targetKey]: message }));
    } finally {
      setPublishingKey(null);
    }
  };

  const openOptionalCropper = (
    key: TargetKey,
    currentUrl: string,
    title: string,
    label: string,
    aspect: PhotoEditorAspect,
    circularPreview = false
  ) => {
    clearCardError(key);
    setCropSession({
      key,
      title,
      label,
      sourceUrl: stagedByKey[key]?.url ?? currentUrl,
      aspect,
      circularPreview,
    });
  };

  const publishSingleKey = async (
    key: TargetKey,
    overrideProfile?: ShopProfileData,
    overrideServices?: BarbershopService[]
  ): Promise<{ profile: ShopProfileData; services: BarbershopService[] }> => {
    const staged = stagedByKey[key];
    const activeProfile = overrideProfile ?? shopProfile;
    const activeServices = overrideServices ?? services;

    if (!staged) {
      return { profile: activeProfile, services: activeServices };
    }

    clearCardError(key);

    if (key === 'logo' || key === 'header') {
      const updatedProfile: ShopProfileData =
        key === 'logo'
          ? { ...activeProfile, logoImage: staged.url }
          : { ...activeProfile, headerBgImage: staged.url };

      await saveShopProfile(updatedProfile);
      onProfileChanged(updatedProfile);
      discardStaged(key);
      markPublishedBriefly(key);

      // Non-blocking archival in cloud gallery
      void trySavePhotoToCloudGallery(staged.url, staged.label).then((saved) => {
        if (saved) setCloudPhotos((prev) => [saved, ...prev]);
      });

      return { profile: updatedProfile, services: activeServices };
    }

    const serviceId = key.replace('service:', '');
    const currentSvc = activeServices.find((s) => s.id === serviceId);
    if (!currentSvc) {
      return { profile: activeProfile, services: activeServices };
    }

    await ensureServicesSeeded();
    const rest = currentSvc.galleryImages.filter(
      (u) => u !== currentSvc.imageUrl && u !== staged.url
    );
    const updatedSvc: BarbershopService = {
      ...currentSvc,
      imageUrl: staged.url,
      galleryImages: [staged.url, ...rest].slice(0, 4),
    };

    await saveServiceItem(updatedSvc);
    const nextServices = activeServices.map((s) => (s.id === updatedSvc.id ? updatedSvc : s));
    onServicesChanged(nextServices);
    discardStaged(key);
    markPublishedBriefly(key);

    // Non-blocking archival in cloud gallery
    void trySavePhotoToCloudGallery(staged.url, updatedSvc.name).then((saved) => {
      if (saved) setCloudPhotos((prev) => [saved, ...prev]);
    });

    return { profile: activeProfile, services: nextServices };
  };

  const handleConfirmCard = async (key: TargetKey, successLabel: string) => {
    setPublishingKey(key);
    setGlobalError('');
    try {
      await publishSingleKey(key);
      onNotify(`${successLabel} atualizado no site principal!`);
    } catch (err) {
      const message = formatReadablePublishError(err);
      setCardErrors((prev) => ({ ...prev, [key]: message }));
    } finally {
      setPublishingKey(null);
    }
  };

  const handleConfirmAllStaged = async () => {
    const keys = Object.keys(stagedByKey) as TargetKey[];
    if (keys.length === 0) return;

    setPublishingKey('batch-confirm');
    setGlobalError('');
    let runningProfile = shopProfile;
    let runningServices = services;
    let publishedCount = 0;

    try {
      for (const key of keys) {
        try {
          const result = await publishSingleKey(key, runningProfile, runningServices);
          runningProfile = result.profile;
          runningServices = result.services;
          publishedCount++;
        } catch (err) {
          const message = formatReadablePublishError(err);
          setCardErrors((prev) => ({ ...prev, [key]: message }));
        }
      }

      if (publishedCount > 0) {
        onNotify(
          publishedCount === 1
            ? '1 foto publicada no site principal!'
            : `${publishedCount} fotos publicadas no site principal!`
        );
      }
    } finally {
      setPublishingKey(null);
    }
  };

  const handleRemoveServicePhoto = async (service: BarbershopService, photoUrl: string) => {
    const remaining = service.galleryImages.filter((u) => u !== photoUrl);
    if (remaining.length === 0) return;

    const key = `service:${service.id}` as TargetKey;
    setPublishingKey(key);
    clearCardError(key);
    try {
      await ensureServicesSeeded();
      const updated: BarbershopService = {
        ...service,
        imageUrl: remaining[0],
        galleryImages: remaining,
      };
      await saveServiceItem(updated);
      onServicesChanged(
        services.map((s) => (s.id === updated.id ? updated : s))
      );
      onNotify(`Foto removida de "${service.name}".`);
    } catch (err) {
      setCardErrors((prev) => ({ ...prev, [key]: formatReadablePublishError(err) }));
    } finally {
      setPublishingKey(null);
    }
  };

  const handleSetPrimaryServicePhoto = async (service: BarbershopService, photoUrl: string) => {
    if (service.imageUrl === photoUrl) return;
    const key = `service:${service.id}` as TargetKey;
    setPublishingKey(key);
    clearCardError(key);
    try {
      await ensureServicesSeeded();
      const reordered = [photoUrl, ...service.galleryImages.filter((u) => u !== photoUrl)];
      const updated: BarbershopService = {
        ...service,
        imageUrl: photoUrl,
        galleryImages: reordered,
      };
      await saveServiceItem(updated);
      onServicesChanged(
        services.map((s) => (s.id === updated.id ? updated : s))
      );
      onNotify(`Foto principal de "${service.name}" atualizada no site!`);
    } catch (err) {
      setCardErrors((prev) => ({ ...prev, [key]: formatReadablePublishError(err) }));
    } finally {
      setPublishingKey(null);
    }
  };

  const handleBatchCloudUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setPublishingKey('batch-upload');
    setGlobalError('');
    let uploadedCount = 0;
    try {
      const list = Array.from(files).slice(0, 6);
      for (const file of list) {
        const saved = await uploadAdminPhoto(file);
        setCloudPhotos((prev) => [saved, ...prev]);
        uploadedCount++;
      }
      if (uploadedCount > 0) {
        onNotify(
          uploadedCount === 1
            ? '1 foto adicionada à sua galeria!'
            : `${uploadedCount} fotos adicionadas à sua galeria!`
        );
      }
    } catch (err) {
      setGlobalError(formatReadablePublishError(err));
    } finally {
      setPublishingKey(null);
      if (batchUploadRef.current) batchUploadRef.current.value = '';
    }
  };

  const handleDeleteCloudPhoto = async (photoId: string) => {
    setPublishingKey(photoId);
    setGlobalError('');
    try {
      await deleteGalleryPhoto(photoId);
      setCloudPhotos((prev) => prev.filter((p) => p.id !== photoId));
      onNotify('Foto removida da sua galeria.');
    } catch (err) {
      setGlobalError(formatReadablePublishError(err));
    } finally {
      setPublishingKey(null);
    }
  };

  const filteredServices =
    catFilter === 'all'
      ? services
      : services.filter((s) => s.categoryId === catFilter);

  const stagedCount = Object.keys(stagedByKey).length;

  const getLabelForKey = (key: TargetKey): string => {
    if (key === 'logo') return 'Logo da Barbearia';
    if (key === 'header') return 'Foto de Capa';
    const svc = services.find((s) => `service:${s.id}` === key);
    return svc?.name ?? 'Foto do Serviço';
  };

  const renderPrimaryConfirmButton = (
    key: TargetKey,
    targetLabel: string,
    defaultSelectLabel: string
  ) => {
    const hasStaged = Boolean(stagedByKey[key]);
    const isBusy =
      publishingKey === key ||
      publishingKey === `compress:${key}` ||
      publishingKey === 'batch-confirm';
    const isPublished = Boolean(justPublishedKeys[key]);

    if (hasStaged) {
      return (
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleConfirmCard(key, targetLabel)}
            className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#111215] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#27272A] active:scale-[0.98] disabled:opacity-60 transition-all whitespace-nowrap cursor-pointer"
          >
            {isBusy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Publicando...
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                Confirmar e publicar
              </>
            )}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => discardStaged(key)}
            aria-label="Cancelar nova foto"
            title="Cancelar alteração"
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[#D4D4D8] bg-white text-[#52525B] hover:text-[#111215] hover:bg-[#F4F5F7] flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      );
    }

    return (
      <button
        type="button"
        disabled={isBusy}
        onClick={() => openDevicePicker({ kind: 'stage', key, label: targetLabel })}
        className={`flex-1 min-w-[160px] min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
          isPublished
            ? 'bg-[#16A34A] text-white hover:bg-[#15803D]'
            : 'bg-[#111215] text-white hover:bg-[#27272A]'
        }`}
      >
        {isBusy ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Carregando...
          </>
        ) : isPublished ? (
          <>
            <CheckCircle2 className="w-4 h-4" />
            Publicado no site
          </>
        ) : (
          <>
            <Camera className="w-4 h-4" />
            {defaultSelectLabel}
          </>
        )}
      </button>
    );
  };

  return (
    <div className={`space-y-6 ${stagedCount > 1 ? 'pb-24' : ''}`}>
      {/* Hidden single file input (stages photo immediately without forced cropper) */}
      <input
        ref={singleFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleSingleFileChosen(e.target.files?.[0])}
      />

      {/* Hidden multi-file input for quick cloud gallery uploads */}
      <input
        ref={batchUploadRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => void handleBatchCloudUpload(e.target.files)}
      />

      {/* Concise Top Guide + Live Storefront Shortcut */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#111215]">
            Gerenciador de Fotos do Site
          </h2>
          <p className="text-xs text-[#52525B] mt-0.5">
            1. Toque na foto para escolher uma nova imagem · 2. Clique no botão preto para confirmar e publicar no site principal.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToCatalog}
          className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4D4D8] bg-white hover:bg-[#F4F5F7] text-xs font-semibold text-[#111215] inline-flex items-center justify-center gap-1.5 whitespace-nowrap self-start sm:self-auto cursor-pointer"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Ver na vitrine
        </button>
      </div>

      {globalError && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm font-medium text-red-700 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {globalError}
          </span>
          <button
            type="button"
            onClick={() => setGlobalError('')}
            aria-label="Fechar aviso"
            className="text-red-700 hover:text-red-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ==================== SECTION 1: BARBERSHOP BRAND PHOTOS ==================== */}
      <section className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#F0F1F3]">
          <h3 className="font-display text-sm sm:text-base font-bold text-[#111215]">
            Logo e Capa da Barbearia
          </h3>
          <p className="text-xs text-[#71717A] mt-0.5">
            Toque diretamente na foto para selecionar do celular e confirme no botão preto.
          </p>
        </div>

        <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Logo Card */}
          {(() => {
            const key: TargetKey = 'logo';
            const staged = stagedByKey[key];
            const previewUrl = staged?.url ?? shopProfile.logoImage;
            const err = cardErrors[key];

            return (
              <div
                className={`rounded-xl border p-4 flex flex-col justify-between gap-4 transition-colors ${
                  staged
                    ? 'border-[#111215] bg-white'
                    : 'border-[#E5E7EB] bg-[#FAFAFB]'
                }`}
              >
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() =>
                      openDevicePicker({ kind: 'stage', key, label: 'Logo da Barbearia' })
                    }
                    aria-label="Escolher novo logo da barbearia"
                    className="relative w-20 h-20 rounded-full bg-white border border-[#D4D4D8] p-1 overflow-hidden shrink-0 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111215]"
                  >
                    <img
                      src={previewUrl}
                      alt="Logo da barbearia"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover rounded-full group-hover:opacity-85 transition-opacity"
                    />
                    <span className="absolute bottom-1 right-1 w-6 h-6 rounded-full bg-[#111215] text-white flex items-center justify-center shadow-sm">
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </button>

                  <div className="min-w-0">
                    <h4 className="font-display text-sm font-bold text-[#111215]">
                      Logo Circular
                    </h4>
                    <p className="text-xs text-[#52525B] mt-0.5">
                      {staged
                        ? 'Nova foto selecionada · Clique abaixo para publicar'
                        : 'Toque no logo ao lado para escolher uma foto nova'}
                    </p>
                  </div>
                </div>

                {err && (
                  <p className="text-xs font-medium text-red-600 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{err}</span>
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {renderPrimaryConfirmButton(key, 'Logo', 'Escolher logo')}

                  <button
                    type="button"
                    onClick={() =>
                      openOptionalCropper(
                        key,
                        shopProfile.logoImage,
                        'Recortar Logo da Barbearia',
                        'Logo da Barbearia',
                        'square',
                        true
                      )
                    }
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] whitespace-nowrap cursor-pointer"
                  >
                    <Crop className="w-3.5 h-3.5" />
                    Recortar
                  </button>

                  <button
                    type="button"
                    onClick={() => setGalleryPickerKey(key)}
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] whitespace-nowrap cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    Galeria
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Header Cover Card */}
          {(() => {
            const key: TargetKey = 'header';
            const staged = stagedByKey[key];
            const previewUrl = staged?.url ?? shopProfile.headerBgImage;
            const err = cardErrors[key];

            return (
              <div
                className={`rounded-xl border p-4 flex flex-col justify-between gap-4 transition-colors ${
                  staged
                    ? 'border-[#111215] bg-white'
                    : 'border-[#E5E7EB] bg-[#FAFAFB]'
                }`}
              >
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() =>
                      openDevicePicker({ kind: 'stage', key, label: 'Capa do Cabeçalho' })
                    }
                    aria-label="Escolher nova foto de capa"
                    className="relative w-28 h-20 rounded-xl bg-[#111215] border border-[#D4D4D8] overflow-hidden shrink-0 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111215]"
                  >
                    <ServiceImage
                      src={previewUrl}
                      alt="Capa do cabeçalho"
                      className="w-full h-full"
                      imgClassName="w-full h-full object-cover object-center group-hover:opacity-85 transition-opacity"
                    />
                    <span className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-full bg-[#111215]/90 text-white flex items-center justify-center shadow-sm">
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </button>

                  <div className="min-w-0">
                    <h4 className="font-display text-sm font-bold text-[#111215]">
                      Foto de Capa (Topo)
                    </h4>
                    <p className="text-xs text-[#52525B] mt-0.5">
                      {staged
                        ? 'Nova capa selecionada · Clique abaixo para publicar'
                        : 'Toque na capa ao lado para escolher uma foto nova'}
                    </p>
                  </div>
                </div>

                {err && (
                  <p className="text-xs font-medium text-red-600 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{err}</span>
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {renderPrimaryConfirmButton(key, 'Foto de capa', 'Escolher capa')}

                  <button
                    type="button"
                    onClick={() =>
                      openOptionalCropper(
                        key,
                        shopProfile.headerBgImage,
                        'Recortar Foto de Capa',
                        'Capa do Cabeçalho',
                        'landscape'
                      )
                    }
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] whitespace-nowrap cursor-pointer"
                  >
                    <Crop className="w-3.5 h-3.5" />
                    Recortar
                  </button>

                  <button
                    type="button"
                    onClick={() => setGalleryPickerKey(key)}
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] whitespace-nowrap cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    Galeria
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      </section>

      {/* ==================== SECTION 2: SERVICE / CUT PHOTOS ==================== */}
      <section className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#F0F1F3]">
          <h3 className="font-display text-sm sm:text-base font-bold text-[#111215]">
            Fotos dos Cortes e Serviços
          </h3>
          <p className="text-xs text-[#71717A] mt-0.5">
            Toque na foto de qualquer corte para escolher do celular e confirme no botão preto para atualizar o site.
          </p>
        </div>

        {/* Category Filter */}
        <div className="px-4 sm:px-5 py-3 border-b border-[#F0F1F3] flex flex-wrap gap-1.5 bg-[#FAFAFB]">
          {(
            [
              { id: 'all', label: `Todos (${services.length})` },
              ...SERVICE_CATEGORIES.map((c) => ({ id: c.id, label: c.title })),
            ] as { id: 'all' | ServiceCategoryId; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCatFilter(tab.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                catFilter === tab.id
                  ? 'bg-[#111215] text-white'
                  : 'bg-white border border-[#E5E7EB] text-[#52525B] hover:text-[#111215]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Visual Grid of Services */}
        <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredServices.map((service) => {
            const key: TargetKey = `service:${service.id}`;
            const staged = stagedByKey[key];
            const previewUrl = staged?.url ?? service.imageUrl;
            const err = cardErrors[key];
            const isBusy =
              publishingKey === key ||
              publishingKey === `compress:${key}` ||
              publishingKey === 'batch-confirm';
            const photos =
              service.galleryImages.length > 0 ? service.galleryImages : [service.imageUrl];

            return (
              <div
                key={service.id}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-3.5 transition-colors ${
                  staged
                    ? 'border-[#111215] bg-white'
                    : 'border-[#E5E7EB] bg-[#FAFAFB]'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      openDevicePicker({ kind: 'stage', key, label: service.name })
                    }
                    aria-label={`Escolher nova foto para ${service.name}`}
                    className="relative w-20 h-20 rounded-xl overflow-hidden shrink-0 border border-[#D4D4D8] group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111215]"
                  >
                    <ServiceImage
                      src={previewUrl}
                      alt={service.name}
                      className="w-full h-full"
                      imgClassName="w-full h-full object-cover object-top group-hover:opacity-85 transition-opacity"
                    />
                    <span className="absolute bottom-1 right-1 w-6 h-6 rounded-full bg-[#111215]/90 text-white flex items-center justify-center shadow-sm">
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-display text-sm font-bold text-[#111215] truncate">
                        {service.name}
                      </h4>
                      <span className="font-mono tabular-nums text-xs font-semibold text-[#52525B] shrink-0">
                        {formatCurrencyCompact(service.priceReais)}
                      </span>
                    </div>

                    <p className="text-xs text-[#52525B] mt-0.5">
                      {staged
                        ? 'Nova foto selecionada · Confirme abaixo para publicar'
                        : 'Toque na foto ao lado para trocar'}
                    </p>

                    {/* Multi-photo strip for this service */}
                    <div className="mt-2.5 flex items-center flex-wrap gap-2">
                      {photos.map((photoUrl, idx) => {
                        const isMain = idx === 0 && photoUrl === service.imageUrl;
                        return (
                          <div key={`${service.id}-${idx}`} className="relative">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSetPrimaryServicePhoto(service, photoUrl)}
                              title={isMain ? 'Foto principal' : 'Definir como foto principal'}
                              className={`w-10 h-10 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                                isMain
                                  ? 'border-[#111215]'
                                  : 'border-[#D4D4D8] opacity-80 hover:opacity-100'
                              }`}
                            >
                              <img
                                src={photoUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover object-top"
                              />
                            </button>
                            {isMain && (
                              <span
                                title="Foto principal"
                                className="absolute -bottom-1 -left-1 w-4 h-4 rounded-full bg-[#111215] text-white flex items-center justify-center"
                              >
                                <Star className="w-2.5 h-2.5 fill-current" />
                              </span>
                            )}
                            {photos.length > 1 && (
                              <button
                                type="button"
                                disabled={isBusy}
                                aria-label="Remover foto deste corte"
                                onClick={() => void handleRemoveServicePhoto(service, photoUrl)}
                                className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-red-600 text-white flex items-center justify-center hover:bg-red-700 cursor-pointer"
                              >
                                <X className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}

                      {photos.length < 3 && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            openDevicePicker({
                              kind: 'service-extra',
                              serviceId: service.id,
                              label: service.name,
                            })
                          }
                          title="Adicionar foto extra neste serviço"
                          className="w-10 h-10 rounded-lg border border-dashed border-[#A1A1AA] bg-white hover:border-[#111215] hover:text-[#111215] text-[#71717A] flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {err && (
                  <p className="text-xs font-medium text-red-600 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{err}</span>
                  </p>
                )}

                {/* Card Action Bar */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E5E7EB]">
                  {renderPrimaryConfirmButton(key, service.name, 'Escolher foto')}

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      openOptionalCropper(
                        key,
                        service.imageUrl,
                        `Recortar · ${service.name}`,
                        service.name,
                        'square'
                      )
                    }
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] whitespace-nowrap cursor-pointer"
                  >
                    <Crop className="w-3.5 h-3.5" />
                    Recortar
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setGalleryPickerKey(key)}
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] whitespace-nowrap cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    Galeria
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ==================== SECTION 3: CLOUD PHOTO GALLERY ==================== */}
      <section className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#F0F1F3] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-[#111215]">
              Sua Galeria na Nuvem
            </h3>
            <p className="text-xs text-[#71717A] mt-0.5">
              Todas as fotos publicadas ficam guardadas aqui para reutilizar quando quiser.
            </p>
          </div>

          <button
            type="button"
            disabled={publishingKey === 'batch-upload'}
            onClick={() => batchUploadRef.current?.click()}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#111215] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#27272A] disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {publishingKey === 'batch-upload' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Enviando fotos...
              </>
            ) : (
              <>
                <Upload className="w-4 h-4" />
                Enviar fotos do celular
              </>
            )}
          </button>
        </div>

        <div className="p-4 sm:p-5">
          {loadingCloud ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#71717A]">
              <Loader2 className="w-4 h-4 animate-spin" />
              Carregando sua galeria...
            </div>
          ) : cloudPhotos.length === 0 ? (
            <div className="py-8 text-center space-y-2 rounded-xl bg-[#FAFAFB] border border-dashed border-[#D4D4D8] px-4">
              <ImageIcon className="w-7 h-7 text-[#A1A1AA] mx-auto" />
              <p className="text-sm font-semibold text-[#111215]">
                Nenhuma foto salva na galeria ainda
              </p>
              <p className="text-xs text-[#71717A] max-w-sm mx-auto">
                Envie fotos pelo botão acima ou confirme a troca de foto em qualquer serviço.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-3">
              {cloudPhotos.map((photo) => (
                <div
                  key={photo.id}
                  className="relative group rounded-xl overflow-hidden border border-[#E5E7EB] bg-[#F4F5F7] aspect-square"
                >
                  <img
                    src={photo.imageUrl}
                    alt={photo.label}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/40 to-transparent p-1.5">
                    <p className="text-[10px] text-white truncate font-medium">
                      {photo.label}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={publishingKey === photo.id}
                    aria-label={`Excluir ${photo.label}`}
                    onClick={() => void handleDeleteCloudPhoto(photo.id)}
                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-red-600/90 hover:bg-red-700 text-white flex items-center justify-center shadow-sm cursor-pointer"
                  >
                    {publishingKey === photo.id ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Trash2 className="w-3 h-3" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ==================== STICKY BATCH CONFIRM BAR (2+ STAGED PHOTOS) ==================== */}
      {stagedCount > 1 && (
        <div className="fixed bottom-0 inset-x-0 z-40 p-3.5 bg-gradient-to-t from-[#F4F5F7] via-[#F4F5F7]/95 to-transparent pointer-events-none">
          <div className="max-w-xl mx-auto pointer-events-auto">
            <button
              type="button"
              disabled={publishingKey !== null}
              onClick={() => void handleConfirmAllStaged()}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#111215] text-white text-sm font-bold shadow-xl shadow-black/25 flex items-center justify-center gap-2 hover:bg-[#27272A] active:scale-[0.98] disabled:opacity-60 transition-all cursor-pointer"
            >
              {publishingKey === 'batch-confirm' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Publicando fotos no site...
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  Confirmar e publicar {stagedCount} fotos no site
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ==================== MODAL: PICK FROM GALLERY (STAGES FOR CONFIRMATION) ==================== */}
      {galleryPickerKey && (
        <div
          className="fixed inset-0 z-[60] bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setGalleryPickerKey(null)}
        >
          <div
            className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-[#E5E7EB] max-h-[88vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-[#111215]">
                  Escolher da galeria · {getLabelForKey(galleryPickerKey)}
                </h3>
                <p className="text-xs text-[#71717A]">
                  Toque em uma foto para pré-visualizar e depois confirme no botão preto
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGalleryPickerKey(null)}
                aria-label="Fechar galeria"
                className="w-10 h-10 rounded-full hover:bg-[#F4F5F7] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Uploaded Photos */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#111215]">
                  Suas fotos enviadas ({cloudPhotos.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const key = galleryPickerKey;
                    setGalleryPickerKey(null);
                    openDevicePicker({ kind: 'stage', key, label: getLabelForKey(key) });
                  }}
                  className="text-xs font-semibold text-[#111215] underline cursor-pointer"
                >
                  + Enviar do celular
                </button>
              </div>

              {cloudPhotos.length === 0 ? (
                <p className="text-xs text-[#71717A] py-2">
                  Você ainda não enviou fotos do celular.
                </p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                  {cloudPhotos.map((photo) => (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => {
                        stagePhoto(galleryPickerKey, photo.imageUrl, photo.label);
                        setGalleryPickerKey(null);
                      }}
                      className="relative aspect-square rounded-xl overflow-hidden border-2 border-transparent hover:border-[#111215] transition-all cursor-pointer"
                    >
                      <img
                        src={photo.imageUrl}
                        alt={photo.label}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-top"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Built-in Photos */}
            <div className="space-y-2 pt-3 border-t border-[#F0F1F3]">
              <span className="text-xs font-semibold text-[#52525B]">
                Fotos padrão da barbearia
              </span>
              <div className="grid grid-cols-4 gap-2.5">
                {BUILT_IN_GALLERY_PHOTOS.map((photo) => (
                  <button
                    key={photo.url}
                    type="button"
                    onClick={() => {
                      stagePhoto(galleryPickerKey, photo.url, photo.label);
                      setGalleryPickerKey(null);
                    }}
                    title={photo.label}
                    className="relative aspect-square rounded-xl overflow-hidden border-2 border-transparent hover:border-[#111215] transition-all cursor-pointer"
                  >
                    <img
                      src={photo.url}
                      alt={photo.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top"
                    />
                    <span className="sr-only">{photo.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== OPTIONAL MODAL: CROP / ZOOM / ROTATE EDITOR ==================== */}
      {cropSession && (
        <PhotoEditorModal
          sourceUrl={cropSession.sourceUrl}
          title={cropSession.title}
          aspect={cropSession.aspect}
          circularPreview={cropSession.circularPreview}
          onCancel={() => setCropSession(null)}
          onConfirm={(compressedDataUrl) => {
            stagePhoto(cropSession.key, compressedDataUrl, cropSession.label);
            setCropSession(null);
          }}
        />
      )}
    </div>
  );
}
