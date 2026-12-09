import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CreditCard,
  Eye,
  EyeOff,
  LayoutTemplate,
  Loader2,
  Megaphone,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react';
import {
  DEFAULT_SHOP_PROFILE,
  isSafeMediaUrl,
  type ShopProfileData,
} from '../data/catalog';
import { saveShopConfig, saveShopProfile } from '../services/firestoreService';
import {
  NOTICE_PRESETS,
  NOTICE_TONE_META,
  type NoticeTone,
  type ShopConfigData,
} from '../utils/scheduling';
import { NoticeBannerStrip, NoticeToneIcon } from './NoticeBannerStrip';
import { PhotoPickerField } from './PhotoPickerField';

interface AdminSiteCustomizerProps {
  shopConfig: ShopConfigData;
  shopProfile: ShopProfileData;
  onConfigUpdated: (next: ShopConfigData) => void;
  onProfileUpdated: (next: ShopProfileData) => void;
  onNotify: (message: string) => void;
}

const TONE_ORDER: NoticeTone[] = ['promo', 'price', 'holiday', 'info'];

export function AdminSiteCustomizer({
  shopConfig,
  shopProfile,
  onConfigUpdated,
  onProfileUpdated,
  onNotify,
}: AdminSiteCustomizerProps) {
  // Notice strip fields
  const [noticeEnabled, setNoticeEnabled] = useState<boolean>(
    Boolean(shopConfig.noticeEnabled && shopConfig.notice?.trim())
  );
  const [noticeTone, setNoticeTone] = useState<NoticeTone>(shopConfig.noticeTone ?? 'info');
  const [noticeLabel, setNoticeLabel] = useState<string>(shopConfig.noticeLabel ?? '');
  const [noticeText, setNoticeText] = useState<string>(shopConfig.notice ?? '');

  // Storefront copy & footer fields
  const [cortesTitle, setCortesTitle] = useState(shopProfile.cortesTitle);
  const [cortesSubtitle, setCortesSubtitle] = useState(shopProfile.cortesSubtitle);
  const [adicionaisTitle, setAdicionaisTitle] = useState(shopProfile.adicionaisTitle);
  const [adicionaisSubtitle, setAdicionaisSubtitle] = useState(shopProfile.adicionaisSubtitle);
  const [tratamentosTitle, setTratamentosTitle] = useState(shopProfile.tratamentosTitle);
  const [tratamentosSubtitle, setTratamentosSubtitle] = useState(shopProfile.tratamentosSubtitle);
  const [planosTitle, setPlanosTitle] = useState(shopProfile.planosTitle);
  const [planosSubtitle, setPlanosSubtitle] = useState(shopProfile.planosSubtitle);
  const [paymentMethods, setPaymentMethods] = useState(shopProfile.paymentMethods);
  const [shopPolicies, setShopPolicies] = useState(shopProfile.shopPolicies);

  // About ("Quem Somos") fields
  const [aboutEnabled, setAboutEnabled] = useState<boolean>(shopProfile.aboutEnabled);
  const [aboutTitle, setAboutTitle] = useState(shopProfile.aboutTitle);
  const [aboutExperienceHighlight, setAboutExperienceHighlight] = useState(
    shopProfile.aboutExperienceHighlight
  );
  const [aboutStory, setAboutStory] = useState(shopProfile.aboutStory);
  const [aboutQuote, setAboutQuote] = useState(shopProfile.aboutQuote);
  const [aboutImageUrl, setAboutImageUrl] = useState(shopProfile.aboutImageUrl);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setNoticeEnabled(Boolean(shopConfig.noticeEnabled && shopConfig.notice?.trim()));
    setNoticeTone(shopConfig.noticeTone ?? 'info');
    setNoticeLabel(shopConfig.noticeLabel ?? '');
    setNoticeText(shopConfig.notice ?? '');
  }, [shopConfig]);

  useEffect(() => {
    setCortesTitle(shopProfile.cortesTitle);
    setCortesSubtitle(shopProfile.cortesSubtitle);
    setAdicionaisTitle(shopProfile.adicionaisTitle);
    setAdicionaisSubtitle(shopProfile.adicionaisSubtitle);
    setTratamentosTitle(shopProfile.tratamentosTitle);
    setTratamentosSubtitle(shopProfile.tratamentosSubtitle);
    setPlanosTitle(shopProfile.planosTitle);
    setPlanosSubtitle(shopProfile.planosSubtitle);
    setPaymentMethods(shopProfile.paymentMethods);
    setShopPolicies(shopProfile.shopPolicies);
    setAboutEnabled(shopProfile.aboutEnabled);
    setAboutTitle(shopProfile.aboutTitle);
    setAboutExperienceHighlight(shopProfile.aboutExperienceHighlight);
    setAboutStory(shopProfile.aboutStory);
    setAboutQuote(shopProfile.aboutQuote);
    setAboutImageUrl(shopProfile.aboutImageUrl);
  }, [shopProfile]);

  const handleApplyPreset = (preset: (typeof NOTICE_PRESETS)[number]) => {
    setNoticeTone(preset.tone);
    setNoticeLabel(preset.label);
    setNoticeText(preset.text);
    setNoticeEnabled(true);
    setErrorMsg('');
  };

  const handleRestoreSectionDefaults = () => {
    setCortesTitle(DEFAULT_SHOP_PROFILE.cortesTitle);
    setCortesSubtitle(DEFAULT_SHOP_PROFILE.cortesSubtitle);
    setAdicionaisTitle(DEFAULT_SHOP_PROFILE.adicionaisTitle);
    setAdicionaisSubtitle(DEFAULT_SHOP_PROFILE.adicionaisSubtitle);
    setTratamentosTitle(DEFAULT_SHOP_PROFILE.tratamentosTitle);
    setTratamentosSubtitle(DEFAULT_SHOP_PROFILE.tratamentosSubtitle);
    setPlanosTitle(DEFAULT_SHOP_PROFILE.planosTitle);
    setPlanosSubtitle(DEFAULT_SHOP_PROFILE.planosSubtitle);
  };

  const handleRestoreAboutDefaults = () => {
    setAboutEnabled(DEFAULT_SHOP_PROFILE.aboutEnabled);
    setAboutTitle(DEFAULT_SHOP_PROFILE.aboutTitle);
    setAboutExperienceHighlight(DEFAULT_SHOP_PROFILE.aboutExperienceHighlight);
    setAboutStory(DEFAULT_SHOP_PROFILE.aboutStory);
    setAboutQuote(DEFAULT_SHOP_PROFILE.aboutQuote);
    setAboutImageUrl(DEFAULT_SHOP_PROFILE.aboutImageUrl);
    setErrorMsg('');
  };

  const handleSaveAll = async () => {
    setErrorMsg('');
    const trimmedNotice = noticeText.trim().slice(0, 200);
    if (noticeEnabled && trimmedNotice.length === 0) {
      setErrorMsg('Escreva o texto do aviso ou desative a faixa antes de salvar.');
      return;
    }

    const trimmedAboutStory = aboutStory.trim().slice(0, 800);
    const trimmedAboutQuote = aboutQuote.trim().slice(0, 220);
    const trimmedAboutImage = aboutImageUrl.trim();

    if (aboutEnabled && trimmedAboutStory.length === 0 && trimmedAboutQuote.length === 0) {
      setErrorMsg('Escreva a história da barbearia ou desative a seção "Quem Somos" antes de salvar.');
      return;
    }

    if (trimmedAboutImage.length > 0 && !isSafeMediaUrl(trimmedAboutImage)) {
      setErrorMsg('Escolha uma foto válida para a seção "Quem Somos" ou remova a imagem.');
      return;
    }

    setSaving(true);
    try {
      const nextConfig: ShopConfigData = {
        ...shopConfig,
        notice: trimmedNotice,
        noticeEnabled: noticeEnabled && trimmedNotice.length > 0,
        noticeTone,
        noticeLabel: noticeLabel.trim().slice(0, 30),
      };

      const nextProfile: ShopProfileData = {
        ...shopProfile,
        cortesTitle: cortesTitle.trim().slice(0, 80) || DEFAULT_SHOP_PROFILE.cortesTitle,
        cortesSubtitle: cortesSubtitle.trim().slice(0, 160) || DEFAULT_SHOP_PROFILE.cortesSubtitle,
        adicionaisTitle: adicionaisTitle.trim().slice(0, 80) || DEFAULT_SHOP_PROFILE.adicionaisTitle,
        adicionaisSubtitle:
          adicionaisSubtitle.trim().slice(0, 160) || DEFAULT_SHOP_PROFILE.adicionaisSubtitle,
        tratamentosTitle:
          tratamentosTitle.trim().slice(0, 80) || DEFAULT_SHOP_PROFILE.tratamentosTitle,
        tratamentosSubtitle:
          tratamentosSubtitle.trim().slice(0, 160) || DEFAULT_SHOP_PROFILE.tratamentosSubtitle,
        planosTitle: planosTitle.trim().slice(0, 80) || DEFAULT_SHOP_PROFILE.planosTitle,
        planosSubtitle: planosSubtitle.trim().slice(0, 160) || DEFAULT_SHOP_PROFILE.planosSubtitle,
        paymentMethods: paymentMethods.trim().slice(0, 160),
        shopPolicies: shopPolicies.trim().slice(0, 240),
        aboutEnabled,
        aboutTitle: aboutTitle.trim().slice(0, 60) || DEFAULT_SHOP_PROFILE.aboutTitle,
        aboutExperienceHighlight: aboutExperienceHighlight.trim().slice(0, 80),
        aboutStory: trimmedAboutStory,
        aboutQuote: trimmedAboutQuote,
        aboutImageUrl: trimmedAboutImage,
      };

      await Promise.all([saveShopConfig(nextConfig), saveShopProfile(nextProfile)]);
      onConfigUpdated(nextConfig);
      onProfileUpdated(nextProfile);
      onNotify('Personalização do site publicada para todos os clientes!');
    } catch {
      setErrorMsg(
        'Não foi possível salvar agora. Verifique sua conexão e tente novamente.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {/* 1. COMPACT TOP NOTICE BANNER */}
      <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#111215]" aria-hidden="true" />
              <h2 className="font-display text-base sm:text-lg font-bold text-[#111215]">
                Faixa de Aviso no Topo do Site
              </h2>
            </div>
            <p className="text-xs text-[#71717A] mt-0.5">
              Faixa fina e discreta no topo da vitrine para promoções, reajuste de valores ou horários especiais.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={noticeEnabled}
            onClick={() => setNoticeEnabled((prev) => !prev)}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap border transition-colors self-start sm:self-center cursor-pointer ${
              noticeEnabled
                ? 'bg-[#16A34A] text-white border-[#16A34A] hover:bg-[#15803D]'
                : 'bg-[#F4F5F7] text-[#52525B] border-[#E5E7EB] hover:text-[#111215]'
            }`}
          >
            {noticeEnabled ? (
              <>
                <Eye className="w-4 h-4" />
                Visível no site
              </>
            ) : (
              <>
                <EyeOff className="w-4 h-4" />
                Oculto no site
              </>
            )}
          </button>
        </div>

        {/* Live Preview */}
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[#52525B]">
            Pré-visualização ao vivo na vitrine
          </p>
          {noticeEnabled && noticeText.trim().length > 0 ? (
            <NoticeBannerStrip
              tone={noticeTone}
              label={noticeLabel}
              text={noticeText}
              preview
            />
          ) : (
            <div className="rounded-xl border border-dashed border-[#D4D4D8] bg-[#FAFAFB] px-4 py-2.5 text-xs text-[#71717A] text-center">
              Nenhuma faixa sendo exibida no topo do site no momento.
            </div>
          )}
        </div>

        {/* Quick 1-Tap Presets */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#111215]">
            <Sparkles className="w-3.5 h-3.5 text-[#52525B]" aria-hidden="true" />
            <span>Modelos prontos (toque para preencher e editar)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {NOTICE_PRESETS.map((preset) => {
              const meta = NOTICE_TONE_META[preset.tone];
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset)}
                  className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] bg-[#FAFAFB] hover:border-[#111215] hover:bg-white text-left transition-colors cursor-pointer flex items-center gap-2.5"
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${meta.swatchClass}`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-[#111215] truncate">
                      {preset.title}
                    </span>
                    <span className="block text-[11px] text-[#71717A] truncate">
                      {preset.text}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tone Selector */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#111215]">Tipo e cor da faixa</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {TONE_ORDER.map((toneId) => {
              const meta = NOTICE_TONE_META[toneId];
              const active = noticeTone === toneId;
              return (
                <button
                  key={toneId}
                  type="button"
                  onClick={() => setNoticeTone(toneId)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#111215] text-white border-[#111215]'
                      : 'bg-white text-[#3F3F46] border-[#E5E7EB] hover:border-[#A1A1AA]'
                  }`}
                >
                  <NoticeToneIcon
                    tone={toneId}
                    className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-white' : meta.iconClass}`}
                  />
                  <span>{meta.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Label + Message Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
          <div className="sm:col-span-4">
            <label
              htmlFor="custom-notice-label"
              className="block text-xs font-semibold text-[#111215] mb-1"
            >
              Rótulo curto{' '}
              <span className="font-normal text-[#71717A]">(opcional)</span>
            </label>
            <input
              id="custom-notice-label"
              type="text"
              maxLength={30}
              placeholder={NOTICE_TONE_META[noticeTone].defaultLabel}
              value={noticeLabel}
              onChange={(e) => setNoticeLabel(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] focus:border-[#111215] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-8">
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="custom-notice-text"
                className="block text-xs font-semibold text-[#111215]"
              >
                Mensagem do aviso
              </label>
              <span className="text-[11px] font-mono tabular-nums text-[#71717A]">
                {noticeText.length}/200
              </span>
            </div>
            <input
              id="custom-notice-text"
              type="text"
              maxLength={200}
              placeholder="Ex: A partir de segunda o corte passa de R$ 40 para R$ 45"
              value={noticeText}
              onChange={(e) => {
                const next = e.target.value;
                setNoticeText(next);
                if (next.trim().length > 0 && !noticeEnabled && noticeText.trim().length === 0) {
                  setNoticeEnabled(true);
                }
              }}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] focus:border-[#111215] focus:outline-none"
            />
          </div>
        </div>

        {noticeText.trim().length > 0 && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setNoticeText('');
                setNoticeLabel('');
                setNoticeEnabled(false);
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Limpar aviso
            </button>
          </div>
        )}
      </section>

      {/* 2. QUEM SOMOS (HISTÓRIA DA BARBEARIA) */}
      <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <UserRound className="w-4 h-4 text-[#111215]" aria-hidden="true" />
              <h2 className="font-display text-base sm:text-lg font-bold text-[#111215]">
                Seção Quem Somos (História da Barbearia)
              </h2>
            </div>
            <p className="text-xs text-[#71717A] mt-0.5">
              Coloque sua foto, conte sua trajetória no Jardim Peri e deixe uma mensagem pessoal para os clientes.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={aboutEnabled}
            onClick={() => setAboutEnabled((prev) => !prev)}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap border transition-colors self-start sm:self-center cursor-pointer ${
              aboutEnabled
                ? 'bg-[#16A34A] text-white border-[#16A34A] hover:bg-[#15803D]'
                : 'bg-[#F4F5F7] text-[#52525B] border-[#E5E7EB] hover:text-[#111215]'
            }`}
          >
            {aboutEnabled ? (
              <>
                <Eye className="w-4 h-4" />
                Visível no site
              </>
            ) : (
              <>
                <EyeOff className="w-4 h-4" />
                Oculto no site
              </>
            )}
          </button>
        </div>

        <div className="space-y-4">
          <div className="space-y-2">
            <PhotoPickerField
              label="Sua foto ou foto da barbearia"
              value={aboutImageUrl}
              aspect="square"
              onChange={setAboutImageUrl}
            />
            {aboutImageUrl.trim().length > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setAboutImageUrl('')}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#52525B] hover:text-red-600 hover:bg-red-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remover foto (exibir só texto)
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="custom-about-title"
                className="block text-xs font-semibold text-[#111215] mb-1"
              >
                Título da seção e da aba
              </label>
              <input
                id="custom-about-title"
                type="text"
                maxLength={60}
                placeholder="Quem Somos"
                value={aboutTitle}
                onChange={(e) => setAboutTitle(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] focus:border-[#111215] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="custom-about-exp"
                className="block text-xs font-semibold text-[#111215] mb-1"
              >
                Destaque de experiência ou fundação{' '}
                <span className="font-normal text-[#71717A]">(opcional)</span>
              </label>
              <input
                id="custom-about-exp"
                type="text"
                maxLength={80}
                placeholder="Ex: Desde 2019 no Jardim Peri · Especialista em degradê"
                value={aboutExperienceHighlight}
                onChange={(e) => setAboutExperienceHighlight(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] focus:border-[#111215] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="custom-about-story"
                className="block text-xs font-semibold text-[#111215]"
              >
                Nossa história
              </label>
              <span className="text-[11px] font-mono tabular-nums text-[#71717A]">
                {aboutStory.length}/800
              </span>
            </div>
            <textarea
              id="custom-about-story"
              rows={4}
              maxLength={800}
              placeholder="Conte como começou a barbearia, sua trajetória no bairro e o cuidado em cada atendimento..."
              value={aboutStory}
              onChange={(e) => setAboutStory(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] focus:border-[#111215] focus:outline-none resize-y"
            />
            <p className="text-[11px] text-[#71717A] mt-1">
              Dica: aperte Enter para separar em parágrafos na página inicial.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="custom-about-quote"
                className="block text-xs font-semibold text-[#111215]"
              >
                Mensagem pessoal do barbeiro{' '}
                <span className="font-normal text-[#71717A]">(opcional)</span>
              </label>
              <span className="text-[11px] font-mono tabular-nums text-[#71717A]">
                {aboutQuote.length}/220
              </span>
            </div>
            <textarea
              id="custom-about-quote"
              rows={2}
              maxLength={220}
              placeholder="Ex: Aqui cada cliente sai satisfeito e se sente em casa."
              value={aboutQuote}
              onChange={(e) => setAboutQuote(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] focus:border-[#111215] focus:outline-none resize-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleRestoreAboutDefaults}
              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#52525B] hover:text-[#111215] hover:bg-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restaurar texto inicial
            </button>
          </div>
        </div>
      </section>

      {/* 3. SECTION TITLES & SUBTITLES */}
      <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <LayoutTemplate className="w-4 h-4 text-[#111215]" aria-hidden="true" />
              <h2 className="font-display text-base sm:text-lg font-bold text-[#111215]">
                Títulos e Descrições das Seções
              </h2>
            </div>
            <p className="text-xs text-[#71717A] mt-0.5">
              Altere como cada categoria de serviços e os planos mensais aparecem na vitrine.
            </p>
          </div>

          <button
            type="button"
            onClick={handleRestoreSectionDefaults}
            className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#52525B] hover:text-[#111215] hover:bg-[#F4F5F7] inline-flex items-center gap-1.5 self-start cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restaurar padrão
          </button>
        </div>

        <div className="space-y-4">
          {/* Cortes */}
          <div className="p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sec-cortes-title"
                className="block text-xs font-semibold text-[#111215] mb-1"
              >
                Seção 1 — Título (Cortes)
              </label>
              <input
                id="sec-cortes-title"
                type="text"
                maxLength={80}
                value={cortesTitle}
                onChange={(e) => setCortesTitle(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-sm text-[#111215]"
              />
            </div>
            <div>
              <label
                htmlFor="sec-cortes-sub"
                className="block text-xs font-semibold text-[#111215] mb-1"
              >
                Descrição curta
              </label>
              <input
                id="sec-cortes-sub"
                type="text"
                maxLength={160}
                value={cortesSubtitle}
                onChange={(e) => setCortesSubtitle(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-sm text-[#111215]"
              />
            </div>
          </div>

          {/* Adicionais */}
          <div className="p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sec-adicionais-title"
                className="block text-xs font-semibold text-[#111215] mb-1"
              >
                Seção 2 — Título (Barba e Adicionais)
              </label>
              <input
                id="sec-adicionais-title"
                type="text"
                maxLength={80}
                value={adicionaisTitle}
                onChange={(e) => setAdicionaisTitle(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-sm text-[#111215]"
              />
            </div>
            <div>
              <label
                htmlFor="sec-adicionais-sub"
                className="block text-xs font-semibold text-[#111215] mb-1"
              >
                Descrição curta
              </label>
              <input
                id="sec-adicionais-sub"
                type="text"
                maxLength={160}
                value={adicionaisSubtitle}
                onChange={(e) => setAdicionaisSubtitle(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-sm text-[#111215]"
              />
            </div>
          </div>

          {/* Tratamentos */}
          <div className="p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sec-tratamentos-title"
                className="block text-xs font-semibold text-[#111215] mb-1"
              >
                Seção 3 — Título (Tratamentos)
              </label>
              <input
                id="sec-tratamentos-title"
                type="text"
                maxLength={80}
                value={tratamentosTitle}
                onChange={(e) => setTratamentosTitle(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-sm text-[#111215]"
              />
            </div>
            <div>
              <label
                htmlFor="sec-tratamentos-sub"
                className="block text-xs font-semibold text-[#111215] mb-1"
              >
                Descrição curta
              </label>
              <input
                id="sec-tratamentos-sub"
                type="text"
                maxLength={160}
                value={tratamentosSubtitle}
                onChange={(e) => setTratamentosSubtitle(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-sm text-[#111215]"
              />
            </div>
          </div>

          {/* Planos Mensais */}
          <div className="p-3.5 rounded-xl bg-[#FAFAFB] border border-[#E5E7EB] grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sec-planos-title"
                className="block text-xs font-semibold text-[#111215] mb-1"
              >
                Seção 4 — Título (Planos Mensais)
              </label>
              <input
                id="sec-planos-title"
                type="text"
                maxLength={80}
                value={planosTitle}
                onChange={(e) => setPlanosTitle(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-sm text-[#111215]"
              />
            </div>
            <div>
              <label
                htmlFor="sec-planos-sub"
                className="block text-xs font-semibold text-[#111215] mb-1"
              >
                Descrição curta
              </label>
              <input
                id="sec-planos-sub"
                type="text"
                maxLength={160}
                value={planosSubtitle}
                onChange={(e) => setPlanosSubtitle(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#D4D4D8] bg-white text-sm text-[#111215]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 3. PAYMENT METHODS & SHOP POLICIES */}
      <section className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
        <div>
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#111215]" aria-hidden="true" />
            <h2 className="font-display text-base sm:text-lg font-bold text-[#111215]">
              Formas de Pagamento e Regras no Rodapé
            </h2>
          </div>
          <p className="text-xs text-[#71717A] mt-0.5">
            Aparecem no bloco de informações da barbearia. Deixe em branco se quiser ocultar algum item.
          </p>
        </div>

        <div className="space-y-3.5">
          <div>
            <label
              htmlFor="custom-payments"
              className="block text-xs font-semibold text-[#111215] mb-1"
            >
              Formas de pagamento aceitas
            </label>
            <input
              id="custom-payments"
              type="text"
              maxLength={160}
              placeholder="Ex: Pix, Cartão de Crédito/Débito e Dinheiro"
              value={paymentMethods}
              onChange={(e) => setPaymentMethods(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] focus:border-[#111215] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="custom-policies"
              className="block text-xs font-semibold text-[#111215] mb-1"
            >
              Regras e orientações da barbearia
            </label>
            <textarea
              id="custom-policies"
              rows={2}
              maxLength={240}
              placeholder="Ex: Tolerância de 10 min de atraso · Avisos de cancelamento pelo WhatsApp."
              value={shopPolicies}
              onChange={(e) => setShopPolicies(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D4D4D8] text-sm text-[#111215] focus:border-[#111215] focus:outline-none resize-none"
            />
          </div>
        </div>
      </section>

      {errorMsg && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* SAVE CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <p className="text-xs text-[#71717A]">
          Dica: para colocar preço riscado (De R$ 45 por R$ 40) em um corte específico, edite o corte na aba{' '}
          <span className="font-semibold text-[#111215]">Serviços & Planos</span>.
        </p>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveAll()}
          className="min-h-[48px] px-6 py-3 rounded-xl bg-[#111215] text-white text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-[#27272A] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {saving ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Publicando...
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              Salvar personalização do site
            </>
          )}
        </button>
      </div>
    </div>
  );
}
