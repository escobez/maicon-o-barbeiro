import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Crown,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Scissors,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_SHOP_PROFILE,
  formatCurrency,
  formatDuration,
  isSafeExternalUrl,
  isSafeMediaUrl,
  SERVICE_CATEGORIES,
  slugifyId,
  type BarbershopService,
  type MonthlyPlan,
  type ServiceCategoryId,
  type ShopProfileData,
} from '../data/catalog';
import {
  deletePlanItem,
  deleteServiceItem,
  savePlanItem,
  saveServiceItem,
  saveShopProfile,
  seedDefaultPlansToFirestore,
  seedDefaultServicesToFirestore,
} from '../services/firestoreService';
import { formatWhatsappDisplayFromDigits } from '../utils/scheduling';
import { PhotoPickerField } from './PhotoPickerField';
import { ServiceImage } from './ServiceImage';

interface AdminCatalogManagerProps {
  mode: 'catalog' | 'profile';
  services: BarbershopService[];
  servicesIsCustom: boolean;
  plans: MonthlyPlan[];
  plansIsCustom: boolean;
  shopProfile: ShopProfileData;
  onServicesChanged: (next: BarbershopService[], isCustom: boolean) => void;
  onPlansChanged: (next: MonthlyPlan[], isCustom: boolean) => void;
  onProfileChanged: (next: ShopProfileData) => void;
  onNotify: (message: string) => void;
}

