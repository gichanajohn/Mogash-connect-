import mtaaEventRooftop from '../assets/images/mtaa_event_rooftop_1798535645564.jpg';
import mtaaHeroNairobi from '../assets/images/mtaa_hero_nairobi_1798535645116.jpg';
import mtaaSokoCoffee from '../assets/images/mtaa_soko_coffee_1798535645713.jpg';
import mtaaSokoStreetwear from '../assets/images/mtaa_soko_streetwear_1798535644952.jpg';
import mtaaSokoTech from '../assets/images/mtaa_soko_tech_1798535644938.jpg';
import { isSupabaseConfigured, supabase } from './supabase';

export const MTAA_BOOST_COST_GEMS = 25;
export const MTAA_POST_XP_REWARD = 40;
export const MTAA_RSVP_XP_REWARD = 15;

export const MTAA_SHOWCASE_IMAGES = {
  hero: mtaaHeroNairobi,
  streetwear: mtaaSokoStreetwear,
  tech: mtaaSokoTech,
  coffee: mtaaSokoCoffee,
  event: mtaaEventRooftop,
} as const;

export type MtaaItemType = 'listing' | 'event';
export type MtaaVibe = 'clean' | 'sheng';
export type MtaaCondition = 'new' | 'like_new' | 'used' | 'service';
export type MtaaModerationStatus = 'active' | 'pending_review' | 'removed' | 'sold' | 'ended';
export type MtaaRsvpStatus = 'going' | 'interested' | null;

export interface MtaaCategoryOption {
  id: string;
  label: string;
  shortLabel: string;
  shengHint: string;
  fallbackImage: string;
}

export const MTAA_LISTING_CATEGORIES: MtaaCategoryOption[] = [
  {
    id: 'kicks_drip',
    label: 'Kicks & Drip',
    shortLabel: 'Drip',
    shengHint: 'Sneakers, hoodies, thrift drops',
    fallbackImage: MTAA_SHOWCASE_IMAGES.streetwear,
  },
  {
    id: 'tech_gadgets',
    label: 'Tech & Gadgets',
    shortLabel: 'Tech',
    shengHint: 'Phones, audio, laptops, gear',
    fallbackImage: MTAA_SHOWCASE_IMAGES.tech,
  },
  {
    id: 'chakula_treats',
    label: 'Chakula & Treats',
    shortLabel: 'Chakula',
    shengHint: 'Coffee, cakes, fresh local food',
    fallbackImage: MTAA_SHOWCASE_IMAGES.coffee,
  },
  {
    id: 'services_hustles',
    label: 'Services & Hustles',
    shortLabel: 'Hustles',
    shengHint: 'Photography, hair, tutoring, repairs',
    fallbackImage: MTAA_SHOWCASE_IMAGES.hero,
  },
  {
    id: 'keja_space',
    label: 'Keja & Space',
    shortLabel: 'Keja',
    shengHint: 'Roommates, furnishings, decor',
    fallbackImage: MTAA_SHOWCASE_IMAGES.hero,
  },
  {
    id: 'general',
    label: 'Everything Else',
    shortLabel: 'Other',
    shengHint: 'Books, sports, campus finds',
    fallbackImage: MTAA_SHOWCASE_IMAGES.streetwear,
  },
];

export const MTAA_EVENT_CATEGORIES: MtaaCategoryOption[] = [
  {
    id: 'hangout',
    label: 'Mbogi Hangout',
    shortLabel: 'Hangout',
    shengHint: 'Rooftops, coffee meets, link-ups',
    fallbackImage: MTAA_SHOWCASE_IMAGES.event,
  },
  {
    id: 'music_night',
    label: 'Live Music & Vibe',
    shortLabel: 'Music',
    shengHint: 'Acoustic sets, DJ nights, jams',
    fallbackImage: MTAA_SHOWCASE_IMAGES.event,
  },
  {
    id: 'market_popup',
    label: 'Pop-up Market',
    shortLabel: 'Market',
    shengHint: 'Thrift fairs, artisan stalls',
    fallbackImage: MTAA_SHOWCASE_IMAGES.hero,
  },
  {
    id: 'campus_tech',
    label: 'Campus & Tech',
    shortLabel: 'Tech',
    shengHint: 'Hackathons, talks, workshops',
    fallbackImage: MTAA_SHOWCASE_IMAGES.tech,
  },
  {
    id: 'sports_fitness',
    label: 'Sports & Run',
    shortLabel: 'Sports',
    shengHint: '5-a-side, hikes, morning runs',
    fallbackImage: MTAA_SHOWCASE_IMAGES.hero,
  },
];

