import type { GuessItem, LogoMaskMode } from './guessData';

export const CSV_BRANDS_PATH = '/assets/aistudio/brands_by_category_df728969.csv';

export type BrandCsvCategoryId =
  | 'brand-tech'
  | 'brand-cars'
  | 'brand-food'
  | 'brand-social'
  | 'brand-fashion'
  | 'brand-movies'
  | 'brand-gaming'
  | 'brand-finance'
  | 'brand-drinks'
  | 'brand-travel'
  | 'brand-retail'
  | 'brand-media';

export interface CsvBrandEntry {
  id: string;
  categoryNumber: number;
  categoryId: BrandCsvCategoryId;
  category: string;
  subcategory: string;
  brand: string;
}

export interface BrandCategoryDefinition {
  id: BrandCsvCategoryId;
  categoryNumber: number;
  title: string;
  shortTitle: string;
  subtitle: string;
  emoji: string;
  accentFrom: string;
  accentTo: string;
  tall?: boolean;
  countLabel: string;
}

export const BRAND_CSV_CATEGORIES: BrandCategoryDefinition[] = [
  {
    id: 'brand-tech',
    categoryNumber: 1,
    title: 'Tech & Gadgets',
    shortTitle: 'Tech & Gadgets',
    subtitle: 'Phones, laptops, cloud, AI & audio',
    emoji: '📱',
    accentFrom: '#0284C7',
    accentTo: '#6366F1',
    tall: true,
    countLabel: '44 brands',
  },
  {
    id: 'brand-cars',
    categoryNumber: 2,
    title: 'Car Brands',
    shortTitle: 'Cars',
    subtitle: 'Everyday, luxury, EV & trucks',
    emoji: '🏎️',
    accentFrom: '#334155',
    accentTo: '#DC2626',
    countLabel: '34 brands',
  },
  {
    id: 'brand-food',
    categoryNumber: 3,
    title: 'Food & Restaurants',
    shortTitle: 'Food',
    subtitle: 'Global fast food & Kenyan favorites',
    emoji: '🍔',
    accentFrom: '#EA580C',
    accentTo: '#F59E0B',
    tall: true,
    countLabel: '28 brands',
  },
  {
    id: 'brand-social',
    categoryNumber: 4,
    title: 'Social Media & Apps',
    shortTitle: 'Social & Apps',
    subtitle: 'Messaging, feeds & daily utility apps',
    emoji: '💬',
    accentFrom: '#7C3AED',
    accentTo: '#EC4899',
    countLabel: '25 brands',
  },
  {
    id: 'brand-fashion',
    categoryNumber: 5,
    title: 'Fashion & Clothing',
    shortTitle: 'Fashion',
    subtitle: 'Sportswear, luxury & everyday wear',
    emoji: '👟',
    accentFrom: '#BE185D',
    accentTo: '#7C3AED',
    tall: true,
    countLabel: '31 brands',
  },
  {
    id: 'brand-movies',
    categoryNumber: 6,
    title: 'Movies & Entertainment',
    shortTitle: 'Movies & TV',
    subtitle: 'Streaming, studios & animation',
    emoji: '🎬',
    accentFrom: '#991B1B',
    accentTo: '#F59E0B',
    countLabel: '24 brands',
  },
  {
    id: 'brand-gaming',
    categoryNumber: 7,
    title: 'Gaming Brands',
    shortTitle: 'Gaming',
    subtitle: 'Consoles, hit games & publishers',
    emoji: '🎮',
    accentFrom: '#6D28D9',
    accentTo: '#EC4899',
    tall: true,
    countLabel: '26 brands',
  },
  {
    id: 'brand-finance',
    categoryNumber: 8,
    title: 'Banks & Finance',
    shortTitle: 'Banks & Pay',
    subtitle: 'Kenyan banks, fintech & global cards',
    emoji: '🏦',
    accentFrom: '#047857',
    accentTo: '#0284C7',
    countLabel: '29 brands',
  },
  {
    id: 'brand-drinks',
    categoryNumber: 9,
    title: 'Drinks & Beverages',
    shortTitle: 'Drinks',
    subtitle: 'Sodas, energy, juice, coffee & tea',
    emoji: '🥤',
    accentFrom: '#DC2626',
    accentTo: '#F97316',
    tall: true,
    countLabel: '34 brands',
  },
  {
    id: 'brand-travel',
    categoryNumber: 10,
    title: 'Airlines & Travel',
    shortTitle: 'Airlines',
    subtitle: 'African & global airlines & booking',
    emoji: '✈️',
    accentFrom: '#0369A1',
    accentTo: '#14B8A6',
    countLabel: '28 brands',
  },
  {
    id: 'brand-retail',
    categoryNumber: 11,
    title: 'Shopping & Retail',
    shortTitle: 'Shopping',
    subtitle: 'Supermarkets, marketplaces & retail',
    emoji: '🛍️',
    accentFrom: '#D97706',
    accentTo: '#DB2777',
    tall: true,
    countLabel: '26 brands',
  },
  {
    id: 'brand-media',
    categoryNumber: 12,
    title: 'Music & Media',
    shortTitle: 'Music & TV',
    subtitle: 'Audio apps, labels, video & news',
    emoji: '🎧',
    accentFrom: '#4F46E5',
    accentTo: '#06B6D4',
    countLabel: '35 brands',
  },
];

const CATEGORY_NUM_TO_ID: Record<number, BrandCsvCategoryId> = {
  1: 'brand-tech',
  2: 'brand-cars',
  3: 'brand-food',
  4: 'brand-social',
  5: 'brand-fashion',
  6: 'brand-movies',
  7: 'brand-gaming',
  8: 'brand-finance',
  9: 'brand-drinks',
  10: 'brand-travel',
  11: 'brand-retail',
  12: 'brand-media',
};

export function isBrandCsvCategoryId(id: string): id is BrandCsvCategoryId {
  return BRAND_CSV_CATEGORIES.some((c) => c.id === id);
}

interface BrandLookupSpec {
  source: 'simpleicon' | 'wikipedia';
  slug?: string;
  wikiTitle?: string;
  /** Tailored mask to hide printed brand name/wordmark/letters while guessing */
  maskMode?: LogoMaskMode;
  aliases?: string[];
  displayAnswer?: string;
}

/**
 * Carefully verified logo mapping:
 * - Only verified 200-OK Simple Icons slugs are used with source: 'simpleicon'.
 * - Kenyan/regional brands and rich emblem/crest marks use explicit Wikipedia article titles.
 * - Every wordmark, lettermark, or text-bearing badge gets a tailored maskMode so printed names stay hidden.
 */
