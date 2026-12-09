export type ServiceCategoryId = 'cortes' | 'adicionais' | 'tratamentos';

export interface BarbershopService {
  id: string;
  categoryId: ServiceCategoryId;
  name: string;
  description: string;
  includedNote?: string;
  priceReais: number;
  originalPriceReais?: number;
  promoLabel?: string;
  durationMin: number;
  imageUrl: string;
  galleryImages: string[];
  featured?: boolean;
  active: boolean;
  sortOrder: number;
}

export interface MonthlyPlan {
  id: string;
  name: string;
  subtitle: string;
  priceReais: number;
  billingCycle: string;
  description: string;
  features: string[];
  featured?: boolean;
  active: boolean;
  sortOrder: number;
}

export interface ServiceCategory {
  id: ServiceCategoryId;
  title: string;
  subtitle: string;
}

export interface ShopProfileData {
  brandName: string;
  barberName: string;
  tagline: string;
  welcomeText: string;
  address: string;
  addressShort: string;
  mapsDirectUrl: string;
  whatsappNumber: string;
  whatsappDisplay: string;
  instagramHandle: string;
  instagramUrl: string;
  logoImage: string;
  headerBgImage: string;
  paymentMethods: string;
  shopPolicies: string;
  cortesTitle: string;
  cortesSubtitle: string;
  adicionaisTitle: string;
  adicionaisSubtitle: string;
  tratamentosTitle: string;
  tratamentosSubtitle: string;
  planosTitle: string;
  planosSubtitle: string;
  aboutEnabled: boolean;
  aboutTitle: string;
  aboutExperienceHighlight: string;
  aboutStory: string;
  aboutQuote: string;
  aboutImageUrl: string;
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'chrisawsamz2026@gmail.com';

export const TRUSTED_ADMIN_EMAILS: { email: string; name: string }[] = [
  { email: 'chrisawsamz2026@gmail.com', name: 'Proprietário Principal' },
  { email: 'maiconfilhosamor@gmail.com', name: 'Maicon Douglas' },
];

export function isTrustedBootstrappedAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return TRUSTED_ADMIN_EMAILS.some((entry) => entry.email.toLowerCase() === normalized);
}

export const DEFAULT_SHOP_PROFILE: ShopProfileData = {
  brandName: 'Barbearia Maicon Douglas',
  barberName: 'Maicon Douglas',
  tagline: 'Especialista em degradê e cortes na navalha',
  welcomeText: 'Seja bem-vindo à Barbearia Maicon Douglas! Agende seu horário abaixo.',
  address: 'Gervásio Leite Rebelo, 1316 - Jardim Peri, São Paulo - SP, 02675-050',
  addressShort: 'Gervásio Leite Rebelo, 1316 - Jardim Peri, São Paulo - SP',
  mapsDirectUrl: 'https://maps.app.goo.gl/5LjtHod1E314ZAHw9',
  whatsappNumber: '5511965981201',
  whatsappDisplay: '(11) 96598-1201',
  instagramHandle: '@maicondouglas092',
  instagramUrl: 'https://www.instagram.com/maicondouglas092?knvt=ZDNlZDc0MzIxNw==',
  logoImage: '/assets/aistudio/image_e0fe84d5.png',
  headerBgImage: '/assets/aistudio/foto7_47ff6b70.jpeg',
  paymentMethods: 'Pix, Cartão de Crédito/Débito e Dinheiro',
  shopPolicies:
    'Tolerância de 10 min de atraso · Em caso de imprevisto, avise pelo WhatsApp.',
  cortesTitle: 'Cortes de Cabelo e Combos',
  cortesSubtitle: 'Acabamento (pezinho) e sobrancelha já inclusos em todos os cortes',
  adicionaisTitle: 'Barba e Adicionais',
  adicionaisSubtitle: 'Complete seu visual com barba na navalha, pigmentação ou penteado',
  tratamentosTitle: 'Alisamento & Botox Capilar',
  tratamentosSubtitle: 'Redução de volume, controle de frizz e hidratação profunda',
  planosTitle: 'Planos Mensais Ilimitados',
  planosSubtitle: 'Mantenha o degradê sempre alinhado o mês inteiro com economia',
  aboutEnabled: true,
  aboutTitle: 'Quem Somos',
  aboutExperienceHighlight: 'Jardim Peri, São Paulo · Especialista em degradê e navalha',
  aboutStory:
    'A Barbearia Maicon Douglas nasceu no coração do Jardim Peri com um propósito simples: oferecer um corte bem feito, pontualidade e um ambiente de respeito onde cada cliente sai com a autoestima renovada.\n\nCada detalhe — do degradê limpo ao alinhamento na navalha e acabamento da sobrancelha — é feito com calma, atenção e dedicação para entregar sempre o melhor resultado.',
  aboutQuote:
    'Mais do que um corte de cabelo, meu compromisso é receber você bem e fazer cada atendimento valer a pena.',
  aboutImageUrl: '/assets/aistudio/foto7_47ff6b70.jpeg',
};