export const MTAA_CONDITIONS: Array<{ id: MtaaCondition; label: string }> = [
  { id: 'new', label: 'Brand New' },
  { id: 'like_new', label: 'Like New' },
  { id: 'used', label: 'Pre-Loved' },
  { id: 'service', label: 'Service / Gig' },
];

export interface MtaaOwnerProfile {
  id: string;
  display_name: string;
  username: string;
  avatar_url: string | null;
  is_verified: boolean;
}

export interface MtaaListing {
  id: string;
  user_id: string;
  title: string;
  description: string;
  price_kes: number;
  negotiable: boolean;
  category: string;
  condition: MtaaCondition;
  county: string;
  estate: string;
  image_url: string | null;
  image_alt: string | null;
  tags: string[];
  vibe: MtaaVibe;
  contact_note: string;
  status: MtaaModerationStatus;
  ai_flag_reason: string | null;
  is_featured: boolean;
  featured_until: string | null;
  is_showcase: boolean;
  created_at: string;
  updated_at: string;
  owner?: MtaaOwnerProfile;
}

export interface MtaaEvent {
  id: string;
  user_id: string;
  title: string;
  description: string;
  category: string;
  county: string;
  venue: string;
  starts_at: string;
  entry_fee_kes: number;
  is_free: boolean;
  image_url: string | null;
  image_alt: string | null;
  tags: string[];
  vibe: MtaaVibe;
  rsvp_count: number;
  status: MtaaModerationStatus;
  ai_flag_reason: string | null;
  is_featured: boolean;
  featured_until: string | null;
  is_showcase: boolean;
  created_at: string;
  updated_at: string;
  owner?: MtaaOwnerProfile;
  my_rsvp?: MtaaRsvpStatus;
}

export interface MtaaStreakState {
  current_streak: number;
  best_streak: number;
  last_active_day: string | null;
  weekly_xp_posts: number;
}

export interface MtaaReport {
  id: string;
  reporter_id: string;
  item_type: MtaaItemType;
  item_id: string;
  reason: string;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  created_at: string;
}

export interface MtaaPolishResult {
  title: string;
  description: string;
  tags: string[];
  suggestedPriceMin: number | null;
  suggestedPriceMax: number | null;
  altText: string;
  safetyFlag: {
    flagged: boolean;
    reason: string;
  };
}

export interface MtaaSafetyScanResult {
  flagged: boolean;
  severity: 'low' | 'medium' | 'high';
  reason: string;
}

export function formatKes(amount: number, negotiable = false): string {
  const safe = Math.max(0, Math.round(Number(amount) || 0));
  if (safe === 0) return 'Free';
  const formatted = `KES ${safe.toLocaleString('en-KE')}`;
  return negotiable ? `${formatted} · Neg` : formatted;
}

export function formatKesCompact(amount: number): string {
  const safe = Math.max(0, Math.round(Number(amount) || 0));
  if (safe === 0) return 'Free';
  if (safe >= 1_000_000) return `KES ${(safe / 1_000_000).toFixed(safe % 1_000_000 === 0 ? 0 : 1)}M`;
  if (safe >= 10_000) return `KES ${(safe / 1_000).toFixed(safe % 1_000 === 0 ? 0 : 1)}K`;
  return `KES ${safe.toLocaleString('en-KE')}`;
}

export const MTAA_PRICE_LISTING_CATEGORY = 'price_check';

export type MtaaPriceBoardCategoryId =
  | 'groceries'
  | 'transport'
  | 'home_utils'
  | 'personal_care'
  | 'tech_media';

export interface MtaaPriceCategoryOption {
  id: MtaaPriceBoardCategoryId;
  label: string;
  shortLabel: string;
  hint: string;
}

export const MTAA_PRICE_CATEGORIES: MtaaPriceCategoryOption[] = [
  {
    id: 'groceries',
    label: 'Food & Groceries',
    shortLabel: 'Food',
    hint: 'Unga, sugar, oil, milk, eggs, veggies',
  },
  {
    id: 'transport',
    label: 'Fare & Transport',
    shortLabel: 'Transport',
    hint: 'Matatu, boda, petrol, ride estimates',
  },
  {
    id: 'home_utils',
    label: 'Gas & Home',
    shortLabel: 'Home & Gas',
    hint: 'Gas refill, water, rent, Wi-Fi',
  },
  {
    id: 'personal_care',
    label: 'Services & Grooming',
    shortLabel: 'Services',
    hint: 'Haircut, salon, laundry, repairs',
  },
  {
    id: 'tech_media',
    label: 'Tech & Accessories',
    shortLabel: 'Tech',
    hint: 'Chargers, earphones, screen fixes',
  },
];

export interface MtaaPriceItemPreset {
  name: string;
  category: MtaaPriceBoardCategoryId;
  unit: string;
}