const BRAND_SPECS: Record<string, BrandLookupSpec> = {
  // 1. Technology & Gadgets
  apple: { source: 'simpleicon', slug: 'apple', maskMode: 'none' },
  samsung: { source: 'simpleicon', slug: 'samsung', maskMode: 'wordmark-blur' },
  'google (pixel)': { source: 'simpleicon', slug: 'google', maskMode: 'none', displayAnswer: 'Google Pixel', aliases: ['google', 'pixel'] },
  tecno: { source: 'wikipedia', wikiTitle: 'Tecno Mobile', maskMode: 'wordmark-blur', aliases: ['tecno mobile'] },
  infinix: { source: 'wikipedia', wikiTitle: 'Infinix Mobile', maskMode: 'wordmark-blur', aliases: ['infinix mobile'] },
  xiaomi: { source: 'simpleicon', slug: 'xiaomi', maskMode: 'wordmark-blur', aliases: ['mi', 'redmi'] },
  oppo: { source: 'simpleicon', slug: 'oppo', maskMode: 'wordmark-blur' },
  vivo: { source: 'simpleicon', slug: 'vivo', maskMode: 'wordmark-blur' },
  huawei: { source: 'simpleicon', slug: 'huawei', maskMode: 'none' },
  nokia: { source: 'simpleicon', slug: 'nokia', maskMode: 'wordmark-blur' },
  oneplus: { source: 'simpleicon', slug: 'oneplus', maskMode: 'center-band' },
  itel: { source: 'wikipedia', wikiTitle: 'Itel Mobile', maskMode: 'wordmark-blur', aliases: ['itel mobile'] },
  realme: { source: 'wikipedia', wikiTitle: 'Realme', maskMode: 'wordmark-blur' },
  motorola: { source: 'simpleicon', slug: 'motorola', maskMode: 'none', aliases: ['moto'] },
  hp: { source: 'simpleicon', slug: 'hp', maskMode: 'wordmark-blur', aliases: ['hewlett packard'] },
  dell: { source: 'simpleicon', slug: 'dell', maskMode: 'wordmark-blur' },
  lenovo: { source: 'simpleicon', slug: 'lenovo', maskMode: 'wordmark-blur' },
  'apple (mac)': { source: 'simpleicon', slug: 'apple', maskMode: 'none', displayAnswer: 'Apple Mac', aliases: ['mac', 'macbook', 'apple'] },
  asus: { source: 'simpleicon', slug: 'asus', maskMode: 'wordmark-blur' },
  acer: { source: 'simpleicon', slug: 'acer', maskMode: 'wordmark-blur' },
  'microsoft (surface)': { source: 'wikipedia', wikiTitle: 'Microsoft', maskMode: 'none', displayAnswer: 'Microsoft Surface', aliases: ['microsoft', 'surface'] },
  intel: { source: 'simpleicon', slug: 'intel', maskMode: 'wordmark-blur' },
  amd: { source: 'simpleicon', slug: 'amd', maskMode: 'wordmark-blur' },
  nvidia: { source: 'simpleicon', slug: 'nvidia', maskMode: 'none' },
  cisco: { source: 'simpleicon', slug: 'cisco', maskMode: 'bottom-band' },
  sony: { source: 'simpleicon', slug: 'sony', maskMode: 'wordmark-blur' },
  lg: { source: 'simpleicon', slug: 'lg', maskMode: 'center-band' },
  google: { source: 'simpleicon', slug: 'google', maskMode: 'none' },
  microsoft: { source: 'wikipedia', wikiTitle: 'Microsoft', maskMode: 'bottom-band' },
  oracle: { source: 'wikipedia', wikiTitle: 'Oracle Corporation', maskMode: 'wordmark-blur' },
  adobe: { source: 'wikipedia', wikiTitle: 'Adobe Inc.', maskMode: 'bottom-band' },
  openai: { source: 'wikipedia', wikiTitle: 'OpenAI', maskMode: 'none' },
  meta: { source: 'simpleicon', slug: 'meta', maskMode: 'none' },
  'amazon (aws)': { source: 'wikipedia', wikiTitle: 'Amazon Web Services', maskMode: 'top-band', displayAnswer: 'AWS', aliases: ['amazon aws', 'amazon'] },
  ibm: { source: 'wikipedia', wikiTitle: 'IBM', maskMode: 'wordmark-blur' },
  salesforce: { source: 'wikipedia', wikiTitle: 'Salesforce', maskMode: 'wordmark-blur' },
  jbl: { source: 'simpleicon', slug: 'jbl', maskMode: 'wordmark-blur' },
  bose: { source: 'simpleicon', slug: 'bose', maskMode: 'wordmark-blur' },
  garmin: { source: 'simpleicon', slug: 'garmin', maskMode: 'bottom-band' },
  logitech: { source: 'wikipedia', wikiTitle: 'Logitech', maskMode: 'wordmark-blur' },
  anker: { source: 'wikipedia', wikiTitle: 'Anker Innovations', maskMode: 'wordmark-blur' },
  oraimo: { source: 'wikipedia', wikiTitle: 'Oraimo', maskMode: 'wordmark-blur' },
  dji: { source: 'simpleicon', slug: 'dji', maskMode: 'wordmark-blur' },
  gopro: { source: 'wikipedia', wikiTitle: 'GoPro', maskMode: 'wordmark-blur' },

  // 2. Car Brands
  toyota: { source: 'simpleicon', slug: 'toyota', maskMode: 'none' },
  nissan: { source: 'simpleicon', slug: 'nissan', maskMode: 'center-band' },
  honda: { source: 'simpleicon', slug: 'honda', maskMode: 'none' },
  subaru: { source: 'simpleicon', slug: 'subaru', maskMode: 'none' },
  mazda: { source: 'simpleicon', slug: 'mazda', maskMode: 'none' },
  mitsubishi: { source: 'simpleicon', slug: 'mitsubishi', maskMode: 'none' },
  suzuki: { source: 'simpleicon', slug: 'suzuki', maskMode: 'none' },
  isuzu: { source: 'wikipedia', wikiTitle: 'Isuzu', maskMode: 'wordmark-blur' },
  daihatsu: { source: 'wikipedia', wikiTitle: 'Daihatsu', maskMode: 'none' },
  bmw: { source: 'simpleicon', slug: 'bmw', maskMode: 'crest-ring' },
  'mercedes-benz': { source: 'wikipedia', wikiTitle: 'Mercedes-Benz', maskMode: 'none', aliases: ['mercedes', 'benz'] },
  audi: { source: 'simpleicon', slug: 'audi', maskMode: 'none' },
  'volkswagen (vw)': { source: 'simpleicon', slug: 'volkswagen', maskMode: 'none', displayAnswer: 'Volkswagen', aliases: ['vw', 'volkswagen'] },
  porsche: { source: 'simpleicon', slug: 'porsche', maskMode: 'top-band' },
  'land rover': { source: 'wikipedia', wikiTitle: 'Land Rover', maskMode: 'wordmark-blur', aliases: ['range rover'] },
  volvo: { source: 'simpleicon', slug: 'volvo', maskMode: 'center-band' },
  peugeot: { source: 'simpleicon', slug: 'peugeot', maskMode: 'top-band' },
  jaguar: { source: 'wikipedia', wikiTitle: 'Jaguar Cars', maskMode: 'bottom-band' },
  'mini cooper': { source: 'simpleicon', slug: 'mini', maskMode: 'center-band', aliases: ['mini'] },
  lexus: { source: 'wikipedia', wikiTitle: 'Lexus', maskMode: 'none' },
  tesla: { source: 'simpleicon', slug: 'tesla', maskMode: 'none' },
  byd: { source: 'wikipedia', wikiTitle: 'BYD Auto', maskMode: 'wordmark-blur' },
  rivian: { source: 'wikipedia', wikiTitle: 'Rivian', maskMode: 'none' },
  hyundai: { source: 'simpleicon', slug: 'hyundai', maskMode: 'none' },
  kia: { source: 'simpleicon', slug: 'kia', maskMode: 'wordmark-blur' },
  ford: { source: 'simpleicon', slug: 'ford', maskMode: 'wordmark-blur' },
  chevrolet: { source: 'simpleicon', slug: 'chevrolet', maskMode: 'none', aliases: ['chevy'] },
  jeep: { source: 'simpleicon', slug: 'jeep', maskMode: 'wordmark-blur' },
  mg: { source: 'simpleicon', slug: 'mg', maskMode: 'wordmark-blur' },
  scania: { source: 'simpleicon', slug: 'scania', maskMode: 'top-band' },
  tata: { source: 'simpleicon', slug: 'tata', maskMode: 'none' },
  hino: { source: 'wikipedia', wikiTitle: 'Hino Motors', maskMode: 'none' },
  fuso: { source: 'wikipedia', wikiTitle: 'Mitsubishi Fuso Truck and Bus Corporation', maskMode: 'wordmark-blur' },
  'mercedes-benz trucks': { source: 'wikipedia', wikiTitle: 'Mercedes-Benz Group', maskMode: 'bottom-band', aliases: ['mercedes'] },

  // 3. Food & Restaurants
  kfc: { source: 'simpleicon', slug: 'kfc', maskMode: 'wordmark-blur', aliases: ['kentucky fried chicken'] },
  "mcdonald's": { source: 'simpleicon', slug: 'mcdonalds', maskMode: 'none', aliases: ['mcdonalds', 'maccas'] },
  'burger king': { source: 'simpleicon', slug: 'burgerking', maskMode: 'wordmark-blur', aliases: ['bk'] },
  subway: { source: 'wikipedia', wikiTitle: 'Subway (restaurant)', maskMode: 'wordmark-blur' },
  'pizza hut': { source: 'wikipedia', wikiTitle: 'Pizza Hut', maskMode: 'bottom-band' },
  "domino's": { source: 'wikipedia', wikiTitle: "Domino's Pizza", maskMode: 'bottom-band', aliases: ['dominos'] },
  starbucks: { source: 'simpleicon', slug: 'starbucks', maskMode: 'none' },
  'taco bell': { source: 'simpleicon', slug: 'tacobell', maskMode: 'none' },
  popeyes: { source: 'wikipedia', wikiTitle: 'Popeyes', maskMode: 'wordmark-blur' },
  "wendy's": { source: 'wikipedia', wikiTitle: "Wendy's", maskMode: 'bottom-band', aliases: ['wendys'] },
  'java house': { source: 'wikipedia', wikiTitle: 'Java House', maskMode: 'crest-ring' },
  'chicken inn': { source: 'wikipedia', wikiTitle: 'Chicken Inn (fast food)', maskMode: 'wordmark-blur' },
  'pizza inn': { source: 'wikipedia', wikiTitle: 'Pizza Inn', maskMode: 'wordmark-blur' },
  'creamy inn': { source: 'wikipedia', wikiTitle: 'Simbisa Brands', maskMode: 'wordmark-blur' },
  "galito's": { source: 'wikipedia', wikiTitle: "Galito's", maskMode: 'wordmark-blur', aliases: ['galitos'] },
  'big square': { source: 'wikipedia', wikiTitle: 'Big Square', maskMode: 'wordmark-blur' },
  artcaffé: { source: 'wikipedia', wikiTitle: 'Artcaffé', maskMode: 'wordmark-blur', aliases: ['artcaffe'] },
  steers: { source: 'wikipedia', wikiTitle: 'Steers (restaurant)', maskMode: 'bottom-band' },
  'debonairs pizza': { source: 'wikipedia', wikiTitle: 'Debonairs Pizza', maskMode: 'bottom-band', aliases: ['debonairs'] },
  'chicken cottage': { source: 'wikipedia', wikiTitle: 'Chicken Cottage', maskMode: 'bottom-band' },
  'sonford fish & chips': { source: 'wikipedia', wikiTitle: 'Fish and chips', maskMode: 'wordmark-blur', aliases: ['sonford'] },
  "cj's (cafe javas)": { source: 'wikipedia', wikiTitle: 'Café Javas', maskMode: 'wordmark-blur', displayAnswer: "CJ's (Cafe Javas)", aliases: ['cjs', 'cafe javas'] },
  'kilimanjaro jamia': { source: 'wikipedia', wikiTitle: 'Jamia Mosque, Nairobi', maskMode: 'bottom-band' },
  'fogo gaucho': { source: 'wikipedia', wikiTitle: 'Churrascaria', maskMode: 'wordmark-blur' },
  carnivore: { source: 'wikipedia', wikiTitle: 'Carnivore (restaurant)', maskMode: 'wordmark-blur' },
  'mambo italia': { source: 'wikipedia', wikiTitle: 'Italian cuisine', maskMode: 'wordmark-blur' },
  'nyama mama': { source: 'wikipedia', wikiTitle: 'Nyama choma', maskMode: 'wordmark-blur' },
  pronto: { source: 'wikipedia', wikiTitle: 'Restaurant', maskMode: 'wordmark-blur' },

  // 4. Social Media & Apps
  whatsapp: { source: 'simpleicon', slug: 'whatsapp', maskMode: 'none' },
  telegram: { source: 'simpleicon', slug: 'telegram', maskMode: 'none' },
  signal: { source: 'simpleicon', slug: 'signal', maskMode: 'none' },
  'facebook messenger': { source: 'simpleicon', slug: 'messenger', maskMode: 'none', aliases: ['messenger'] },
  discord: { source: 'simpleicon', slug: 'discord', maskMode: 'none' },
  skype: { source: 'wikipedia', wikiTitle: 'Skype', maskMode: 'none' },
  slack: { source: 'wikipedia', wikiTitle: 'Slack (software)', maskMode: 'none' },
  zoom: { source: 'simpleicon', slug: 'zoom', maskMode: 'wordmark-blur' },
  instagram: { source: 'simpleicon', slug: 'instagram', maskMode: 'none', aliases: ['ig'] },
  tiktok: { source: 'simpleicon', slug: 'tiktok', maskMode: 'none' },
  facebook: { source: 'simpleicon', slug: 'facebook', maskMode: 'none', aliases: ['fb'] },
  'x (formerly twitter)': { source: 'simpleicon', slug: 'x', maskMode: 'none', displayAnswer: 'X (Twitter)', aliases: ['x', 'twitter'] },
  snapchat: { source: 'simpleicon', slug: 'snapchat', maskMode: 'none' },
  linkedin: { source: 'wikipedia', wikiTitle: 'LinkedIn', maskMode: 'wordmark-blur' },
  threads: { source: 'simpleicon', slug: 'threads', maskMode: 'none' },
  reddit: { source: 'simpleicon', slug: 'reddit', maskMode: 'none' },
  pinterest: { source: 'simpleicon', slug: 'pinterest', maskMode: 'none' },
  'm-pesa app': { source: 'wikipedia', wikiTitle: 'M-Pesa', maskMode: 'wordmark-blur', displayAnswer: 'M-Pesa', aliases: ['mpesa', 'm-pesa'] },
  'safaricom app': { source: 'wikipedia', wikiTitle: 'Safaricom', maskMode: 'wordmark-blur', displayAnswer: 'Safaricom', aliases: ['safaricom'] },
  bolt: { source: 'wikipedia', wikiTitle: 'Bolt (company)', maskMode: 'wordmark-blur' },
  uber: { source: 'simpleicon', slug: 'uber', maskMode: 'wordmark-blur' },
  glovo: { source: 'simpleicon', slug: 'glovo', maskMode: 'none' },
  truecaller: { source: 'wikipedia', wikiTitle: 'Truecaller', maskMode: 'none' },
  capcut: { source: 'wikipedia', wikiTitle: 'CapCut', maskMode: 'none' },
  canva: { source: 'wikipedia', wikiTitle: 'Canva', maskMode: 'wordmark-blur' },

  // 5. Fashion & Clothing
  nike: { source: 'simpleicon', slug: 'nike', maskMode: 'none' },
  adidas: { source: 'simpleicon', slug: 'adidas', maskMode: 'none' },
  puma: { source: 'simpleicon', slug: 'puma', maskMode: 'none' },
  jordan: { source: 'simpleicon', slug: 'jordan', maskMode: 'none', aliases: ['air jordan'] },
  'new balance': { source: 'simpleicon', slug: 'newbalance', maskMode: 'wordmark-blur', aliases: ['nb'] },
  'under armour': { source: 'simpleicon', slug: 'underarmour', maskMode: 'none' },
  reebok: { source: 'simpleicon', slug: 'reebok', maskMode: 'wordmark-blur' },
  converse: { source: 'wikipedia', wikiTitle: 'Converse (brand)', maskMode: 'bottom-band' },
  vans: { source: 'wikipedia', wikiTitle: 'Vans', maskMode: 'wordmark-blur' },
  supreme: { source: 'wikipedia', wikiTitle: 'Supreme (brand)', maskMode: 'wordmark-blur' },
  gucci: { source: 'wikipedia', wikiTitle: 'Gucci', maskMode: 'wordmark-blur' },
  'louis vuitton': { source: 'wikipedia', wikiTitle: 'Louis Vuitton', maskMode: 'bottom-band', aliases: ['lv'] },
  dior: { source: 'simpleicon', slug: 'dior', maskMode: 'wordmark-blur' },
  chanel: { source: 'wikipedia', wikiTitle: 'Chanel', maskMode: 'bottom-band' },
  prada: { source: 'wikipedia', wikiTitle: 'Prada', maskMode: 'wordmark-blur' },
  balenciaga: { source: 'wikipedia', wikiTitle: 'Balenciaga', maskMode: 'wordmark-blur' },
  versace: { source: 'wikipedia', wikiTitle: 'Versace', maskMode: 'bottom-band' },
  fendi: { source: 'wikipedia', wikiTitle: 'Fendi', maskMode: 'bottom-band' },
  burberry: { source: 'wikipedia', wikiTitle: 'Burberry', maskMode: 'bottom-band' },
  cartier: { source: 'wikipedia', wikiTitle: 'Cartier (jeweler)', maskMode: 'wordmark-blur' },
  rolex: { source: 'wikipedia', wikiTitle: 'Rolex', maskMode: 'bottom-band' },
  zara: { source: 'simpleicon', slug: 'zara', maskMode: 'wordmark-blur' },
  'h&m': { source: 'wikipedia', wikiTitle: 'H&M', maskMode: 'wordmark-blur', aliases: ['hm'] },
  uniqlo: { source: 'simpleicon', slug: 'uniqlo', maskMode: 'wordmark-blur' },
  shein: { source: 'wikipedia', wikiTitle: 'Shein', maskMode: 'wordmark-blur' },
  "levi's": { source: 'wikipedia', wikiTitle: "Levi Strauss & Co.", maskMode: 'wordmark-blur', aliases: ['levis'] },
  mango: { source: 'wikipedia', wikiTitle: 'Mango (retailer)', maskMode: 'wordmark-blur' },
  gap: { source: 'wikipedia', wikiTitle: 'Gap Inc.', maskMode: 'wordmark-blur' },
  'lc waikiki': { source: 'wikipedia', wikiTitle: 'LC Waikiki', maskMode: 'wordmark-blur' },
  woolworths: { source: 'wikipedia', wikiTitle: 'Woolworths (South Africa)', maskMode: 'wordmark-blur' },
  'mr price': { source: 'wikipedia', wikiTitle: 'Mr Price Group', maskMode: 'wordmark-blur', aliases: ['mrp'] },

  // 6. Movies & Entertainment
  netflix: { source: 'simpleicon', slug: 'netflix', maskMode: 'none' },
  'disney+': { source: 'wikipedia', wikiTitle: 'Disney+', maskMode: 'wordmark-blur', aliases: ['disney plus'] },
  showmax: { source: 'wikipedia', wikiTitle: 'Showmax', maskMode: 'wordmark-blur' },
  'prime video': { source: 'wikipedia', wikiTitle: 'Amazon Prime Video', maskMode: 'wordmark-blur', aliases: ['amazon prime'] },
  'max (hbo)': { source: 'simpleicon', slug: 'hbo', maskMode: 'wordmark-blur', displayAnswer: 'HBO Max', aliases: ['hbo', 'max'] },
  'apple tv+': { source: 'simpleicon', slug: 'appletv', maskMode: 'wordmark-blur', aliases: ['apple tv'] },
  hulu: { source: 'wikipedia', wikiTitle: 'Hulu', maskMode: 'wordmark-blur' },
  'paramount+': { source: 'simpleicon', slug: 'paramountplus', maskMode: 'bottom-band', aliases: ['paramount'] },
  viusasa: { source: 'wikipedia', wikiTitle: 'Viusasa', maskMode: 'wordmark-blur' },
  peacock: { source: 'wikipedia', wikiTitle: 'Peacock (streaming service)', maskMode: 'bottom-band' },
  disney: { source: 'wikipedia', wikiTitle: 'The Walt Disney Company', maskMode: 'wordmark-blur' },
  'warner bros.': { source: 'wikipedia', wikiTitle: 'Warner Bros.', maskMode: 'center-band', aliases: ['warner bros', 'wb'] },
  'universal pictures': { source: 'wikipedia', wikiTitle: 'Universal Pictures', maskMode: 'center-band', aliases: ['universal'] },
  'sony pictures': { source: 'wikipedia', wikiTitle: 'Sony Pictures', maskMode: 'wordmark-blur' },
  'paramount pictures': { source: 'wikipedia', wikiTitle: 'Paramount Pictures', maskMode: 'bottom-band', aliases: ['paramount'] },
  '20th century studios': { source: 'wikipedia', wikiTitle: '20th Century Studios', maskMode: 'wordmark-blur', aliases: ['fox'] },
  lionsgate: { source: 'wikipedia', wikiTitle: 'Lionsgate', maskMode: 'wordmark-blur' },
  a24: { source: 'wikipedia', wikiTitle: 'A24', maskMode: 'wordmark-blur' },
  pixar: { source: 'wikipedia', wikiTitle: 'Pixar', maskMode: 'wordmark-blur' },
  'marvel studios': { source: 'wikipedia', wikiTitle: 'Marvel Studios', maskMode: 'wordmark-blur', aliases: ['marvel'] },
  'dc studios': { source: 'wikipedia', wikiTitle: 'DC Studios', maskMode: 'wordmark-blur', aliases: ['dc'] },
  dreamworks: { source: 'wikipedia', wikiTitle: 'DreamWorks Animation', maskMode: 'bottom-band' },
  'studio ghibli': { source: 'wikipedia', wikiTitle: 'Studio Ghibli', maskMode: 'bottom-band', aliases: ['ghibli'] },
  illumination: { source: 'wikipedia', wikiTitle: 'Illumination (company)', maskMode: 'wordmark-blur' },

  // 7. Gaming Brands
  'playstation (sony)': { source: 'simpleicon', slug: 'playstation', maskMode: 'none', displayAnswer: 'PlayStation', aliases: ['ps5', 'ps4', 'playstation'] },
  'xbox (microsoft)': { source: 'wikipedia', wikiTitle: 'Xbox', maskMode: 'none', displayAnswer: 'Xbox', aliases: ['xbox'] },
  nintendo: { source: 'wikipedia', wikiTitle: 'Nintendo', maskMode: 'wordmark-blur' },
  'steam deck (valve)': { source: 'simpleicon', slug: 'steam', maskMode: 'none', displayAnswer: 'Steam', aliases: ['steam', 'steam deck'] },
  'meta quest': { source: 'simpleicon', slug: 'meta', maskMode: 'none', aliases: ['oculus'] },
  razer: { source: 'simpleicon', slug: 'razer', maskMode: 'none' },
  'logitech g': { source: 'wikipedia', wikiTitle: 'Logitech', maskMode: 'wordmark-blur' },
  roblox: { source: 'simpleicon', slug: 'roblox', maskMode: 'none' },
  minecraft: { source: 'wikipedia', wikiTitle: 'Minecraft', maskMode: 'wordmark-blur' },
  fortnite: { source: 'simpleicon', slug: 'fortnite', maskMode: 'wordmark-blur' },
  'grand theft auto (gta)': { source: 'wikipedia', wikiTitle: 'Grand Theft Auto', maskMode: 'wordmark-blur', displayAnswer: 'GTA', aliases: ['gta', 'grand theft auto'] },
  'call of duty': { source: 'wikipedia', wikiTitle: 'Call of Duty', maskMode: 'wordmark-blur', aliases: ['cod'] },
  'fc (formerly fifa)': { source: 'wikipedia', wikiTitle: 'EA Sports FC', maskMode: 'center-band', displayAnswer: 'EA Sports FC', aliases: ['fifa', 'fc'] },
  'pubg mobile': { source: 'wikipedia', wikiTitle: 'PUBG Mobile', maskMode: 'wordmark-blur', aliases: ['pubg'] },
  'free fire': { source: 'wikipedia', wikiTitle: 'Garena Free Fire', maskMode: 'wordmark-blur' },
  valorant: { source: 'simpleicon', slug: 'valorant', maskMode: 'none' },
  'among us': { source: 'wikipedia', wikiTitle: 'Among Us', maskMode: 'bottom-band' },
  'ea sports (electronic arts)': { source: 'simpleicon', slug: 'ea', maskMode: 'wordmark-blur', displayAnswer: 'EA Sports', aliases: ['ea', 'electronic arts'] },
  'epic games': { source: 'simpleicon', slug: 'epicgames', maskMode: 'bottom-band', aliases: ['epic'] },
  'rockstar games': { source: 'simpleicon', slug: 'rockstargames', maskMode: 'none', aliases: ['rockstar'] },
  'activision blizzard': { source: 'wikipedia', wikiTitle: 'Activision Blizzard', maskMode: 'wordmark-blur', aliases: ['activision'] },
  ubisoft: { source: 'simpleicon', slug: 'ubisoft', maskMode: 'none' },
  'tencent games': { source: 'wikipedia', wikiTitle: 'Tencent Games', maskMode: 'wordmark-blur', aliases: ['tencent'] },
  'riot games': { source: 'simpleicon', slug: 'riotgames', maskMode: 'none', aliases: ['riot'] },
  capcom: { source: 'wikipedia', wikiTitle: 'Capcom', maskMode: 'wordmark-blur' },
  'bandai namco': { source: 'wikipedia', wikiTitle: 'Bandai Namco Entertainment', maskMode: 'wordmark-blur' },

  // 8. Banks & Finance
  'equity bank': { source: 'wikipedia', wikiTitle: 'Equity Group Holdings', maskMode: 'bottom-band', aliases: ['equity'] },
  'kcb bank': { source: 'wikipedia', wikiTitle: 'KCB Group', maskMode: 'wordmark-blur', aliases: ['kcb'] },
  'co-operative bank': { source: 'wikipedia', wikiTitle: 'Co-operative Bank of Kenya', maskMode: 'bottom-band', aliases: ['coop', 'co-op bank'] },
  'ncba bank': { source: 'wikipedia', wikiTitle: 'NCBA Group', maskMode: 'wordmark-blur', aliases: ['ncba'] },
  'absa bank kenya': { source: 'wikipedia', wikiTitle: 'Absa Bank Kenya', maskMode: 'wordmark-blur', aliases: ['absa'] },
  'stanbic bank': { source: 'wikipedia', wikiTitle: 'Stanbic Bank Kenya', maskMode: 'bottom-band', aliases: ['stanbic'] },
  'standard chartered kenya': { source: 'wikipedia', wikiTitle: 'Standard Chartered', maskMode: 'bottom-band', aliases: ['stanchart', 'standard chartered'] },
  'i&m bank': { source: 'wikipedia', wikiTitle: 'I&M Group', maskMode: 'wordmark-blur', aliases: ['i&m'] },
  'family bank': { source: 'wikipedia', wikiTitle: 'Family Bank', maskMode: 'bottom-band' },
  'diamond trust bank (dtb)': { source: 'wikipedia', wikiTitle: 'Diamond Trust Bank Group', maskMode: 'wordmark-blur', displayAnswer: 'DTB Bank', aliases: ['dtb', 'diamond trust'] },
  'kingdom bank': { source: 'wikipedia', wikiTitle: 'Kingdom Bank Limited', maskMode: 'wordmark-blur' },
  'm-pesa (safaricom)': { source: 'wikipedia', wikiTitle: 'M-Pesa', maskMode: 'wordmark-blur', displayAnswer: 'M-Pesa', aliases: ['mpesa', 'safaricom'] },
  'airtel money': { source: 'wikipedia', wikiTitle: 'Airtel Money', maskMode: 'bottom-band', aliases: ['airtel'] },
  flutterwave: { source: 'wikipedia', wikiTitle: 'Flutterwave', maskMode: 'bottom-band' },
  paystack: { source: 'wikipedia', wikiTitle: 'Paystack', maskMode: 'wordmark-blur' },
  'chipper cash': { source: 'wikipedia', wikiTitle: 'Chipper Cash', maskMode: 'bottom-band' },
  pesapal: { source: 'wikipedia', wikiTitle: 'Pesapal', maskMode: 'wordmark-blur' },
  loop: { source: 'wikipedia', wikiTitle: 'NCBA Group', maskMode: 'wordmark-blur' },
  visa: { source: 'simpleicon', slug: 'visa', maskMode: 'wordmark-blur' },
  mastercard: { source: 'simpleicon', slug: 'mastercard', maskMode: 'none' },
  paypal: { source: 'simpleicon', slug: 'paypal', maskMode: 'none' },
  'american express': { source: 'simpleicon', slug: 'americanexpress', maskMode: 'wordmark-blur', aliases: ['amex'] },
  stripe: { source: 'simpleicon', slug: 'stripe', maskMode: 'wordmark-blur' },
  'western union': { source: 'simpleicon', slug: 'westernunion', maskMode: 'wordmark-blur' },
  chase: { source: 'simpleicon', slug: 'chase', maskMode: 'none' },
  hsbc: { source: 'simpleicon', slug: 'hsbc', maskMode: 'none' },
  barclays: { source: 'simpleicon', slug: 'barclays', maskMode: 'none' },
  citi: { source: 'wikipedia', wikiTitle: 'Citigroup', maskMode: 'wordmark-blur', aliases: ['citibank'] },
  'goldman sachs': { source: 'simpleicon', slug: 'goldmansachs', maskMode: 'wordmark-blur' },

  // 9. Drinks & Beverages
  'coca-cola': { source: 'simpleicon', slug: 'cocacola', maskMode: 'wordmark-blur', aliases: ['coke'] },
  pepsi: { source: 'wikipedia', wikiTitle: 'Pepsi', maskMode: 'center-band' },
  fanta: { source: 'wikipedia', wikiTitle: 'Fanta', maskMode: 'wordmark-blur' },
  sprite: { source: 'wikipedia', wikiTitle: 'Sprite (drink)', maskMode: 'wordmark-blur' },
  'mountain dew': { source: 'wikipedia', wikiTitle: 'Mountain Dew', maskMode: 'wordmark-blur', aliases: ['mtn dew'] },
  'stoney tangawizi': { source: 'wikipedia', wikiTitle: 'Stoney (drink)', maskMode: 'wordmark-blur', aliases: ['stoney'] },
  krest: { source: 'wikipedia', wikiTitle: 'Krest', maskMode: 'wordmark-blur' },
  mirinda: { source: 'wikipedia', wikiTitle: 'Mirinda', maskMode: 'wordmark-blur' },
  '7up': { source: 'wikipedia', wikiTitle: '7 Up', maskMode: 'center-band', aliases: ['seven up'] },
  schweppes: { source: 'wikipedia', wikiTitle: 'Schweppes', maskMode: 'wordmark-blur' },
  'dr pepper': { source: 'wikipedia', wikiTitle: 'Dr Pepper', maskMode: 'wordmark-blur' },
  'red bull': { source: 'simpleicon', slug: 'redbull', maskMode: 'none' },
  'monster energy': { source: 'simpleicon', slug: 'monster', maskMode: 'none', aliases: ['monster'] },
  'predator energy': { source: 'wikipedia', wikiTitle: 'Monster Beverage', maskMode: 'wordmark-blur' },
  powerade: { source: 'wikipedia', wikiTitle: 'Powerade', maskMode: 'wordmark-blur' },
  gatorade: { source: 'wikipedia', wikiTitle: 'Gatorade', maskMode: 'bottom-band' },
  lucozade: { source: 'wikipedia', wikiTitle: 'Lucozade', maskMode: 'wordmark-blur' },
  dasani: { source: 'wikipedia', wikiTitle: 'Dasani', maskMode: 'wordmark-blur' },
  keringet: { source: 'wikipedia', wikiTitle: 'Keringet', maskMode: 'bottom-band' },
  quencher: { source: 'wikipedia', wikiTitle: 'Soft drink', maskMode: 'wordmark-blur' },
  'minute maid': { source: 'wikipedia', wikiTitle: 'Minute Maid', maskMode: 'wordmark-blur' },
  'del monte': { source: 'wikipedia', wikiTitle: 'Del Monte Foods', maskMode: 'wordmark-blur' },
  'pick n peel': { source: 'wikipedia', wikiTitle: 'Juice', maskMode: 'wordmark-blur' },
  afia: { source: 'wikipedia', wikiTitle: 'Kevian Kenya', maskMode: 'wordmark-blur' },
  ribena: { source: 'wikipedia', wikiTitle: 'Ribena', maskMode: 'wordmark-blur' },
  tropicana: { source: 'wikipedia', wikiTitle: 'Tropicana Products', maskMode: 'wordmark-blur' },
  novida: { source: 'wikipedia', wikiTitle: 'The Coca-Cola Company', maskMode: 'wordmark-blur' },
  ketepa: { source: 'wikipedia', wikiTitle: 'Kenya Tea Packers', maskMode: 'bottom-band' },
  'kericho gold': { source: 'wikipedia', wikiTitle: 'Kericho Gold', maskMode: 'bottom-band' },
  dormans: { source: 'wikipedia', wikiTitle: 'C. Dorman Limited', maskMode: 'wordmark-blur' },
  nescafé: { source: 'wikipedia', wikiTitle: 'Nescafé', maskMode: 'wordmark-blur', aliases: ['nescafe'] },
  milo: { source: 'wikipedia', wikiTitle: 'Milo (drink)', maskMode: 'wordmark-blur' },

  // 10. Airlines & Travel
  'kenya airways (kq)': { source: 'wikipedia', wikiTitle: 'Kenya Airways', maskMode: 'bottom-band', displayAnswer: 'Kenya Airways', aliases: ['kq', 'kenya airways'] },
  jambojet: { source: 'wikipedia', wikiTitle: 'Jambojet', maskMode: 'wordmark-blur' },
  safarilink: { source: 'wikipedia', wikiTitle: 'Safarilink Aviation', maskMode: 'bottom-band' },
  fly540: { source: 'wikipedia', wikiTitle: 'Fly540', maskMode: 'wordmark-blur' },
  'ethiopian airlines': { source: 'wikipedia', wikiTitle: 'Ethiopian Airlines', maskMode: 'bottom-band', aliases: ['ethiopian'] },
  'south african airways': { source: 'wikipedia', wikiTitle: 'South African Airways', maskMode: 'bottom-band', aliases: ['saa'] },
  rwandair: { source: 'wikipedia', wikiTitle: 'RwandAir', maskMode: 'bottom-band' },
  egyptair: { source: 'wikipedia', wikiTitle: 'EgyptAir', maskMode: 'bottom-band' },
  'royal air maroc': { source: 'wikipedia', wikiTitle: 'Royal Air Maroc', maskMode: 'bottom-band' },
  emirates: { source: 'simpleicon', slug: 'emirates', maskMode: 'wordmark-blur' },
  'qatar airways': { source: 'simpleicon', slug: 'qatarairways', maskMode: 'none' },
  lufthansa: { source: 'simpleicon', slug: 'lufthansa', maskMode: 'none' },
  'etihad airways': { source: 'simpleicon', slug: 'etihadairways', maskMode: 'wordmark-blur', aliases: ['etihad'] },
  'british airways': { source: 'simpleicon', slug: 'britishairways', maskMode: 'wordmark-blur', aliases: ['ba'] },
  klm: { source: 'simpleicon', slug: 'klm', maskMode: 'bottom-band' },
  'air france': { source: 'simpleicon', slug: 'airfrance', maskMode: 'none' },
  'turkish airlines': { source: 'wikipedia', wikiTitle: 'Turkish Airlines', maskMode: 'none' },
  'singapore airlines': { source: 'simpleicon', slug: 'singaporeairlines', maskMode: 'none' },
  'delta air lines': { source: 'simpleicon', slug: 'delta', maskMode: 'none', aliases: ['delta'] },
  'united airlines': { source: 'simpleicon', slug: 'unitedairlines', maskMode: 'none', aliases: ['united'] },
  'booking.com': { source: 'simpleicon', slug: 'bookingdotcom', maskMode: 'wordmark-blur', aliases: ['booking'] },
  expedia: { source: 'simpleicon', slug: 'expedia', maskMode: 'none' },
  airbnb: { source: 'simpleicon', slug: 'airbnb', maskMode: 'none' },
  tripadvisor: { source: 'simpleicon', slug: 'tripadvisor', maskMode: 'none' },
  skyscanner: { source: 'wikipedia', wikiTitle: 'Skyscanner', maskMode: 'none' },
  'little cab': { source: 'wikipedia', wikiTitle: 'Little (ride-hailing)', maskMode: 'wordmark-blur', aliases: ['little'] },

  // 11. Shopping & Retail
  naivas: { source: 'wikipedia', wikiTitle: 'Naivas Limited', maskMode: 'wordmark-blur' },
  carrefour: { source: 'simpleicon', slug: 'carrefour', maskMode: 'none' },
  quickmart: { source: 'wikipedia', wikiTitle: 'Quickmart', maskMode: 'wordmark-blur' },
  'chandarana foodplus': { source: 'wikipedia', wikiTitle: 'Chandarana Foodplus', maskMode: 'wordmark-blur', aliases: ['chandarana'] },
  cleanshelf: { source: 'wikipedia', wikiTitle: 'Cleanshelf Supermarket', maskMode: 'wordmark-blur' },
  magunas: { source: 'wikipedia', wikiTitle: 'Magunas Supermarket', maskMode: 'wordmark-blur' },
  eastmatt: { source: 'wikipedia', wikiTitle: 'Eastmatt Supermarket', maskMode: 'wordmark-blur' },
  amazon: { source: 'wikipedia', wikiTitle: 'Amazon (company)', maskMode: 'top-band' },
  alibaba: { source: 'wikipedia', wikiTitle: 'Alibaba Group', maskMode: 'wordmark-blur' },
  aliexpress: { source: 'simpleicon', slug: 'aliexpress', maskMode: 'wordmark-blur' },
  jumia: { source: 'wikipedia', wikiTitle: 'Jumia', maskMode: 'bottom-band' },
  kilimall: { source: 'wikipedia', wikiTitle: 'Kilimall', maskMode: 'wordmark-blur' },
  ebay: { source: 'simpleicon', slug: 'ebay', maskMode: 'wordmark-blur' },
  temu: { source: 'wikipedia', wikiTitle: 'Temu (marketplace)', maskMode: 'wordmark-blur' },
  jiji: { source: 'wikipedia', wikiTitle: 'Jiji.ng', maskMode: 'wordmark-blur' },
  shopify: { source: 'simpleicon', slug: 'shopify', maskMode: 'none' },
  walmart: { source: 'wikipedia', wikiTitle: 'Walmart', maskMode: 'none' },
  target: { source: 'simpleicon', slug: 'target', maskMode: 'none' },
  costco: { source: 'wikipedia', wikiTitle: 'Costco', maskMode: 'wordmark-blur' },
  ikea: { source: 'simpleicon', slug: 'ikea', maskMode: 'wordmark-blur' },

  // 12. Music & Media
  spotify: { source: 'simpleicon', slug: 'spotify', maskMode: 'none' },
  'apple music': { source: 'simpleicon', slug: 'applemusic', maskMode: 'none' },
  'youtube music': { source: 'simpleicon', slug: 'youtubemusic', maskMode: 'none' },
  boomplay: { source: 'wikipedia', wikiTitle: 'Boomplay', maskMode: 'none' },
  audiomack: { source: 'wikipedia', wikiTitle: 'Audiomack', maskMode: 'none' },
  soundcloud: { source: 'simpleicon', slug: 'soundcloud', maskMode: 'none' },
  tidal: { source: 'simpleicon', slug: 'tidal', maskMode: 'none' },
  deezer: { source: 'simpleicon', slug: 'deezer', maskMode: 'none' },
  'amazon music': { source: 'wikipedia', wikiTitle: 'Amazon Music', maskMode: 'top-band' },
  shazam: { source: 'simpleicon', slug: 'shazam', maskMode: 'none' },
  'universal music group (umg)': { source: 'wikipedia', wikiTitle: 'Universal Music Group', maskMode: 'center-band', displayAnswer: 'Universal Music', aliases: ['umg', 'universal'] },
  'sony music': { source: 'wikipedia', wikiTitle: 'Sony Music', maskMode: 'wordmark-blur' },
  'warner music group': { source: 'wikipedia', wikiTitle: 'Warner Music Group', maskMode: 'center-band', aliases: ['wmg'] },
  empire: { source: 'wikipedia', wikiTitle: 'Empire Distribution', maskMode: 'wordmark-blur' },
  'sol generation': { source: 'wikipedia', wikiTitle: 'Sauti Sol', maskMode: 'bottom-band' },
  'mavin records': { source: 'wikipedia', wikiTitle: 'Mavin Records', maskMode: 'bottom-band', aliases: ['mavin'] },
  'roc nation': { source: 'wikipedia', wikiTitle: 'Roc Nation', maskMode: 'bottom-band' },
  youtube: { source: 'simpleicon', slug: 'youtube', maskMode: 'none' },
  twitch: { source: 'simpleicon', slug: 'twitch', maskMode: 'none' },
  'hbo max': { source: 'simpleicon', slug: 'hbo', maskMode: 'wordmark-blur', aliases: ['hbo', 'max'] },
  bbc: { source: 'wikipedia', wikiTitle: 'BBC', maskMode: 'wordmark-blur' },
  cnn: { source: 'simpleicon', slug: 'cnn', maskMode: 'wordmark-blur' },
  'al jazeera': { source: 'wikipedia', wikiTitle: 'Al Jazeera', maskMode: 'bottom-band' },
  'citizen tv': { source: 'wikipedia', wikiTitle: 'Citizen TV', maskMode: 'wordmark-blur' },
  'ntv kenya': { source: 'wikipedia', wikiTitle: 'NTV (Kenya)', maskMode: 'wordmark-blur', aliases: ['ntv'] },
  ktn: { source: 'wikipedia', wikiTitle: 'Kenya Television Network', maskMode: 'wordmark-blur' },
  kbc: { source: 'wikipedia', wikiTitle: 'Kenya Broadcasting Corporation', maskMode: 'wordmark-blur' },
  'nation media group': { source: 'wikipedia', wikiTitle: 'Nation Media Group', maskMode: 'wordmark-blur', aliases: ['nmg'] },
  'standard group': { source: 'wikipedia', wikiTitle: 'Standard Group', maskMode: 'wordmark-blur' },
};

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

