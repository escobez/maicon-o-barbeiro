import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Crop,
  Image as ImageIcon,
  Loader2,
  Plus,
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
  deleteGalleryPhoto,
  fetchGalleryPhotos,
  saveServiceItem,
  saveShopProfile,
  seedDefaultServicesToFirestore,
  uploadAdminPhoto,
  uploadAdminPhotoDataUrl,
  type GalleryPhotoRecord,
} from '../services/firestoreService';
import {
  PhotoEditorModal,
  readFileAsDataUrl,
  type PhotoEditorAspect,
} from './PhotoEditorModal';
import { ServiceImage } from './ServiceImage';

interface AdminPhotoManagerProps {
  shopProfile: ShopProfileData;
  services: BarbershopService[];
  servicesIsCustom: boolean;
  onProfileChanged: (next: ShopProfileData) => void;
  onServicesChanged: (next: BarbershopService[], isCustom: boolean) => void;
  onNotify: (message: string) => void;
}

type PhotoTarget =
  | { kind: 'logo' }
  | { kind: 'header' }
  | { kind: 'service-main'; serviceId: string }
  | { kind: 'service-extra'; serviceId: string }
  | { kind: 'cloud-only' };

interface PendingEditorState {
  target: PhotoTarget;
  sourceUrl: string;
  label: string;
  aspect: PhotoEditorAspect;
  circularPreview?: boolean;
}