export const MTAA_PRICE_ITEM_PRESETS: MtaaPriceItemPreset[] = [
  { name: 'Maize Flour (Unga)', category: 'groceries', unit: '2kg packet' },
  { name: 'Sugar', category: 'groceries', unit: '1kg pack' },
  { name: 'Cooking Oil', category: 'groceries', unit: '1 litre' },
  { name: 'Fresh Milk', category: 'groceries', unit: '500ml packet' },
  { name: 'Eggs Tray', category: 'groceries', unit: '30 eggs' },
  { name: 'Bread', category: 'groceries', unit: '400g loaf' },
  { name: 'Sukuma Wiki', category: 'groceries', unit: '1 bunch' },
  { name: 'Tomatoes', category: 'groceries', unit: '1kg' },
  { name: 'Matatu Fare (Off-Peak)', category: 'transport', unit: '1 trip' },
  { name: 'Matatu Fare (Peak)', category: 'transport', unit: '1 trip' },
  { name: 'Boda Boda (Short Trip)', category: 'transport', unit: '1 ride' },
  { name: 'Petrol (Super)', category: 'transport', unit: '1 litre' },
  { name: 'Cooking Gas Refill (6kg)', category: 'home_utils', unit: '6kg cylinder' },
  { name: 'Cooking Gas Refill (13kg)', category: 'home_utils', unit: '13kg cylinder' },
  { name: 'Drinking Water Refill', category: 'home_utils', unit: '20L jerrican' },
  { name: 'Bedsitter Rent', category: 'home_utils', unit: 'per month' },
  { name: 'Haircut (Kinyozi)', category: 'personal_care', unit: 'per cut' },
  { name: 'Laundry (Mama Fua)', category: 'personal_care', unit: 'per load' },
  { name: 'Phone Screen Guard', category: 'tech_media', unit: '1 piece' },
  { name: 'Fast USB-C Charger', category: 'tech_media', unit: '1 piece' },
];

export interface ParsedPriceReport {
  listing: MtaaListing;
  itemName: string;
  boardCategory: MtaaPriceBoardCategoryId;
  unit: string;
  spotName: string;
}

export interface MtaaPriceGroupSummary {
  key: string;
  itemName: string;
  boardCategory: MtaaPriceBoardCategoryId;
  unit: string;
  minKes: number;
  avgKes: number;
  maxKes: number;
  count: number;
  latestAt: string;
  reports: ParsedPriceReport[];
}

export interface CategoryPriceStats {
  category: string;
  minKes: number;
  avgKes: number;
  maxKes: number;
  count: number;
}

export function isPriceCheckListing(item: MtaaListing): boolean {
  return item.category === MTAA_PRICE_LISTING_CATEGORY;
}

export function encodePriceCheckTags(
  boardCategory: MtaaPriceBoardCategoryId,
  unit: string,
  spotName: string
): string[] {
  const cleanUnit = unit.trim().slice(0, 28) || 'each';
  const cleanSpot = spotName.trim().slice(0, 36);
  const tags = [
    MTAA_PRICE_LISTING_CATEGORY,
    `pcat:${boardCategory}`,
    `unit:${cleanUnit}`,
  ];
  if (cleanSpot) tags.push(`spot:${cleanSpot}`);
  return tags;
}

export function getPriceBoardCategoryMeta(id: string): MtaaPriceCategoryOption {
  return MTAA_PRICE_CATEGORIES.find((c) => c.id === id) ?? MTAA_PRICE_CATEGORIES[0];
}

export function parsePriceCheckListing(listing: MtaaListing): ParsedPriceReport {
  const tags = Array.isArray(listing.tags) ? listing.tags : [];
  const rawCat = tags.find((t) => t.startsWith('pcat:'))?.slice(5) ?? 'groceries';
  const validCat = MTAA_PRICE_CATEGORIES.some((c) => c.id === rawCat)
    ? (rawCat as MtaaPriceBoardCategoryId)
    : 'groceries';
  const unit = tags.find((t) => t.startsWith('unit:'))?.slice(5) || 'each';
  const spotTag = tags.find((t) => t.startsWith('spot:'))?.slice(5) || '';
  return {
    listing,
    itemName: listing.title.trim(),
    boardCategory: validCat,
    unit,
    spotName: spotTag || listing.estate || listing.county,
  };
}

