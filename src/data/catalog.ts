export type ServiceCategoryId = 'cortes' | 'adicionais' | 'tratamentos';

export interface BarbershopService {
  id: string;
  categoryId: ServiceCategoryId;
  name: string;
  description: string;
  includedNote?: string;
  priceReais: number;
  durationMin: number;
  imageUrl: string;
  galleryImages: string[];
  featured?: boolean;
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
}

export interface ServiceCategory {
  id: ServiceCategoryId;
  title: string;
  subtitle: string;
}

export const SHOP_INFO = {
  brandName: 'Barbearia Maicon Douglas',
  shortName: 'Maicon Douglas',
  barberName: 'Maicon Douglas',
  tagline: 'Especialista em degradê e cortes na navalha',
  welcomeText: 'Seja bem-vindo à Barbearia Maicon Douglas! Agende seu horário abaixo.',
  address: 'Gervásio Leite Rebelo, 1316 - Jardim Peri, São Paulo - SP, 02675-050',
  addressShort: 'Gervásio Leite Rebelo, 1316 - Jardim Peri, São Paulo - SP',
  mapsDirectUrl: 'https://maps.app.goo.gl/5LjtHod1E314ZAHw9',
  whatsappNumber: '5511964365216',
  whatsappDisplay: '(11) 96436-5216',
  instagramHandle: '@maicondouglas092',
  instagramUrl: 'https://www.instagram.com/maicondouglas092?knvt=ZDNlZDc0MzIxNw==',
  logoImage: '/assets/aistudio/image_e0fe84d5.png',
  headerBgImage: '/assets/aistudio/foto7_47ff6b70.jpeg',
  bootstrappedAdminEmail: 'chrisawsamz2026@gmail.com',
} as const;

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

export const SERVICES: BarbershopService[] = [
  // Cortes de Cabelo e Combos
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
  },

  // Barba e Adicionais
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
  },

  // Alisamento & Botox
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
  },
];

export const MONTHLY_PLANS: MonthlyPlan[] = [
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
  },
];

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