export const BUILT_IN_GALLERY_PHOTOS: { label: string; url: string }[] = [
  { label: 'Degradê Alto (Esquerda)', url: '/assets/aistudio/foto1_47aa8cee.jpeg' },
  { label: 'Skin Fade & Topete', url: '/assets/aistudio/foto2_9e301c90.jpeg' },
  { label: 'Corte + Barba (Direita)', url: '/assets/aistudio/foto3_781c311a.jpeg' },
  { label: 'Corte + Barba (Esquerda)', url: '/assets/aistudio/foto4_9ead8cb2.jpeg' },
  { label: 'Freestyle Geométrico', url: '/assets/aistudio/foto5_e25e48c8.jpeg' },
  { label: 'Freestyle Traços Lateral', url: '/assets/aistudio/foto6_e95c2a84.jpeg' },
  { label: 'Maicon Douglas Modelando', url: '/assets/aistudio/foto7_47ff6b70.jpeg' },
  { label: 'Logo Oficial Maicon Douglas', url: '/assets/aistudio/image_e0fe84d5.png' },
];

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  {
    id: 'cortes',
    title: 'Cortes de Cabelo e Combos',
    subtitle: 'Acabamento (pezinho) e sobrancelha já inclusos em todos os cortes',
  },
  {
    id: 'adicionais',
    title: 'Barba e Adicionais',
    subtitle: 'Complete seu visual com barba na navalha, pigmentação ou penteado',
  },
  {
    id: 'tratamentos',
    title: 'Alisamento & Botox Capilar',
    subtitle: 'Redução de volume, controle de frizz e hidratação profunda',
  },
];

export function getResolvedCategoryMeta(
  categoryId: ServiceCategoryId,
  profile: ShopProfileData
): { title: string; subtitle: string } {
  if (categoryId === 'cortes') {
    return {
      title: profile.cortesTitle?.trim() || DEFAULT_SHOP_PROFILE.cortesTitle,
      subtitle: profile.cortesSubtitle?.trim() || DEFAULT_SHOP_PROFILE.cortesSubtitle,
    };
  }
  if (categoryId === 'adicionais') {
    return {
      title: profile.adicionaisTitle?.trim() || DEFAULT_SHOP_PROFILE.adicionaisTitle,
      subtitle: profile.adicionaisSubtitle?.trim() || DEFAULT_SHOP_PROFILE.adicionaisSubtitle,
    };
  }
  return {
    title: profile.tratamentosTitle?.trim() || DEFAULT_SHOP_PROFILE.tratamentosTitle,
    subtitle: profile.tratamentosSubtitle?.trim() || DEFAULT_SHOP_PROFILE.tratamentosSubtitle,
  };
}

export function getResolvedPlansMeta(profile: ShopProfileData): {
  title: string;
  subtitle: string;
} {
  return {
    title: profile.planosTitle?.trim() || DEFAULT_SHOP_PROFILE.planosTitle,
    subtitle: profile.planosSubtitle?.trim() || DEFAULT_SHOP_PROFILE.planosSubtitle,
  };
}