export function buildPriceGroupSummaries(listings: MtaaListing[]): MtaaPriceGroupSummary[] {
  const groups = new Map<string, ParsedPriceReport[]>();
  for (const l of listings) {
    if (l.status !== 'active' || l.price_kes <= 0 || !isPriceCheckListing(l)) continue;
    const parsed = parsePriceCheckListing(l);
    const key = `${parsed.boardCategory}::${parsed.itemName.toLowerCase()}`;
    const bucket = groups.get(key) ?? [];
    bucket.push(parsed);
    groups.set(key, bucket);
  }

  const summaries: MtaaPriceGroupSummary[] = [];
  groups.forEach((reports, key) => {
    const sortedByPrice = [...reports].sort((a, b) => a.listing.price_kes - b.listing.price_kes);
    const sortedByTime = [...reports].sort(
      (a, b) => Date.parse(b.listing.created_at) - Date.parse(a.listing.created_at)
    );
    const prices = sortedByPrice.map((r) => r.listing.price_kes);
    const sum = prices.reduce((acc, p) => acc + p, 0);
    const lead = sortedByTime[0];
    summaries.push({
      key,
      itemName: lead.itemName,
      boardCategory: lead.boardCategory,
      unit: lead.unit,
      minKes: prices[0],
      avgKes: Math.round(sum / prices.length),
      maxKes: prices[prices.length - 1],
      count: prices.length,
      latestAt: lead.listing.created_at,
      reports: sortedByTime,
    });
  });

  return summaries.sort((a, b) => Date.parse(b.latestAt) - Date.parse(a.latestAt));
}

export function computeSokoCategoryPriceStats(
  listings: MtaaListing[]
): Record<string, CategoryPriceStats> {
  const buckets = new Map<string, number[]>();
  for (const l of listings) {
    if (l.status !== 'active' || isPriceCheckListing(l) || l.price_kes <= 0) continue;
    const arr = buckets.get(l.category) ?? [];
    arr.push(l.price_kes);
    buckets.set(l.category, arr);
  }
  const result: Record<string, CategoryPriceStats> = {};
  buckets.forEach((prices, category) => {
    const sorted = [...prices].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, n) => acc + n, 0);
    result[category] = {
      category,
      minKes: sorted[0],
      avgKes: Math.round(sum / sorted.length),
      maxKes: sorted[sorted.length - 1],
      count: sorted.length,
    };
  });
  return result;
}

export function getPriceDealLabel(
  priceKes: number,
  stats?: CategoryPriceStats
): { label: string; tone: 'great' | 'below' } | null {
  if (!stats || stats.count < 2 || priceKes <= 0) return null;
  if (priceKes === stats.minKes && priceKes < stats.avgKes) {
    return { label: 'Lowest', tone: 'great' };
  }
  if (priceKes <= stats.avgKes * 0.85) {
    return { label: 'Below avg', tone: 'below' };
  }
  return null;
}

export function buildMtaaOfferDraft(
  title: string,
  county: string,
  offerKes: number,
  askingPriceLabel: string
): string {
  return `Hi! For "${title}" in ${county} (listed at ${askingPriceLabel}), would you consider ${formatKes(offerKes)}?`;
}