export function AdminPhotoManager({
  shopProfile,
  services,
  servicesIsCustom,
  onProfileChanged,
  onServicesChanged,
  onNotify,
}: AdminPhotoManagerProps) {
  const [catFilter, setCatFilter] = useState<'all' | ServiceCategoryId>('all');
  const [cloudPhotos, setCloudPhotos] = useState<GalleryPhotoRecord[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Pending file selection -> target
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const batchUploadRef = useRef<HTMLInputElement | null>(null);
  const pendingFileTargetRef = useRef<PhotoTarget | null>(null);

  // Interactive crop/zoom/rotate editor modal
  const [editorState, setEditorState] = useState<PendingEditorState | null>(null);
  const [savingEditor, setSavingEditor] = useState(false);

  // Quick gallery picker modal for any target
  const [galleryTarget, setGalleryTarget] = useState<PhotoTarget | null>(null);

  useEffect(() => {
    setLoadingCloud(true);
    void fetchGalleryPhotos()
      .then(setCloudPhotos)
      .finally(() => setLoadingCloud(false));
  }, []);

  const ensureServicesSeeded = async () => {
    if (!servicesIsCustom) {
      await seedDefaultServicesToFirestore();
    }
  };

  const getTargetMeta = (
    target: PhotoTarget
  ): { title: string; label: string; aspect: PhotoEditorAspect; circularPreview?: boolean } => {
    if (target.kind === 'logo') {
      return {
        title: 'Editar Logo da Barbearia',
        label: 'Logo da Barbearia',
        aspect: 'square',
        circularPreview: true,
      };
    }
    if (target.kind === 'header') {
      return {
        title: 'Editar Foto de Capa',
        label: 'Capa do Cabeçalho',
        aspect: 'landscape',
      };
    }
    if (target.kind === 'service-main' || target.kind === 'service-extra') {
      const svc = services.find((s) => s.id === target.serviceId);
      return {
        title:
          target.kind === 'service-extra'
            ? `Foto Extra · ${svc?.name ?? 'Serviço'}`
            : `Foto · ${svc?.name ?? 'Serviço'}`,
        label: svc?.name ?? 'Foto de corte',
        aspect: 'square',
      };
    }
    return {
      title: 'Ajustar Foto da Galeria',
      label: 'Foto da Galeria',
      aspect: 'square',
    };
  };

  const applyPhotoToTarget = async (target: PhotoTarget, photoUrl: string) => {
    setErrorMsg('');
    if (target.kind === 'logo') {
      const updated: ShopProfileData = { ...shopProfile, logoImage: photoUrl };
      await saveShopProfile(updated);
      onProfileChanged(updated);
      onNotify('Logo da barbearia atualizado no site principal!');
      return;
    }

    if (target.kind === 'header') {
      const updated: ShopProfileData = { ...shopProfile, headerBgImage: photoUrl };
      await saveShopProfile(updated);
      onProfileChanged(updated);
      onNotify('Foto de capa atualizada no site principal!');
      return;
    }

    if (target.kind === 'service-main' || target.kind === 'service-extra') {
      const current = services.find((s) => s.id === target.serviceId);
      if (!current) return;

      await ensureServicesSeeded();

      let updated: BarbershopService;
      if (target.kind === 'service-main') {
        const rest = current.galleryImages.filter((u) => u !== current.imageUrl && u !== photoUrl);
        updated = {
          ...current,
          imageUrl: photoUrl,
          galleryImages: [photoUrl, ...rest].slice(0, 4),
        };
      } else {
        const existing = current.galleryImages.length > 0 ? current.galleryImages : [current.imageUrl];
        const nextGallery = existing.includes(photoUrl)
          ? existing
          : [...existing, photoUrl].slice(0, 4);
        updated = {
          ...current,
          galleryImages: nextGallery,
        };
      }

      await saveServiceItem(updated);
      const nextList = services.map((s) => (s.id === updated.id ? updated : s));
      onServicesChanged(nextList, true);
      onNotify(
        target.kind === 'service-extra'
          ? `Foto extra adicionada em "${updated.name}"!`
          : `Foto de "${updated.name}" atualizada no site principal!`
      );
    }
  };

  const triggerUploadForTarget = (target: PhotoTarget) => {
    setErrorMsg('');
    pendingFileTargetRef.current = target;
    fileInputRef.current?.click();
  };

  const handleFileChosen = async (file: File | undefined) => {
    const target = pendingFileTargetRef.current;
    pendingFileTargetRef.current = null;
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file || !target) return;

    setErrorMsg('');
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const meta = getTargetMeta(target);
      setEditorState({
        target,
        sourceUrl: dataUrl,
        label: meta.label,
        aspect: meta.aspect,
        circularPreview: meta.circularPreview,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível abrir a foto escolhida.'
      );
    }
  };

  const openCropForCurrentPhoto = (target: PhotoTarget, currentUrl: string) => {
    setErrorMsg('');
    const meta = getTargetMeta(target);
    setEditorState({
      target,
      sourceUrl: currentUrl,
      label: meta.label,
      aspect: meta.aspect,
      circularPreview: meta.circularPreview,
    });
  };

  const handleConfirmEditedPhoto = async (compressedDataUrl: string) => {
    if (!editorState) return;
    setSavingEditor(true);
    setErrorMsg('');
    try {
      const savedRecord = await uploadAdminPhotoDataUrl(compressedDataUrl, editorState.label);
      setCloudPhotos((prev) => [savedRecord, ...prev]);

      if (editorState.target.kind !== 'cloud-only') {
        await applyPhotoToTarget(editorState.target, savedRecord.imageUrl);
      } else {
        onNotify('Foto adicionada à sua galeria na nuvem!');
      }

      setEditorState(null);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Erro ao salvar foto. Verifique sua conexão e tente novamente.';
      setErrorMsg(message);
      throw new Error(message);
    } finally {
      setSavingEditor(false);
    }
  };

  const handlePickFromGallery = async (photoUrl: string) => {
    if (!galleryTarget) return;
    const key =
      galleryTarget.kind === 'service-main' || galleryTarget.kind === 'service-extra'
        ? galleryTarget.serviceId
        : galleryTarget.kind;
    setBusyKey(key);
    setErrorMsg('');
    try {
      await applyPhotoToTarget(galleryTarget, photoUrl);
      setGalleryTarget(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível aplicar esta foto. Tente novamente.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveServiceExtraPhoto = async (service: BarbershopService, photoUrl: string) => {
    const remaining = service.galleryImages.filter((u) => u !== photoUrl);
    if (remaining.length === 0) return;

    setBusyKey(service.id);
    setErrorMsg('');
    try {
      await ensureServicesSeeded();
      const updated: BarbershopService = {
        ...service,
        imageUrl: remaining[0],
        galleryImages: remaining,
      };
      await saveServiceItem(updated);
      onServicesChanged(
        services.map((s) => (s.id === updated.id ? updated : s)),
        true
      );
      onNotify(`Foto removida de "${service.name}".`);
    } catch {
      setErrorMsg('Não foi possível remover a foto deste serviço.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSetPrimaryServicePhoto = async (service: BarbershopService, photoUrl: string) => {
    if (service.imageUrl === photoUrl) return;
    setBusyKey(service.id);
    setErrorMsg('');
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
        services.map((s) => (s.id === updated.id ? updated : s)),
        true
      );
      onNotify(`Foto principal de "${service.name}" atualizada!`);
    } catch {
      setErrorMsg('Não foi possível alterar a foto principal.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleBatchCloudUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusyKey('batch-upload');
    setErrorMsg('');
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
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Erro ao enviar uma ou mais fotos para a galeria.'
      );
    } finally {
      setBusyKey(null);
      if (batchUploadRef.current) batchUploadRef.current.value = '';
    }
  };

  const handleDeleteCloudPhoto = async (photoId: string) => {
    setBusyKey(photoId);
    setErrorMsg('');
    try {
      await deleteGalleryPhoto(photoId);
      setCloudPhotos((prev) => prev.filter((p) => p.id !== photoId));
      onNotify('Foto removida da sua galeria.');
    } catch {
      setErrorMsg('Não foi possível excluir esta foto da galeria.');
    } finally {
      setBusyKey(null);
    }
  };

  const filteredServices =
    catFilter === 'all'
      ? services
      : services.filter((s) => s.categoryId === catFilter);

  return (
    <div className="space-y-6">
      {/* Hidden single file input (opens crop/zoom/rotate editor) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleFileChosen(e.target.files?.[0])}
      />

      {/* Hidden multi-file input for quick gallery uploads */}
      <input
        ref={batchUploadRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => void handleBatchCloudUpload(e.target.files)}
      />

      {errorMsg && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm font-medium text-red-700 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {errorMsg}
          </span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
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
          <h2 className="font-display text-base font-bold text-[#111215]">
            Fotos Principais da Barbearia
          </h2>
          <p className="text-xs text-[#71717A] mt-0.5">
            Troque, recorte ou gire o logo e a capa do site — tudo salva automaticamente na hora.
          </p>
        </div>

        <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Logo Card */}
          <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFB] p-4 flex flex-col justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-full bg-white border border-[#E5E7EB] p-1 overflow-hidden shrink-0">
                <img
                  src={shopProfile.logoImage}
                  alt="Logo da barbearia"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover rounded-full"
                />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-[#111215]">
                  Logo Circular
                </h3>
                <p className="text-xs text-[#71717A] mt-0.5">
                  Aparece no topo do site e na tela de acesso.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busyKey === 'logo'}
                onClick={() => triggerUploadForTarget({ kind: 'logo' })}
                className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[#111215] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#27272A] disabled:opacity-60 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                Trocar logo
              </button>
              <button
                type="button"
                disabled={busyKey === 'logo'}
                onClick={() => openCropForCurrentPhoto({ kind: 'logo' }, shopProfile.logoImage)}
                className="min-h-[40px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] cursor-pointer"
              >
                <Crop className="w-3.5 h-3.5" />
                Recortar
              </button>
              <button
                type="button"
                disabled={busyKey === 'logo'}
                onClick={() => setGalleryTarget({ kind: 'logo' })}
                className="min-h-[40px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                Galeria
              </button>
            </div>
          </div>

          {/* Header Cover Card */}
          <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFB] p-4 flex flex-col justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-28 h-20 rounded-xl bg-[#111215] border border-[#E5E7EB] overflow-hidden shrink-0">
                <ServiceImage
                  src={shopProfile.headerBgImage}
                  alt="Capa do cabeçalho"
                  className="w-full h-full"
                  imgClassName="w-full h-full object-cover object-center"
                />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-[#111215]">
                  Foto de Capa (Banner)
                </h3>
                <p className="text-xs text-[#71717A] mt-0.5">
                  Imagem de fundo exibida atrás do logo no topo do site.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busyKey === 'header'}
                onClick={() => triggerUploadForTarget({ kind: 'header' })}
                className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[#111215] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#27272A] disabled:opacity-60 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                Trocar capa
              </button>
              <button
                type="button"
                disabled={busyKey === 'header'}
                onClick={() =>
                  openCropForCurrentPhoto({ kind: 'header' }, shopProfile.headerBgImage)
                }
                className="min-h-[40px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] cursor-pointer"
              >
                <Crop className="w-3.5 h-3.5" />
                Recortar
              </button>
              <button
                type="button"
                disabled={busyKey === 'header'}
                onClick={() => setGalleryTarget({ kind: 'header' })}
                className="min-h-[40px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                Galeria
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== SECTION 2: SERVICE / CUT PHOTOS ==================== */}
      <section className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#F0F1F3]">
          <h2 className="font-display text-base font-bold text-[#111215]">
            Fotos dos Cortes e Serviços
          </h2>
          <p className="text-xs text-[#71717A] mt-0.5">
            Toque em &ldquo;Trocar foto&rdquo; para escolher do celular, ajustar o enquadramento e publicar direto na vitrine.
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
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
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
            const isBusy = busyKey === service.id;
            const photos =
              service.galleryImages.length > 0 ? service.galleryImages : [service.imageUrl];

            return (
              <div
                key={service.id}
                className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFB] p-4 flex flex-col justify-between gap-3.5"
              >
                <div className="flex items-start gap-3.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      triggerUploadForTarget({ kind: 'service-main', serviceId: service.id })
                    }
                    className="relative w-20 h-20 rounded-xl overflow-hidden shrink-0 border border-[#E5E7EB] group cursor-pointer"
                    title="Toque para trocar a foto principal"
                  >
                    <ServiceImage
                      src={service.imageUrl}
                      alt={service.name}
                      className="w-full h-full"
                    />
                    <span className="absolute inset-x-0 bottom-0 py-0.5 bg-black/70 text-white text-[10px] font-semibold inline-flex items-center justify-center gap-1">
                      <Camera className="w-3 h-3" />
                      Trocar
                    </span>
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-[#111215] truncate">
                        {service.name}
                      </h3>
                      <span className="font-mono tabular-nums text-xs font-semibold text-[#52525B] shrink-0">
                        {formatCurrencyCompact(service.priceReais)}
                      </span>
                    </div>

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
                              className={`w-11 h-11 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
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
                                onClick={() =>
                                  void handleRemoveServiceExtraPhoto(service, photoUrl)
                                }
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
                            triggerUploadForTarget({ kind: 'service-extra', serviceId: service.id })
                          }
                          title="Adicionar outra foto para este corte"
                          className="w-11 h-11 rounded-lg border border-dashed border-[#A1A1AA] bg-white hover:border-[#111215] hover:text-[#111215] text-[#71717A] flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E5E7EB]">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      triggerUploadForTarget({ kind: 'service-main', serviceId: service.id })
                    }
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#111215] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#27272A] disabled:opacity-60 cursor-pointer"
                  >
                    {isBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                    Trocar foto
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      openCropForCurrentPhoto(
                        { kind: 'service-main', serviceId: service.id },
                        service.imageUrl
                      )
                    }
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] cursor-pointer"
                  >
                    <Crop className="w-3.5 h-3.5" />
                    Recortar
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      setGalleryTarget({ kind: 'service-main', serviceId: service.id })
                    }
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#D4D4D8] bg-white text-[#111215] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] cursor-pointer"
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
            <h2 className="font-display text-base font-bold text-[#111215]">
              Sua Galeria na Nuvem
            </h2>
            <p className="text-xs text-[#71717A] mt-0.5">
              Todas as fotos que você enviar ficam salvas aqui para reutilizar em qualquer corte.
            </p>
          </div>

          <button
            type="button"
            disabled={busyKey === 'batch-upload'}
            onClick={() => batchUploadRef.current?.click()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#111215] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#27272A] disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {busyKey === 'batch-upload' ? (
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
                Nenhuma foto enviada ainda
              </p>
              <p className="text-xs text-[#71717A] max-w-sm mx-auto">
                Envie fotos dos seus cortes pelo botão acima ou toque em &ldquo;Trocar foto&rdquo; em qualquer serviço.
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
                    disabled={busyKey === photo.id}
                    aria-label={`Excluir ${photo.label}`}
                    onClick={() => void handleDeleteCloudPhoto(photo.id)}
                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-red-600/90 hover:bg-red-700 text-white flex items-center justify-center shadow-sm cursor-pointer"
                  >
                    {busyKey === photo.id ? (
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

      {/* ==================== MODAL: PICK FROM GALLERY ==================== */}
      {galleryTarget && (
        <div
          className="fixed inset-0 z-[60] bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setGalleryTarget(null)}
        >
          <div
            className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-[#E5E7EB] max-h-[88vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-[#111215]">
                  Escolher foto da galeria
                </h3>
                <p className="text-xs text-[#71717A]">
                  Toque em qualquer foto para aplicar imediatamente
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGalleryTarget(null)}
                aria-label="Fechar galeria"
                className="w-9 h-9 rounded-full hover:bg-[#F4F5F7] flex items-center justify-center cursor-pointer"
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
                    const target = galleryTarget;
                    setGalleryTarget(null);
                    triggerUploadForTarget(target);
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
                      disabled={busyKey !== null}
                      onClick={() => void handlePickFromGallery(photo.imageUrl)}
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
                    disabled={busyKey !== null}
                    onClick={() => void handlePickFromGallery(photo.url)}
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

            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={() => setGalleryTarget(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D4D4D8] text-xs font-semibold text-[#111215] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: VISUAL CROP / ZOOM / ROTATE EDITOR ==================== */}
      {editorState && (
        <PhotoEditorModal
          sourceUrl={editorState.sourceUrl}
          title={getTargetMeta(editorState.target).title}
          aspect={editorState.aspect}
          circularPreview={editorState.circularPreview}
          saving={savingEditor}
          onCancel={() => {
            if (!savingEditor) setEditorState(null);
          }}
          onConfirm={handleConfirmEditedPhoto}
        />
      )}
    </div>
  );
}