export const DEFAULT_SERVICES: BarbershopService[] = [
  {
    id: 'corte-masculino',
    categoryId: 'cortes',
    name: 'Corte Masculino',
    description:
      'Corte sob medida na tesoura, máquina ou navalha — degradê ou social com acabamento limpo.',
    includedNote: 'Acabamento (pezinho) e sobrancelha já inclusos no corte.',
    priceReais: 40,
    durationMin: 45,
    imageUrl: '/assets/aistudio/foto1_47aa8cee.jpeg',
    galleryImages: [
      '/assets/aistudio/foto1_47aa8cee.jpeg',
      '/assets/aistudio/foto2_9e301c90.jpeg',
    ],
    featured: true,
    active: true,
    sortOrder: 1,
  },
  {
    id: 'corte-freestyle',
    categoryId: 'cortes',
    name: 'Corte + Freestyle',
    description:
      'Degradê limpo combinado com risco lateral ou desenho freestyle artístico personalizado na navalha.',
    includedNote: 'Acabamento (pezinho) e sobrancelha já inclusos no corte.',
    priceReais: 50,
    durationMin: 50,
    imageUrl: '/assets/aistudio/foto5_e25e48c8.jpeg',
    galleryImages: [
      '/assets/aistudio/foto5_e25e48c8.jpeg',
      '/assets/aistudio/foto6_e95c2a84.jpeg',
    ],
    active: true,
    sortOrder: 2,
  },
  {
    id: 'corte-barba',
    categoryId: 'cortes',
    name: 'Corte + Barba',
    description:
      'Corte masculino completo aliado ao alinhamento e desenho da barba na navalha com visual harmônico.',
    includedNote: 'Acabamento (pezinho) e sobrancelha já inclusos no corte.',
    priceReais: 65,
    durationMin: 70,
    imageUrl: '/assets/aistudio/foto3_781c311a.jpeg',
    galleryImages: [
      '/assets/aistudio/foto3_781c311a.jpeg',
      '/assets/aistudio/foto4_9ead8cb2.jpeg',
    ],
    featured: true,
    active: true,
    sortOrder: 3,
  },
  {
    id: 'corte-penteado',
    categoryId: 'cortes',
    name: 'Corte + Penteado',
    description:
      'Corte masculino com escovação direcionada, modelagem estruturada de topete e finalização duradoura.',
    includedNote: 'Acabamento (pezinho) e sobrancelha já inclusos no corte.',
    priceReais: 75,
    durationMin: 70,
    imageUrl: '/assets/aistudio/foto7_47ff6b70.jpeg',
    galleryImages: [
      '/assets/aistudio/foto7_47ff6b70.jpeg',
      '/assets/aistudio/foto2_9e301c90.jpeg',
    ],
    active: true,
    sortOrder: 4,
  },
  {
    id: 'barba-e-bigode',
    categoryId: 'adicionais',
    name: 'Barba e Bigode',
    description:
      'Aparagem e alinhamento preciso de barba e bigode na máquina e navalha para manter o visual limpo.',
    priceReais: 10,
    durationMin: 20,
    imageUrl: '/assets/aistudio/foto3_781c311a.jpeg',
    galleryImages: ['/assets/aistudio/foto3_781c311a.jpeg'],
    active: true,
    sortOrder: 5,
  },
  {
    id: 'barba-preenchida',
    categoryId: 'adicionais',
    name: 'Barba Preenchida',
    description:
      'Desenho e modelagem estratégica para destacar o volume da barba com linhas simétricas e definidas.',
    priceReais: 10,
    durationMin: 25,
    imageUrl: '/assets/aistudio/foto4_9ead8cb2.jpeg',
    galleryImages: ['/assets/aistudio/foto4_9ead8cb2.jpeg'],
    active: true,
    sortOrder: 6,
  },
  {
    id: 'barboterapia',
    categoryId: 'adicionais',
    name: 'Barboterapia',
    description:
      'Cuidado completo com toalha quente, espuma hidratante, relaxamento facial e finalização com balm e óleo.',
    priceReais: 15,
    durationMin: 30,
    imageUrl: '/assets/aistudio/foto4_9ead8cb2.jpeg',
    galleryImages: [
      '/assets/aistudio/foto4_9ead8cb2.jpeg',
      '/assets/aistudio/foto3_781c311a.jpeg',
    ],
    active: true,
    sortOrder: 7,
  },
  {
    id: 'pigmentacao',
    categoryId: 'adicionais',
    name: 'Pigmentação',
    description:
      'Realce natural para disfarçar falhas e valorizar os contornos do corte ou da barba.',
    priceReais: 5,
    durationMin: 15,
    imageUrl: '/assets/aistudio/foto6_e95c2a84.jpeg',
    galleryImages: ['/assets/aistudio/foto6_e95c2a84.jpeg'],
    active: true,
    sortOrder: 8,
  },
  {
    id: 'penteado-opcional',
    categoryId: 'adicionais',
    name: 'Penteado (Opcional)',
    description:
      'Escovação, modelagem e finalização com pomada ou fixador para deixar o topete estruturado.',
    priceReais: 35,
    durationMin: 25,
    imageUrl: '/assets/aistudio/foto7_47ff6b70.jpeg',
    galleryImages: ['/assets/aistudio/foto7_47ff6b70.jpeg'],
    active: true,
    sortOrder: 9,
  },
  {
    id: 'alisamento',
    categoryId: 'tratamentos',
    name: 'Alisamento',
    description:
      'Alinhamento dos fios para reduzir o volume excessivo, facilitar o penteado diário e assentar o corte.',
    priceReais: 15,
    durationMin: 30,
    imageUrl: '/assets/aistudio/foto2_9e301c90.jpeg',
    galleryImages: ['/assets/aistudio/foto2_9e301c90.jpeg'],
    active: true,
    sortOrder: 10,
  },
  {
    id: 'botox-capilar',
    categoryId: 'tratamentos',
    name: 'Botox Capilar',
    description:
      'Tratamento reconstrutor que reduz o frizz, devolve brilho, maciez e deixa o cabelo disciplinado.',
    priceReais: 20,
    durationMin: 35,
    imageUrl: '/assets/aistudio/foto1_47aa8cee.jpeg',
    galleryImages: ['/assets/aistudio/foto1_47aa8cee.jpeg'],
    active: true,
    sortOrder: 11,
  },
];