export function formatEatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Date TBA';
  return new Intl.DateTimeFormat('en-KE', {
    timeZone: 'Africa/Nairobi',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatEventCountdown(iso: string): string {
  const target = new Date(iso).getTime();
  if (!Number.isFinite(target)) return 'Upcoming';
  const diffMs = target - Date.now();
  if (diffMs <= 0) return 'Happening now';
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours < 1) return `In ${Math.max(1, Math.floor(diffMs / 60_000))}m`;
  if (hours < 24) return `In ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Tomorrow';
  if (days < 14) return `In ${days} days`;
  return formatEatDate(iso);
}

export function isItemFeaturedActive(item: {
  is_featured: boolean;
  featured_until: string | null;
}): boolean {
  if (!item.is_featured) return false;
  if (!item.featured_until) return true;
  const ts = Date.parse(item.featured_until);
  return Number.isFinite(ts) ? ts > Date.now() : true;
}

export function getListingCategoryMeta(id: string): MtaaCategoryOption {
  return MTAA_LISTING_CATEGORIES.find((c) => c.id === id) ?? MTAA_LISTING_CATEGORIES[0];
}

export function getEventCategoryMeta(id: string): MtaaCategoryOption {
  return MTAA_EVENT_CATEGORIES.find((c) => c.id === id) ?? MTAA_EVENT_CATEGORIES[0];
}

export function getConditionLabel(id: string): string {
  return MTAA_CONDITIONS.find((c) => c.id === id)?.label ?? 'Available';
}

export function getMtaaDisplayImage(itemType: MtaaItemType, category: string, imageUrl: string | null): string {
  if (imageUrl && /^(https?:|data:image\/|\/)/i.test(imageUrl.trim())) {
    return imageUrl.trim();
  }
  return itemType === 'listing'
    ? getListingCategoryMeta(category).fallbackImage
    : getEventCategoryMeta(category).fallbackImage;
}

export function getMtaaBadgeForStreak(streak: number, postCount: number, rsvpCount: number): string[] {
  const badges: string[] = [];
  if (postCount >= 1) badges.push('Mtaa Scout');
  if (postCount >= 5) badges.push('Verified Hustler');
  if (rsvpCount >= 3) badges.push('Mbogi Regular');
  if (streak >= 5) badges.push('5-Day Mtaa Streak');
  return badges;
}

const MTAA_COUNTY_PREF_KEY = 'tc_mtaa_county_v1';

export function getPreferredMtaaCounty(fallbackCounty?: string | null): string {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(MTAA_COUNTY_PREF_KEY);
      if (saved && saved.trim()) return saved.trim();
    } catch {
      // ignore storage errors
    }
  }
  return fallbackCounty && fallbackCounty.trim() ? fallbackCounty.trim() : 'ALL';
}

export function setPreferredMtaaCounty(county: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MTAA_COUNTY_PREF_KEY, county);
  } catch {
    // ignore storage errors
  }
}

export function buildMtaaInquiryDraft(
  type: MtaaItemType,
  title: string,
  county: string,
  priceOrFee?: string
): string {
  if (type === 'listing') {
    return `Hi! Is "${title}"${priceOrFee ? ` (${priceOrFee})` : ''} still available in ${county}?`;
  }
  return `Hi! I'm interested in "${title}" in ${county}. Any quick tips before coming through?`;
}

export function buildMtaaShareUrl(type: MtaaItemType, id: string): string {
  const tab = type === 'event' ? 'events' : 'soko';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/mtaa?tab=${tab}&item=${encodeURIComponent(id)}`;
}

export interface MtaaQuickTemplate {
  id: string;
  label: string;
  kind: MtaaItemType;
  category: string;
  title: string;
  description: string;
  priceKes?: number;
  condition?: MtaaCondition;
  isFree?: boolean;
}

export const MTAA_QUICK_TEMPLATES: MtaaQuickTemplate[] = [
  {
    id: 'tpl_kicks',
    label: 'Sneakers',
    kind: 'listing',
    category: 'kicks_drip',
    title: 'Clean Everyday Sneakers',
    description: 'Clean pair, barely worn and ready for pickup. Size available on chat.',
    priceKes: 3500,
    condition: 'like_new',
  },
  {
    id: 'tpl_tech',
    label: 'Gadget',
    kind: 'listing',
    category: 'tech_gadgets',
    title: 'Wireless Headphones + Case',
    description: 'Tested and working smoothly with strong battery life. Happy to meet in town to inspect.',
    priceKes: 2800,
    condition: 'like_new',
  },
  {
    id: 'tpl_hustle',
    label: 'Hustle / Gig',
    kind: 'listing',
    category: 'services_hustles',
    title: 'Weekend Photography & Reels Shoot',
    description: 'Quick outdoor portraits, birthday shoots, and clean edited reels delivered within 48 hours.',
    priceKes: 4500,
    condition: 'service',
  },
  {
    id: 'tpl_hangout',
    label: 'Hangout',
    kind: 'event',
    category: 'hangout',
    title: 'Saturday Rooftop Coffee & Acoustic Linkup',
    description: 'Chill evening hangout with good Kenyan coffee, acoustic sets, and meeting new friends around town.',
    isFree: true,
  },
  {
    id: 'tpl_popup',
    label: 'Pop-up Market',
    kind: 'event',
    category: 'market_popup',
    title: 'Sunday Thrift & Makers Courtyard',
    description: 'Local creators, thrift racks, iced coffee, and good music all afternoon. Pull up with your mbogi!',
    isFree: true,
  },
];

export const MTAA_STARTER_SHOWCASE = {
  listings: [
    {
      title: 'Studio Sneakers & Charcoal Heavy Hoodie Set',
      description: 'Fresh local streetwear bundle — warm heavyweight fleece hoodie paired with everyday trail-inspired kicks. Inspect on meetup in Westlands or CBD.',
      price_kes: 6500,
      negotiable: true,
      category: 'kicks_drip',
      condition: 'new' as MtaaCondition,
      county: 'Nairobi',
      estate: 'Westlands',
      image_url: MTAA_SHOWCASE_IMAGES.streetwear,
      image_alt: 'Sneakers and folded charcoal hoodie on travertine stone',
      tags: ['streetwear', 'nairobi', 'drip'],
      vibe: 'sheng' as MtaaVibe,
      contact_note: 'Inspect on pickup · M-Pesa accepted on meetup',
    },
    {
      title: 'Wireless Studio Headphones + Stand & Power Bank',
      description: 'Clean creator desk kit: matte black over-ear wireless headphones, sturdy adjustable phone stand, and compact power bank for long days out.',
      price_kes: 7800,
      negotiable: false,
      category: 'tech_gadgets',
      condition: 'like_new' as MtaaCondition,
      county: 'Kisumu',
      estate: 'Milimani',
      image_url: MTAA_SHOWCASE_IMAGES.tech,
      image_alt: 'Wireless headphones, phone stand, and compact power bank',
      tags: ['tech', 'audio', 'kisumu'],
      vibe: 'clean' as MtaaVibe,
      contact_note: 'Test sound quality before paying',
    },
    {
      title: 'Single-Origin Kenyan Coffee Pour-Over Gift Box',
      description: 'Freshly roasted Highland beans paired with handcrafted stoneware mugs. Great for home brewers or thoughtful weekend gifts.',
      price_kes: 3200,
      negotiable: false,
      category: 'chakula_treats',
      condition: 'new' as MtaaCondition,
      county: 'Nakuru',
      estate: 'Section 58',
      image_url: MTAA_SHOWCASE_IMAGES.coffee,
      image_alt: 'Ceramic pour-over coffee carafe, roasted beans, and stoneware mugs',
      tags: ['coffee', 'artisan', 'nakuru'],
      vibe: 'clean' as MtaaVibe,
      contact_note: 'Pickup or same-day town rider',
    },
  ],
  events: [
    {
      title: 'Golden Hour Acoustic Rooftop Hangout',
      description: 'Unwind with live acoustic sets, skyline views, and good conversations with creatives and friends from across Nairobi.',
      category: 'music_night',
      county: 'Nairobi',
      venue: 'Kilimani Terrace Lounge',
      offsetHours: 48,
      entry_fee_kes: 0,
      is_free: true,
      image_url: MTAA_SHOWCASE_IMAGES.event,
      image_alt: 'Twilight rooftop social meetup with fairy lights and acoustic guitar',
      tags: ['nairobi', 'acoustic', 'rooftop'],
      vibe: 'sheng' as MtaaVibe,
    },
    {
      title: 'Weekend Artisan & Thrift Courtyard Pop-Up',
      description: 'Browse curated vintage fashion racks, handmade crafts, and specialty coffee stalls with live DJ vibes from noon till sunset.',
      category: 'market_popup',
      county: 'Mombasa',
      venue: 'Nyali Garden Courtyard',
      offsetHours: 96,
      entry_fee_kes: 0,
      is_free: true,
      image_url: MTAA_SHOWCASE_IMAGES.hero,
      image_alt: 'Sunlit outdoor weekend pop-up market courtyard',
      tags: ['mombasa', 'thrift', 'market'],
      vibe: 'clean' as MtaaVibe,
    },
  ],
} as const;

/**
 * Deterministic Kenyan scam & safety pre-screen (mirrors server-side fallback).
 */
export function quickSafetyCheck(text: string): MtaaSafetyScanResult {
  const lower = text.toLowerCase();
  const patterns: Array<{ re: RegExp; reason: string }> = [
    { re: /send\s+(deposit|fee|fare|mpesa|m-pesa)\s+first|pay\s+before\s+viewing/i, reason: 'Asks buyers to send a deposit or fee before viewing.' },
    { re: /double\s+your\s+money|guaranteed\s+returns?|quick\s+money|wash\s+wash/i, reason: 'Matches high-risk money-doubling or investment scam language.' },
    { re: /fake\s+(id|passport|receipt|mpesa|m-pesa|degrees?)|stolen\s+(phone|iphone|laptop)/i, reason: 'References forged documents or stolen electronics.' },
    { re: /crypto\s+multiplier|whatsapp\s+investment\s+group|send\s+pin|mpesa\s+pin/i, reason: 'Contains suspicious financial or credential-harvesting language.' },
  ];
  for (const p of patterns) {
    if (p.re.test(lower)) {
      return { flagged: true, severity: 'high', reason: p.reason };
    }
  }
  return { flagged: false, severity: 'low', reason: '' };
}

async function getAccessToken(): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error('Sign in is required.');
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error('Please sign in first.');
  }
  return session.access_token;
}

export async function polishMtaaPost(params: {
  kind: MtaaItemType;
  title: string;
  description: string;
  category: string;
  county: string;
  vibe: MtaaVibe;
  imageBase64?: string;
  mimeType?: string;
}): Promise<MtaaPolishResult> {
  const token = await getAccessToken();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 35_000);
  try {
    const res = await fetch('/api/ai/mtaa-polish', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new Error(
        typeof data.message === 'string' && data.message.trim()
          ? data.message
          : 'Could not polish your post right now.'
      );
    }
    return {
      title: String(data.title ?? params.title).trim().slice(0, 90),
      description: String(data.description ?? params.description).trim().slice(0, 950),
      tags: Array.isArray(data.tags) ? data.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 5) : [],
      suggestedPriceMin:
        typeof data.suggestedPriceMin === 'number' && Number.isFinite(data.suggestedPriceMin)
          ? Math.max(0, Math.round(data.suggestedPriceMin))
          : null,
      suggestedPriceMax:
        typeof data.suggestedPriceMax === 'number' && Number.isFinite(data.suggestedPriceMax)
          ? Math.max(0, Math.round(data.suggestedPriceMax))
          : null,
      altText: String(data.altText ?? '').trim().slice(0, 180),
      safetyFlag: {
        flagged: Boolean((data.safetyFlag as { flagged?: unknown } | undefined)?.flagged),
        reason: String((data.safetyFlag as { reason?: unknown } | undefined)?.reason ?? '').trim(),
      },
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('AI polish timed out. Please try again.');
    }
    throw err instanceof Error ? err : new Error('AI polish unavailable right now.');
  } finally {
    window.clearTimeout(timer);
  }
}

export async function scanMtaaSafety(params: {
  kind: MtaaItemType;
  title: string;
  description: string;
  priceKes?: number;
  category: string;
  county: string;
}): Promise<MtaaSafetyScanResult> {
  const localCheck = quickSafetyCheck(`${params.title} ${params.description}`);
  if (localCheck.flagged) return localCheck;

  try {
    const token = await getAccessToken();
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 14_000);
    try {
      const res = await fetch('/api/ai/mtaa-scan', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(params),
      });
      if (!res.ok) return localCheck;
      const data = (await res.json().catch(() => ({}))) as Partial<MtaaSafetyScanResult>;
      return {
        flagged: Boolean(data.flagged),
        severity: data.severity === 'high' || data.severity === 'medium' ? data.severity : 'low',
        reason: typeof data.reason === 'string' ? data.reason.trim().slice(0, 220) : '',
      };
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    return localCheck;
  }
}

// ---------- Mtaa Hub Global Admin Toggle Flag ----------
const MTAA_FLAG_STORAGE_KEY = 'tc_mtaa_hub_flag_v1';
const MTAA_FLAG_KEY = 'mtaa_hub';
const MTAA_FLAG_CHANNEL = 'platform:mtaa_hub_flag';

interface MtaaFlagState {
  enabled: boolean;
  updatedAt: number;
}

function readStoredMtaaFlag(): MtaaFlagState {
  if (typeof window === 'undefined') return { enabled: true, updatedAt: 0 };
  try {
    const raw = window.localStorage.getItem(MTAA_FLAG_STORAGE_KEY);
    if (!raw) return { enabled: true, updatedAt: 0 };
    const parsed = JSON.parse(raw) as Partial<MtaaFlagState>;
    if (typeof parsed.enabled === 'boolean') {
      return {
        enabled: parsed.enabled,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { enabled: true, updatedAt: 0 };
}

let mtaaFlagState: MtaaFlagState = readStoredMtaaFlag();
const mtaaFlagListeners = new Set<(enabled: boolean) => void>();
let mtaaRealtimeChannel: ReturnType<typeof supabase.channel> | null = null;
let mtaaRealtimeActive = false;

function notifyMtaaFlag(enabled: boolean, updatedAt: number): void {
  if (updatedAt > 0 && updatedAt < mtaaFlagState.updatedAt) return;
  mtaaFlagState = { enabled, updatedAt: Math.max(updatedAt, mtaaFlagState.updatedAt) };
  try {
    window.localStorage.setItem(MTAA_FLAG_STORAGE_KEY, JSON.stringify(mtaaFlagState));
  } catch {
    // ignore
  }
  mtaaFlagListeners.forEach((cb) => {
    try {
      cb(mtaaFlagState.enabled);
    } catch {
      // ignore
    }
  });
}

function ensureMtaaFlagChannel(): void {
  if (!isSupabaseConfigured || mtaaRealtimeActive) return;
  mtaaRealtimeActive = true;
  const ch = supabase.channel(MTAA_FLAG_CHANNEL, { config: { broadcast: { self: false } } });
  mtaaRealtimeChannel = ch;
  ch.on('broadcast', { event: 'mtaa_hub:set' }, ({ payload }) => {
    const p = payload as { enabled?: unknown; updatedAt?: unknown } | null;
    if (typeof p?.enabled === 'boolean') {
      notifyMtaaFlag(p.enabled, typeof p.updatedAt === 'number' ? p.updatedAt : Date.now());
    }
  })
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'platform_feature_flags',
        filter: `key=eq.${MTAA_FLAG_KEY}`,
      },
      (payload) => {
        const row = payload.new as { enabled?: unknown; updated_at?: unknown } | undefined;
        if (typeof row?.enabled === 'boolean') {
          const ts = typeof row.updated_at === 'string' ? Date.parse(row.updated_at) || Date.now() : Date.now();
          notifyMtaaFlag(row.enabled, ts);
        }
      }
    )
    .subscribe();
}

export function getCachedMtaaHubFlag(): boolean {
  return mtaaFlagState.enabled;
}

export async function fetchMtaaHubFlag(): Promise<boolean> {
  const [apiRes, dbRes] = await Promise.allSettled([
    fetch('/api/admin/mtaa-hub', { cache: 'no-store' }),
    isSupabaseConfigured
      ? supabase
          .from('platform_feature_flags')
          .select('enabled, updated_at')
          .eq('key', MTAA_FLAG_KEY)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  let serverState: MtaaFlagState | null = null;
  let dbState: MtaaFlagState | null = null;

  if (apiRes.status === 'fulfilled' && apiRes.value.ok) {
    try {
      const json = (await apiRes.value.json()) as { enabled?: unknown; updatedAt?: unknown };
      if (typeof json.enabled === 'boolean') {
        serverState = {
          enabled: json.enabled,
          updatedAt: typeof json.updatedAt === 'number' ? json.updatedAt : 0,
        };
      }
    } catch {
      // ignore
    }
  }

  if (dbRes.status === 'fulfilled') {
    const res = dbRes.value as { data?: { enabled?: unknown; updated_at?: unknown } | null; error?: unknown };
    if (!res.error && res.data && typeof res.data.enabled === 'boolean') {
      const ts = typeof res.data.updated_at === 'string' ? Date.parse(res.data.updated_at) : 0;
      dbState = { enabled: res.data.enabled, updatedAt: Number.isFinite(ts) ? ts : 0 };
    }
  }

  const chosen =
    serverState && dbState
      ? serverState.updatedAt > dbState.updatedAt
        ? serverState
        : dbState
      : serverState?.updatedAt
        ? serverState
        : dbState ?? serverState;

  if (chosen) notifyMtaaFlag(chosen.enabled, chosen.updatedAt || Date.now());
  return mtaaFlagState.enabled;
}

export async function setMtaaHubFlag(
  nextEnabled: boolean
): Promise<{ ok: boolean; error?: string }> {
  const prev = { ...mtaaFlagState };
  const now = Date.now();
  notifyMtaaFlag(nextEnabled, now);

  let serverOk = false;
  let dbOk = false;
  let errMsg = '';
  let token = '';
  if (isSupabaseConfigured) {
    try {
      const { data } = await supabase.auth.getSession();
      token = data.session?.access_token ?? '';
    } catch {
      // ignore
    }
  }

  try {
    const res = await fetch('/api/admin/mtaa-hub', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ enabled: nextEnabled }),
    });
    if (res.ok) serverOk = true;
    else {
      const json = (await res.json().catch(() => null)) as { message?: string } | null;
      errMsg = json?.message || 'Admin permission required.';
    }
  } catch {
    // ignore
  }

  if (isSupabaseConfigured) {
    try {
      const { error } = await supabase.rpc('admin_set_mtaa_hub_enabled', {
        p_enabled: nextEnabled,
      });
      if (!error) dbOk = true;
    } catch {
      // ignore if SQL migration isn't run yet
    }
  }

  if (!serverOk && !dbOk) {
    mtaaFlagState = prev;
    try {
      window.localStorage.setItem(MTAA_FLAG_STORAGE_KEY, JSON.stringify(prev));
    } catch {
      // ignore
    }
    mtaaFlagListeners.forEach((cb) => cb(prev.enabled));
    return { ok: false, error: errMsg || 'Could not update Mtaa Hub switch.' };
  }

  if (isSupabaseConfigured) {
    ensureMtaaFlagChannel();
    try {
      await mtaaRealtimeChannel?.send({
        type: 'broadcast',
        event: 'mtaa_hub:set',
        payload: { enabled: nextEnabled, updatedAt: now },
      });
    } catch {
      // ignore
    }
  }

  return { ok: true };
}

export function subscribeMtaaHubFlag(onChange: (enabled: boolean) => void): () => void {
  ensureMtaaFlagChannel();
  mtaaFlagListeners.add(onChange);
  onChange(mtaaFlagState.enabled);
  return () => {
    mtaaFlagListeners.delete(onChange);
    if (mtaaFlagListeners.size === 0 && mtaaRealtimeChannel) {
      const ch = mtaaRealtimeChannel;
      mtaaRealtimeChannel = null;
      mtaaRealtimeActive = false;
      void supabase.removeChannel(ch);
    }
  };
}