let cachedBrands: CsvBrandEntry[] | null = null;

export async function loadCsvBrands(forceReload = false): Promise<CsvBrandEntry[]> {
  if (cachedBrands && !forceReload) {
    return cachedBrands;
  }

  const res = await fetch(CSV_BRANDS_PATH, { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error("Couldn't load the brand catalog right now.");
  }

  const rawText = await res.text();
  const cleanText = rawText.replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length <= 1) {
    throw new Error('No brands found in the CSV catalog.');
  }

  const entries: CsvBrandEntry[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 4) continue;
    const categoryNumber = Number(cols[0]);
    const categoryId = CATEGORY_NUM_TO_ID[categoryNumber];
    if (!categoryId) continue;

    const category = cols[1];
    const subcategory = cols[2];
    const brand = cols[3];
    if (!brand) continue;

    entries.push({
      id: `br-${categoryNumber}-${i}`,
      categoryNumber,
      categoryId,
      category,
      subcategory,
      brand,
    });
  }

  cachedBrands = entries;
  return entries;
}

export async function getBrandSubcategories(
  categoryId: BrandCsvCategoryId
): Promise<Array<{ name: string; count: number }>> {
  const all = await loadCsvBrands();
  const counts = new Map<string, number>();
  for (const row of all) {
    if (row.categoryId !== categoryId) continue;
    counts.set(row.subcategory, (counts.get(row.subcategory) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
}

function brandEntryToGuessItem(entry: CsvBrandEntry): GuessItem {
  const key = entry.brand.trim().toLowerCase();
  const spec = BRAND_SPECS[key];

  const source = spec?.source ?? 'wikipedia';
  // Hide brand names by default on every Wikipedia/wordmark logo where text may appear
  const maskMode: LogoMaskMode = spec?.maskMode ?? (source === 'wikipedia' ? 'wordmark-blur' : 'none');

  return {
    id: entry.id,
    answer: spec?.displayAnswer ?? entry.brand,
    aliases: spec?.aliases,
    clue: `${entry.subcategory} · ${entry.category}`,
    source,
    slug: spec?.slug,
    wikiTitle: spec?.wikiTitle ?? (source === 'wikipedia' ? entry.brand : undefined),
    maskMode,
    subcategory: entry.subcategory,
  };
}

export async function loadBrandCategoryItems(
  categoryId: BrandCsvCategoryId,
  subcategory?: string
): Promise<GuessItem[]> {
  const all = await loadCsvBrands();
  const filtered = all.filter(
    (entry) =>
      entry.categoryId === categoryId &&
      (!subcategory || subcategory === 'all' || entry.subcategory === subcategory)
  );
  return filtered.map(brandEntryToGuessItem);
}

export function getBrandCategoryDefinition(id: string): BrandCategoryDefinition | undefined {
  return BRAND_CSV_CATEGORIES.find((c) => c.id === id);
}