export function AdminCatalogManager({
  mode,
  services,
  servicesIsCustom,
  plans,
  plansIsCustom,
  shopProfile,
  onServicesChanged,
  onPlansChanged,
  onProfileChanged,
  onNotify,
}: AdminCatalogManagerProps) {
  // Service editor state
  const [catFilter, setCatFilter] = useState<'all' | ServiceCategoryId>('all');
  const [editingService, setEditingService] = useState<BarbershopService | null>(null);
  const [servicePriceText, setServicePriceText] = useState('');
  const [serviceOriginalPriceText, setServiceOriginalPriceText] = useState('');
  const [serviceModalError, setServiceModalError] = useState('');
  const [savingService, setSavingService] = useState(false);
  const [deletingServiceId, setDeletingServiceId] = useState<string | null>(null);

  // Plan editor state
  const [editingPlan, setEditingPlan] = useState<MonthlyPlan | null>(null);
  const [planPriceText, setPlanPriceText] = useState('');
  const [planFeaturesText, setPlanFeaturesText] = useState('');
  const [planModalError, setPlanModalError] = useState('');
  const [savingPlan, setSavingPlan] = useState(false);
  const [deletingPlanId, setDeletingPlanId] = useState<string | null>(null);

  // Shop Profile editor state
  const [draftProfile, setDraftProfile] = useState<ShopProfileData>(shopProfile);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');

  useEffect(() => {
    setDraftProfile(shopProfile);
  }, [shopProfile]);

  const parsePriceInput = (raw: string): number | null => {
    const cleaned = raw.trim().replace(',', '.');
    if (!cleaned) return null;
    const val = Number(cleaned);
    if (!Number.isFinite(val) || val < 0 || val > 5000) return null;
    return Math.round(val * 100) / 100;
  };

  const ensureServicesSeeded = async () => {
    await seedDefaultServicesToFirestore();
  };

  const ensurePlansSeeded = async () => {
    await seedDefaultPlansToFirestore();
  };

  const openNewService = () => {
    setServiceModalError('');
    const nextOrder =
      services.reduce((max, s) => Math.max(max, s.sortOrder || 0), 0) + 1;
    setServicePriceText('40');
    setServiceOriginalPriceText('');
    setEditingService({
      id: '',
      categoryId: catFilter === 'all' ? 'cortes' : catFilter,
      name: '',
      description: '',
      includedNote: '',
      priceReais: 40,
      originalPriceReais: undefined,
      promoLabel: '',
      durationMin: 45,
      imageUrl: '/assets/aistudio/foto1_47aa8cee.jpeg',
      galleryImages: ['/assets/aistudio/foto1_47aa8cee.jpeg'],
      featured: false,
      active: true,
      sortOrder: nextOrder,
    });
  };

  const handleSaveService = async () => {
    if (!editingService) return;
    setServiceModalError('');
    if (editingService.name.trim().length < 2) {
      setServiceModalError('Informe o nome do serviço (mínimo 2 caracteres).');
      return;
    }
    if (editingService.description.trim().length < 2) {
      setServiceModalError('Informe uma descrição curta para o serviço.');
      return;
    }
    if (!isSafeMediaUrl(editingService.imageUrl)) {
      setServiceModalError('Escolha uma foto válida para o serviço.');
      return;
    }
    const parsedPrice = parsePriceInput(servicePriceText);
    if (parsedPrice === null) {
      setServiceModalError('Informe um valor válido entre R$ 0 e R$ 5.000.');
      return;
    }
    let parsedOriginalPrice: number | undefined = undefined;
    if (serviceOriginalPriceText.trim().length > 0) {
      const candidate = parsePriceInput(serviceOriginalPriceText);
      if (candidate === null || candidate <= 0) {
        setServiceModalError('O preço riscado (anterior) deve ser um valor válido maior que R$ 0.');
        return;
      }
      parsedOriginalPrice = candidate;
    }

    setSavingService(true);
    try {
      await ensureServicesSeeded();
      const id = editingService.id || slugifyId(editingService.name, 'svc');
      const gallery = editingService.galleryImages.filter(isSafeMediaUrl);
      const normalizedGallery = [
        editingService.imageUrl,
        ...gallery.filter((g) => g !== editingService.imageUrl),
      ].slice(0, 4);

      const finalService: BarbershopService = {
        ...editingService,
        id,
        name: editingService.name.trim(),
        description: editingService.description.trim(),
        includedNote: editingService.includedNote?.trim() || undefined,
        priceReais: parsedPrice,
        originalPriceReais: parsedOriginalPrice,
        promoLabel: editingService.promoLabel?.trim().slice(0, 30) || undefined,
        galleryImages: normalizedGallery,
      };

      await saveServiceItem(finalService);

      const exists = services.some((s) => s.id === id);
      const updatedList = exists
        ? services.map((s) => (s.id === id ? finalService : s))
        : [...services, finalService];
      updatedList.sort((a, b) => a.sortOrder - b.sortOrder);

      onServicesChanged(updatedList, true);
      setEditingService(null);
      setServiceModalError('');
      onNotify(`Serviço "${finalService.name}" salvo com sucesso.`);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? 'Não foi possível salvar o serviço. Verifique sua conexão e permissão de administrador.'
          : 'Não foi possível salvar o serviço. Verifique sua permissão.';
      setServiceModalError(msg);
    } finally {
      setSavingService(false);
    }
  };

  const handleToggleServiceActive = async (service: BarbershopService) => {
    setSavingService(true);
    try {
      await ensureServicesSeeded();
      const updated = { ...service, active: !service.active };
      await saveServiceItem(updated);
      onServicesChanged(
        services.map((s) => (s.id === service.id ? updated : s)),
        true
      );
      onNotify(
        updated.active
          ? `"${service.name}" está visível na vitrine.`
          : `"${service.name}" foi ocultado da vitrine.`
      );
    } catch {
      onNotify('Erro ao atualizar visibilidade do serviço.');
    } finally {
      setSavingService(false);
    }
  };

  const handleDeleteService = async (service: BarbershopService) => {
    setSavingService(true);
    try {
      await ensureServicesSeeded();
      await deleteServiceItem(service.id);
      onServicesChanged(
        services.filter((s) => s.id !== service.id),
        true
      );
      setDeletingServiceId(null);
      onNotify(`Serviço "${service.name}" excluído.`);
    } catch {
      onNotify('Erro ao excluir serviço.');
    } finally {
      setSavingService(false);
    }
  };

  // --- Plans handlers ---
  const openNewPlan = () => {
    setPlanModalError('');
    const nextOrder = plans.reduce((max, p) => Math.max(max, p.sortOrder || 0), 0) + 1;
    setPlanPriceText('100');
    setEditingPlan({
      id: '',
      name: '',
      subtitle: 'Plano Mensal',
      priceReais: 100,
      billingCycle: '/mês',
      description: '',
      features: ['Corte masculino ilimitado no mês', 'Acabamento e sobrancelha inclusos'],
      featured: false,
      active: true,
      sortOrder: nextOrder,
    });
    setPlanFeaturesText(
      'Corte masculino ilimitado no mês\nAcabamento e sobrancelha inclusos'
    );
  };

  const openEditPlan = (plan: MonthlyPlan) => {
    setPlanModalError('');
    setPlanPriceText(String(plan.priceReais));
    setEditingPlan({ ...plan });
    setPlanFeaturesText(plan.features.join('\n'));
  };

  const handleSavePlan = async () => {
    if (!editingPlan) return;
    setPlanModalError('');
    if (editingPlan.name.trim().length < 2) {
      setPlanModalError('Informe o nome do plano mensal.');
      return;
    }
    const parsedPrice = parsePriceInput(planPriceText);
    if (parsedPrice === null) {
      setPlanModalError('Informe um valor mensal válido entre R$ 0 e R$ 5.000.');
      return;
    }
    const features = planFeaturesText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
      .slice(0, 8);
    if (features.length === 0) {
      setPlanModalError('Adicione pelo menos 1 benefício para o plano.');
      return;
    }

    setSavingPlan(true);
    try {
      await ensurePlansSeeded();
      const id = editingPlan.id || slugifyId(editingPlan.name, 'plan');
      const cleanDesc = editingPlan.description.trim();
      const finalPlan: MonthlyPlan = {
        ...editingPlan,
        id,
        name: editingPlan.name.trim(),
        subtitle: editingPlan.subtitle.trim() || 'Plano Mensal',
        priceReais: parsedPrice,
        description: cleanDesc.length >= 2 ? cleanDesc : 'Assinatura mensal da barbearia.',
        features,
      };
      await savePlanItem(finalPlan);
      const exists = plans.some((p) => p.id === id);
      const updated = exists
        ? plans.map((p) => (p.id === id ? finalPlan : p))
        : [...plans, finalPlan];
      updated.sort((a, b) => a.sortOrder - b.sortOrder);
      onPlansChanged(updated, true);
      setEditingPlan(null);
      setPlanModalError('');
      onNotify(`Plano "${finalPlan.name}" salvo com sucesso.`);
    } catch {
      setPlanModalError('Não foi possível salvar o plano. Verifique sua conexão e permissão.');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleDeletePlan = async (plan: MonthlyPlan) => {
    setSavingPlan(true);
    try {
      await ensurePlansSeeded();
      await deletePlanItem(plan.id);
      onPlansChanged(
        plans.filter((p) => p.id !== plan.id),
        true
      );
      setDeletingPlanId(null);
      onNotify(`Plano "${plan.name}" removido.`);
    } catch {
      onNotify('Erro ao remover plano.');
    } finally {
      setSavingPlan(false);
    }
  };

  // --- Shop Profile handlers ---
  const handleSaveProfile = async () => {
    setProfileError('');
    const cleanDigits = draftProfile.whatsappNumber.replace(/\D/g, '');
    if (cleanDigits.length < 10 || cleanDigits.length > 15) {
      setProfileError('Informe o WhatsApp com código do país + DDD (ex: 5511965981201).');
      return;
    }
    if (!isSafeExternalUrl(draftProfile.mapsDirectUrl)) {
      setProfileError('O link do Google Maps deve começar com https://');
      return;
    }
    if (draftProfile.instagramUrl.trim() && !isSafeExternalUrl(draftProfile.instagramUrl)) {
      setProfileError('O link do Instagram deve começar com https://');
      return;
    }
    if (!isSafeMediaUrl(draftProfile.logoImage) || !isSafeMediaUrl(draftProfile.headerBgImage)) {
      setProfileError('Selecione imagens válidas para o logo e capa.');
      return;
    }

    setSavingProfile(true);
    try {
      const normalized: ShopProfileData = {
        ...draftProfile,
        whatsappNumber: cleanDigits,
        whatsappDisplay:
          draftProfile.whatsappDisplay.trim() ||
          formatWhatsappDisplayFromDigits(cleanDigits),
      };
      await saveShopProfile(normalized);
      onProfileChanged(normalized);
      onNotify('Dados e fotos da barbearia atualizados na vitrine!');
    } catch {
      setProfileError('Não foi possível salvar os dados da loja.');
    } finally {
      setSavingProfile(false);
    }
  };

  if (mode === 'profile') {
    return (
      <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 max-w-3xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[#111215]">
              Dados, WhatsApp e Fotos da Barbearia
            </h2>
            <p className="text-xs text-[#71717A] mt-0.5">
              Qualquer alteração salva aqui atualiza imediatamente o cabeçalho, o endereço e os botões de WhatsApp da vitrine.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setDraftProfile((prev) => ({
                ...DEFAULT_SHOP_PROFILE,
                paymentMethods: prev.paymentMethods,
                shopPolicies: prev.shopPolicies,
                cortesTitle: prev.cortesTitle,
                cortesSubtitle: prev.cortesSubtitle,
                adicionaisTitle: prev.adicionaisTitle,
                adicionaisSubtitle: prev.adicionaisSubtitle,
                tratamentosTitle: prev.tratamentosTitle,
                tratamentosSubtitle: prev.tratamentosSubtitle,
                planosTitle: prev.planosTitle,
                planosSubtitle: prev.planosSubtitle,
                aboutEnabled: prev.aboutEnabled,
                aboutTitle: prev.aboutTitle,
                aboutExperienceHighlight: prev.aboutExperienceHighlight,
                aboutStory: prev.aboutStory,
                aboutQuote: prev.aboutQuote,
                aboutImageUrl: prev.aboutImageUrl,
              }))
            }
            className="text-xs font-semibold text-[#52525B] hover:text-[#111215] inline-flex items-center gap-1 self-start cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restaurar padrão
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-[#111215] mb-1">
              Nome da Barbearia
            </label>
            <input
              type="text"
              maxLength={80}
              value={draftProfile.brandName}
              onChange={(e) =>
                setDraftProfile((p) => ({ ...p, brandName: e.target.value }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215]"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#111215] mb-1">
              Nome do Barbeiro
            </label>
            <input
              type="text"
              maxLength={60}
              value={draftProfile.barberName}
              onChange={(e) =>
                setDraftProfile((p) => ({ ...p, barberName: e.target.value }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215]"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-[#111215] mb-1">
            Mensagem de boas-vindas (topo da vitrine)
          </label>
          <input
            type="text"
            maxLength={200}
            value={draftProfile.welcomeText}
            onChange={(e) =>
              setDraftProfile((p) => ({ ...p, welcomeText: e.target.value }))
            }
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-[#111215] mb-1">
              WhatsApp oficial (com 55 + DDD)
            </label>
            <input
              type="tel"
              maxLength={15}
              value={draftProfile.whatsappNumber}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 15);
                setDraftProfile((p) => ({
                  ...p,
                  whatsappNumber: digits,
                  whatsappDisplay: formatWhatsappDisplayFromDigits(digits),
                }));
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] font-mono tabular-nums text-sm text-[#111215]"
            />
            <p className="text-[11px] text-[#71717A] mt-1">
              Exibição: {draftProfile.whatsappDisplay}
            </p>
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#111215] mb-1">
              Instagram (@usuario)
            </label>
            <input
              type="text"
              maxLength={60}
              value={draftProfile.instagramHandle}
              onChange={(e) =>
                setDraftProfile((p) => ({ ...p, instagramHandle: e.target.value }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-[#111215] mb-1">
              Endereço completo
            </label>
            <input
              type="text"
              maxLength={200}
              value={draftProfile.address}
              onChange={(e) =>
                setDraftProfile((p) => ({ ...p, address: e.target.value }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215]"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#111215] mb-1">
              Endereço resumido (mensagem WhatsApp)
            </label>
            <input
              type="text"
              maxLength={140}
              value={draftProfile.addressShort}
              onChange={(e) =>
                setDraftProfile((p) => ({ ...p, addressShort: e.target.value }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-[#111215] mb-1">
              Link do Google Maps
            </label>
            <input
              type="url"
              maxLength={500}
              value={draftProfile.mapsDirectUrl}
              onChange={(e) =>
                setDraftProfile((p) => ({ ...p, mapsDirectUrl: e.target.value }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-xs font-mono text-[#111215]"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#111215] mb-1">
              Link do Instagram
            </label>
            <input
              type="url"
              maxLength={500}
              value={draftProfile.instagramUrl}
              onChange={(e) =>
                setDraftProfile((p) => ({ ...p, instagramUrl: e.target.value }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-xs font-mono text-[#111215]"
            />
          </div>
        </div>

        <PhotoPickerField
          label="Logo Circular da Barbearia"
          value={draftProfile.logoImage}
          aspect="square"
          circularPreview
          onChange={(url) => setDraftProfile((p) => ({ ...p, logoImage: url }))}
        />

        <PhotoPickerField
          label="Foto de Capa do Cabeçalho"
          value={draftProfile.headerBgImage}
          aspect="landscape"
          onChange={(url) => setDraftProfile((p) => ({ ...p, headerBgImage: url }))}
        />

        {profileError && (
          <p className="text-xs font-semibold text-red-600">{profileError}</p>
        )}

        <button
          type="button"
          disabled={savingProfile}
          onClick={() => void handleSaveProfile()}
          className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#111215] text-white text-sm font-bold inline-flex items-center gap-2 hover:bg-[#27272A] disabled:opacity-60 cursor-pointer"
        >
          {savingProfile ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Salvando...
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              Salvar dados e fotos da loja
            </>
          )}
        </button>
      </section>
    );
  }

  // ==================== CATALOG & PLANS MANAGEMENT MODE ====================
  const filteredServices =
    catFilter === 'all'
      ? services
      : services.filter((s) => s.categoryId === catFilter);

  return (
    <div className="space-y-6">
      {/* Services CRUD Section */}
      <section className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#F0F1F3] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Scissors className="w-4 h-4 text-[#111215]" />
              <h2 className="font-display text-base font-bold text-[#111215]">
                Cortes, Adicionais e Tratamentos
              </h2>
            </div>
            <p className="text-xs text-[#71717A] mt-0.5">
              Adicione novos cortes, altere valores, durações ou troque fotos em tempo real.
            </p>
          </div>

          <button
            type="button"
            onClick={openNewService}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#111215] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#27272A] whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Novo serviço
          </button>
        </div>

        {/* Category Filter Bar */}
        <div className="px-4 sm:px-5 py-3 border-b border-[#F0F1F3] flex flex-wrap gap-1.5 bg-[#FAFAFB]">
          {(
            [
              { id: 'all', label: `Todos (${services.length})` },
              ...SERVICE_CATEGORIES.map((c) => ({
                id: c.id,
                label: c.title,
              })),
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

        {/* Service List */}
        <div className="divide-y divide-[#F0F1F3]">
          {filteredServices.map((service) => (
            <div
              key={service.id}
              className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                service.active ? '' : 'opacity-60 bg-[#FAFAFB]'
              }`}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <ServiceImage
                  src={service.imageUrl}
                  alt={service.name}
                  className="w-14 h-14 rounded-xl shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-sm font-bold text-[#111215] truncate">
                      {service.name}
                    </h3>
                    {!service.active && (
                      <span className="text-[11px] font-semibold text-[#71717A]">
                        · Oculto
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#71717A] line-clamp-1">
                    {service.description}
                  </p>
                  <p className="mt-1 text-xs font-mono tabular-nums font-semibold text-[#111215] flex flex-wrap items-center gap-x-1.5">
                    {service.originalPriceReais !== undefined &&
                      service.originalPriceReais > service.priceReais && (
                        <span className="line-through text-[#71717A] font-normal">
                          {formatCurrency(service.originalPriceReais)}
                        </span>
                      )}
                    <span>{formatCurrency(service.priceReais)}</span>
                    <span className="text-[#A1A1AA]">·</span>
                    <span>{formatDuration(service.durationMin)}</span>
                    {service.promoLabel && (
                      <>
                        <span className="text-[#A1A1AA]">·</span>
                        <span className="font-sans text-amber-700 font-semibold">
                          {service.promoLabel}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={savingService}
                  onClick={() => void handleToggleServiceActive(service)}
                  title={service.active ? 'Ocultar da vitrine' : 'Mostrar na vitrine'}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] text-xs font-medium text-[#52525B] hover:text-[#111215] inline-flex items-center gap-1 cursor-pointer"
                >
                  {service.active ? (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      Ativo
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      Oculto
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setServiceModalError('');
                    setServicePriceText(String(service.priceReais));
                    setServiceOriginalPriceText(
                      service.originalPriceReais ? String(service.originalPriceReais) : ''
                    );
                    setEditingService({ ...service });
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#F4F5F7] hover:bg-[#E5E7EB] text-xs font-semibold text-[#111215] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Editar
                </button>

                {deletingServiceId === service.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={savingService}
                      onClick={() => void handleDeleteService(service)}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingServiceId(null)}
                      className="min-h-[36px] px-2 py-1.5 rounded-lg border border-[#E5E7EB] text-xs text-[#52525B] cursor-pointer"
                    >
                      Não
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setDeletingServiceId(service.id)}
                    aria-label={`Excluir ${service.name}`}
                    className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Monthly Plans CRUD Section */}
      <section className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#F0F1F3] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Crown className="w-4 h-4 text-[#111215]" />
              <h2 className="font-display text-base font-bold text-[#111215]">
                Planos Mensais
              </h2>
            </div>
            <p className="text-xs text-[#71717A] mt-0.5">
              Gerencie os pacotes mensais exibidos na vitrine.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewPlan}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#111215] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#27272A] whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Novo plano
          </button>
        </div>

        <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className="rounded-xl border border-[#E5E7EB] p-4 flex flex-col justify-between gap-4 bg-[#FAFAFB]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#71717A]">
                    {plan.subtitle}
                  </span>
                  <span className="font-mono tabular-nums text-base font-bold text-[#111215]">
                    {formatCurrency(plan.priceReais)}
                    <span className="text-xs font-normal text-[#71717A]">
                      {plan.billingCycle}
                    </span>
                  </span>
                </div>
                <h3 className="mt-1 font-display text-base font-bold text-[#111215]">
                  {plan.name}
                </h3>
                <p className="mt-1 text-xs text-[#52525B]">{plan.description}</p>
                <ul className="mt-2.5 space-y-1">
                  {plan.features.map((f) => (
                    <li
                      key={f}
                      className="text-xs text-[#3F3F46] flex items-center gap-1.5"
                    >
                      <Check className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => openEditPlan(plan)}
                  className="flex-1 min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-[#D4D4D8] text-xs font-semibold text-[#111215] inline-flex items-center justify-center gap-1.5 hover:bg-[#F4F5F7] cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Editar
                </button>
                {deletingPlanId === plan.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={savingPlan}
                      onClick={() => void handleDeletePlan(plan)}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingPlanId(null)}
                      className="min-h-[36px] px-2 py-1.5 rounded-lg border border-[#E5E7EB] bg-white text-xs text-[#52525B] cursor-pointer"
                    >
                      Não
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={savingPlan}
                    onClick={() => setDeletingPlanId(plan.id)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-semibold inline-flex items-center justify-center gap-1 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Excluir
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ==================== MODAL: EDIT / CREATE SERVICE ==================== */}
      {editingService && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setEditingService(null)}
        >
          <div
            className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-[#E5E7EB] max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#111215]">
                {editingService.id ? 'Editar serviço' : 'Novo serviço'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingService(null)}
                className="w-9 h-9 rounded-full hover:bg-[#F4F5F7] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#111215] mb-1">
                  Nome do serviço
                </label>
                <input
                  type="text"
                  maxLength={80}
                  placeholder="Ex: Corte Degradê Navalhado"
                  value={editingService.name}
                  onChange={(e) =>
                    setEditingService((s) => (s ? { ...s, name: e.target.value } : s))
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111215] mb-1">
                  Categoria
                </label>
                <select
                  value={editingService.categoryId}
                  onChange={(e) =>
                    setEditingService((s) =>
                      s ? { ...s, categoryId: e.target.value as ServiceCategoryId } : s
                    )
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] text-sm bg-white"
                >
                  {SERVICE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#111215] mb-1">
                  Valor (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="40"
                  value={servicePriceText}
                  onChange={(e) => {
                    const next = e.target.value.replace(/[^0-9.,]/g, '');
                    setServicePriceText(next);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] font-mono tabular-nums text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111215] mb-1">
                  Duração (min)
                </label>
                <input
                  type="number"
                  min={5}
                  max={360}
                  step={5}
                  value={editingService.durationMin}
                  onChange={(e) =>
                    setEditingService((s) =>
                      s ? { ...s, durationMin: Number(e.target.value) } : s
                    )
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] font-mono tabular-nums text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111215] mb-1">
                  Ordem
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={editingService.sortOrder}
                  onChange={(e) =>
                    setEditingService((s) =>
                      s ? { ...s, sortOrder: Number(e.target.value) } : s
                    )
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] font-mono tabular-nums text-sm"
                />
              </div>
            </div>

            {/* Optional Promotional Strikethrough Price & Label */}
            <div className="rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] p-3.5 space-y-2.5">
              <p className="text-xs font-semibold text-[#111215]">
                Promoção / Preço riscado{' '}
                <span className="font-normal text-[#71717A]">(opcional)</span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#52525B] mb-1">
                    Preço anterior riscado (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Ex: 45 (vazio = sem riscado)"
                    value={serviceOriginalPriceText}
                    onChange={(e) => {
                      const next = e.target.value.replace(/[^0-9.,]/g, '');
                      setServiceOriginalPriceText(next);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white font-mono tabular-nums text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#52525B] mb-1">
                    Destaque curto (até 30 letras)
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    placeholder="Ex: Promoção, Oferta, Novo valor"
                    value={editingService.promoLabel ?? ''}
                    onChange={(e) =>
                      setEditingService((s) => (s ? { ...s, promoLabel: e.target.value } : s))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-sm"
                  />
                </div>
              </div>
              {(() => {
                const cur = parsePriceInput(servicePriceText);
                const orig = parsePriceInput(serviceOriginalPriceText);
                if (cur !== null && orig !== null && orig > cur) {
                  return (
                    <p className="text-[11px] text-[#52525B]">
                      Na vitrine aparecerá:{' '}
                      <span className="font-mono tabular-nums line-through text-[#71717A]">
                        {formatCurrency(orig)}
                      </span>{' '}
                      <span className="font-mono tabular-nums font-bold text-[#111215]">
                        {formatCurrency(cur)}
                      </span>
                      {editingService.promoLabel?.trim() && (
                        <>
                          {' '}
                          ·{' '}
                          <span className="font-semibold text-amber-700">
                            {editingService.promoLabel.trim()}
                          </span>
                        </>
                      )}
                    </p>
                  );
                }
                return null;
              })()}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111215] mb-1">
                Descrição
              </label>
              <textarea
                rows={2}
                maxLength={260}
                placeholder="Explique o que está incluso neste corte ou procedimento..."
                value={editingService.description}
                onChange={(e) =>
                  setEditingService((s) => (s ? { ...s, description: e.target.value } : s))
                }
                className="w-full px-3 py-2 rounded-xl border border-[#D4D4D8] text-sm resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111215] mb-1">
                Nota de itens inclusos <span className="font-normal text-[#71717A]">(opcional)</span>
              </label>
              <input
                type="text"
                maxLength={160}
                placeholder="Ex: Acabamento (pezinho) e sobrancelha já inclusos."
                value={editingService.includedNote ?? ''}
                onChange={(e) =>
                  setEditingService((s) => (s ? { ...s, includedNote: e.target.value } : s))
                }
                className="w-full px-3 py-2 rounded-xl border border-[#D4D4D8] text-sm"
              />
            </div>

            <PhotoPickerField
              label="Foto Principal do Serviço"
              value={editingService.imageUrl}
              aspect="square"
              onChange={(url) =>
                setEditingService((s) =>
                  s
                    ? {
                        ...s,
                        imageUrl: url,
                        galleryImages: [
                          url,
                          ...s.galleryImages.filter((g) => g !== s.imageUrl && g !== url),
                        ].slice(0, 4),
                      }
                    : s
                )
              }
            />

            {editingService.galleryImages.length > 1 && (
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-[#52525B]">
                  Outras fotos exibidas neste serviço (toque no X para remover)
                </span>
                <div className="flex flex-wrap gap-2">
                  {editingService.galleryImages.map((photoUrl, idx) => {
                    const isMain = idx === 0 && photoUrl === editingService.imageUrl;
                    return (
                      <div key={`${photoUrl.slice(0, 32)}-${idx}`} className="relative">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingService((s) =>
                              s
                                ? {
                                    ...s,
                                    imageUrl: photoUrl,
                                    galleryImages: [
                                      photoUrl,
                                      ...s.galleryImages.filter((g) => g !== photoUrl),
                                    ],
                                  }
                                : s
                            )
                          }
                          title={isMain ? 'Foto principal' : 'Definir como foto principal'}
                          className={`w-12 h-12 rounded-lg overflow-hidden border-2 cursor-pointer ${
                            isMain ? 'border-[#111215]' : 'border-[#D4D4D8]'
                          }`}
                        >
                          <img
                            src={photoUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-top"
                          />
                        </button>
                        <button
                          type="button"
                          aria-label="Remover foto"
                          onClick={() =>
                            setEditingService((s) => {
                              if (!s) return s;
                              const next = s.galleryImages.filter((g) => g !== photoUrl);
                              if (next.length === 0) return s;
                              return {
                                ...s,
                                imageUrl: next[0],
                                galleryImages: next,
                              };
                            })
                          }
                          className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-red-600 text-white flex items-center justify-center hover:bg-red-700 cursor-pointer"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {serviceModalError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{serviceModalError}</span>
              </div>
            )}

            <div className="pt-2 flex gap-2.5">
              <button
                type="button"
                onClick={() => setEditingService(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#D4D4D8] text-sm font-semibold text-[#111215] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={savingService}
                onClick={() => void handleSaveService()}
                className="flex-1 min-h-[44px] rounded-xl bg-[#111215] text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {savingService ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    Salvar serviço
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: EDIT / CREATE PLAN ==================== */}
      {editingPlan && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setEditingPlan(null)}
        >
          <div
            className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-[#E5E7EB] max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#111215]">
                {editingPlan.id ? 'Editar plano mensal' : 'Novo plano mensal'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="w-9 h-9 rounded-full hover:bg-[#F4F5F7] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#111215] mb-1">
                  Nome do plano
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={editingPlan.name}
                  onChange={(e) =>
                    setEditingPlan((p) => (p ? { ...p, name: e.target.value } : p))
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111215] mb-1">
                  Subtítulo
                </label>
                <input
                  type="text"
                  maxLength={60}
                  placeholder="Ex: Cabelo + Barba"
                  value={editingPlan.subtitle}
                  onChange={(e) =>
                    setEditingPlan((p) => (p ? { ...p, subtitle: e.target.value } : p))
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#111215] mb-1">
                  Valor mensal (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="100"
                  value={planPriceText}
                  onChange={(e) => {
                    const next = e.target.value.replace(/[^0-9.,]/g, '');
                    setPlanPriceText(next);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#D4D4D8] font-mono tabular-nums text-sm"
                />
              </div>

              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-2 text-sm font-medium text-[#111215] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingPlan.featured)}
                    onChange={(e) =>
                      setEditingPlan((p) =>
                        p ? { ...p, featured: e.target.checked } : p
                      )
                    }
                    className="w-4 h-4 rounded"
                  />
                  Destacar como “Mais escolhido”
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111215] mb-1">
                Descrição
              </label>
              <textarea
                rows={2}
                maxLength={240}
                value={editingPlan.description}
                onChange={(e) =>
                  setEditingPlan((p) => (p ? { ...p, description: e.target.value } : p))
                }
                className="w-full px-3 py-2 rounded-xl border border-[#D4D4D8] text-sm resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#111215] mb-1">
                Benefícios (1 por linha)
              </label>
              <textarea
                rows={4}
                value={planFeaturesText}
                onChange={(e) => setPlanFeaturesText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#D4D4D8] text-sm resize-none"
              />
            </div>

            {planModalError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{planModalError}</span>
              </div>
            )}

            <div className="pt-2 flex gap-2.5">
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#D4D4D8] text-sm font-semibold text-[#111215] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={savingPlan}
                onClick={() => void handleSavePlan()}
                className="flex-1 min-h-[44px] rounded-xl bg-[#111215] text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {savingPlan ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    Salvar plano
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