export const DEFAULT_MONTHLY_PLANS: MonthlyPlan[] = [
  {
    id: 'plano-basico',
    name: 'Plano Básico Mensal',
    subtitle: 'Apenas Corte',
    priceReais: 90,
    billingCycle: '/mês',
    description: 'Ideal para quem gosta de manter o degradê sempre alinhado o mês inteiro.',
    features: [
      'Corte masculino quantas vezes quiser no mês',
      'Acabamento (pezinho) e sobrancelha inclusos',
      'Agendamento prioritário pelo WhatsApp',
    ],
    featured: false,
    active: true,
    sortOrder: 1,
  },
  {
    id: 'plano-premium',
    name: 'Plano Premium Mensal',
    subtitle: 'Cabelo + Barba',
    priceReais: 129,
    billingCycle: '/mês',
    description: 'Pacote completo para estar com cabelo e barba impecáveis todas as semanas.',
    featured: true,
    features: [
      'Cabelo e barba quantas vezes quiser no mês',
      'Acabamento (pezinho) e sobrancelha inclusos',
      'Agendamento prioritário pelo WhatsApp',
    ],
    active: true,
    sortOrder: 2,
  },
];

export function isSafeMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.length <= 500) {
    if (/^https:\/\//i.test(trimmed)) return true;
    if (/^\/(assets|uploads)\/[a-zA-Z0-9_./\-]+$/.test(trimmed)) return true;
  }
  if (
    trimmed.length > 30 &&
    trimmed.length <= 350_000 &&
    /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  ) {
    return true;
  }
  return false;
}

export function isSafeExternalUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 500) return false;
  return /^https:\/\//i.test(trimmed);
}

export function slugifyId(name: string, prefix: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}-${slug || 'item'}-${rand}`;
}

export function formatCurrency(reais: number): string {
  return `R$ ${reais.toFixed(2).replace('.', ',')}`;
}

export function formatCurrencyCompact(reais: number): string {
  return Number.isInteger(reais) ? `R$ ${reais}` : formatCurrency(reais);
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}min`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hours}h` : `${hours}h ${rem}min`;
}
