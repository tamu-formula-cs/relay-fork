// Relay Wrapped: a per-user recap of a calendar year of ordering.
//
// Pure functions only (no Prisma, no imports) so they can be unit-tested with
// `node --test` (see wrapped.test.mjs). The API route feeds them rows from the DB.
// Every date is read in America/Chicago, where the team is.

export type WrappedItem = {
  name: string;
  quantity: number | null;
  price: number | null; // unit price
};

export type WrappedOrder = {
  id: number;
  userId: number;
  name: string;
  vendor: string;
  totalCost: number;
  createdAt: Date;
  items: WrappedItem[];
};

export type Conversion = {
  label: string; // plural noun phrase, e.g. "months of Spotify Premium"
  price: number;
  approx: boolean; // price varies by location
  sourceUrl: string;
  checkedOn: string;
};

export type TwinCloseness = 'close' | 'similar' | 'opposite';

export type WrappedData = {
  year: number;
  firstName: string;
  hasOrders: boolean;
  intro: { orders: number; items: number; parts: number };
  damage: { total: number; biggest: { name: string; vendor: string; cost: number } | null };
  vendors: {
    top: { name: string; orders: number; spend: number }[];
    spellings: { vendor: string; variants: string[] } | null;
  };
  clock: {
    latest: { name: string; time: string; date: string; lateNight: boolean } | null;
    favoriteWeekday: { day: string; count: number } | null;
    months: number[]; // 12 counts, Jan..Dec
    busiestMonth: { month: string; count: number } | null;
  };
  yogurt: {
    price: number;
    sourceUrl: string;
    tubs: number;
    pounds: number;
    tubADayUntil: number; // calendar year the daily-tub supply runs out
    bathtubs: number; // approximate
    cheapest: { name: string; price: number; count: number } | null;
    extras: { label: string; count: number; approx: boolean }[];
  };
  rhythm: {
    daysPerOrder: number;
    ordersPerWeek: number;
    spendPerDay: number;
    yogurtsPerDay: number;
    longestStreakWeeks: number;
    drought: { days: number; from: string; to: string } | null;
    busiestDay: { date: string; count: number } | null;
    burst: { count: number; date: string } | null;
    reorder: { name: string; times: number } | null;
    first: { name: string; date: string } | null;
    last: { name: string; date: string } | null;
  };
  // The match score itself is never sent: only a level, which picks the joke line.
  twin: { name: string; closeness: TwinCloseness; reasons: string[] } | null;
};

// ---------------------------------------------------------------------------
// Constants

export const YOGURT: Conversion = {
  label: 'tubs of Friendly Farms Nonfat Plain Greek Yogurt (32 oz)',
  price: 2.99,
  approx: false,
  sourceUrl: 'https://www.aldi.us/store/aldi/products/20249671-friendly-farms-nonfat-plain-greek-yogurt-32-oz',
  checkedOn: '2026-12-02',
};
const YOGURT_LB_PER_TUB = 2; // 32 oz, "NET WT 32 OZ (2 LB)" on the label
const QUARTS_PER_BATHTUB = 160; // ~40 gal standard tub; a tub of yogurt is ~1 qt

export const CONVERSIONS: Conversion[] = [
  {
    label: 'months of Spotify Premium',
    price: 12.99,
    approx: false,
    sourceUrl: 'https://www.macrumors.com/2026/01/15/spotify-increasing-subscription-prices/',
    checkedOn: '2026-12-02',
  },
  {
    label: "Buc-ee's brisket sandwiches",
    price: 8.49,
    approx: false,
    sourceUrl: 'https://financebuzz.com/best-buc-ees-sandwiches',
    checkedOn: '2026-12-02',
  },
  {
    label: '8-count Chick-fil-A nuggets',
    price: 5.69,
    approx: true,
    sourceUrl: 'https://www.thirstybear.com/chick-fil-a-menu-prices/',
    checkedOn: '2026-12-02',
  },
];

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DAY_MS = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Time helpers

export type ChicagoParts = {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number; // 0-23
  minute: number;
  weekday: number; // 0 = Sunday
  dayNumber: number; // days since 1970-01-01 of the Chicago calendar date
};

const chicagoFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
});

export function chicagoParts(date: Date): ChicagoParts {
  const parts: Record<string, number> = {};
  for (const p of chicagoFormatter.formatToParts(date)) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  const dayNumber = Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / DAY_MS);
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour % 24,
    minute: parts.minute,
    weekday: new Date(dayNumber * DAY_MS).getUTCDay(),
    dayNumber,
  };
}

/** Jan 1 00:00 in Chicago, as a UTC instant. January is always CST (UTC-6). */
export function chicagoYearStart(year: number): Date {
  return new Date(Date.UTC(year, 0, 1, 6));
}

/**
 * Wrapped counts orders through Dec 1 (Chicago time): the cut-off is Dec 2 00:00,
 * which is always CST (UTC-6). Orders on or after it wait for next year's Wrapped.
 */
export function wrappedCutoff(year: number): Date {
  return new Date(Date.UTC(year, 11, 2, 6));
}

function formatDate(p: ChicagoParts): string {
  return `${MONTHS[p.month - 1].slice(0, 3)} ${p.day}`;
}

function formatTime(p: ChicagoParts): string {
  const h12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  return `${h12}:${String(p.minute).padStart(2, '0')} ${p.hour < 12 ? 'AM' : 'PM'}`;
}

// ---------------------------------------------------------------------------
// Vendors

const VENDOR_NAMES: Record<string, string> = {
  amazon: 'Amazon',
  mcmaster: 'McMaster-Carr',
  mouser: 'Mouser',
  digikey: 'DigiKey',
  homedepot: 'Home Depot',
  lowes: "Lowe's",
  jlcpcb: 'JLCPCB',
  summitracing: 'Summit Racing',
  aircraftspruce: 'Aircraft Spruce',
  walmart: 'Walmart',
  grainger: 'Grainger',
  sendcutsend: 'SendCutSend',
  midweststeelandaluminum: 'Midwest Steel & Aluminum',
  easycomposites: 'Easy Composites',
  ebay: 'eBay',
  bambulab: 'Bambu Lab',
};
const VENDOR_NOISE = new Set(['com', 'inc', 'llc', 'co', 'corp', 'electronics', 'carr', 'store', 'us', 'usa', 'the', 'www']);

/** A stable key for a vendor however it was typed: "McMaster Carr", "mcmaster-carr" → "mcmaster". */
export function normalizeVendor(raw: string): string {
  const words = raw
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w && !VENDOR_NOISE.has(w));
  return words.join('') || raw.trim().toLowerCase();
}

function vendorDisplay(key: string, spellings: Map<string, number>): string {
  if (VENDOR_NAMES[key]) return VENDOR_NAMES[key];
  let best = key;
  let bestCount = -1;
  for (const [s, c] of spellings) {
    if (c > bestCount) {
      best = s;
      bestCount = c;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Sections

function vendorsSection(orders: WrappedOrder[]): WrappedData['vendors'] {
  const byKey = new Map<string, { orders: number; spend: number; spellings: Map<string, number> }>();
  for (const o of orders) {
    const raw = (o.vendor || '').trim();
    if (!raw) continue;
    const key = normalizeVendor(raw);
    const entry = byKey.get(key) ?? { orders: 0, spend: 0, spellings: new Map() };
    entry.orders += 1;
    entry.spend += o.totalCost;
    entry.spellings.set(raw, (entry.spellings.get(raw) ?? 0) + 1);
    byKey.set(key, entry);
  }

  const top = [...byKey.entries()]
    .sort((a, b) => b[1].orders - a[1].orders || b[1].spend - a[1].spend)
    .slice(0, 5)
    .map(([key, e]) => ({ name: vendorDisplay(key, e.spellings), orders: e.orders, spend: round2(e.spend) }));

  // Spellings differ only if they differ beyond letter case.
  let spellings: WrappedData['vendors']['spellings'] = null;
  for (const [key, e] of byKey) {
    const variants = [...new Set([...e.spellings.keys()].map((s) => s.toLowerCase()))];
    if (variants.length >= 2 && (!spellings || variants.length > spellings.variants.length)) {
      const shown = variants.map((v) => [...e.spellings.keys()].find((s) => s.toLowerCase() === v) ?? v);
      spellings = { vendor: vendorDisplay(key, e.spellings), variants: shown };
    }
  }
  return { top, spellings };
}

function clockSection(orders: WrappedOrder[]): WrappedData['clock'] {
  const months = new Array(12).fill(0);
  const weekdays = new Array(7).fill(0);
  let latest: { o: WrappedOrder; p: ChicagoParts; score: number } | null = null;

  for (const o of orders) {
    const p = chicagoParts(o.createdAt);
    months[p.month - 1] += 1;
    weekdays[p.weekday] += 1;
    // "Latest" means latest into the night: the day rolls over at 5 AM.
    const score = (p.hour < 5 ? p.hour + 24 : p.hour) * 60 + p.minute;
    if (!latest || score > latest.score) latest = { o, p, score };
  }
  if (!orders.length) {
    return { latest: null, favoriteWeekday: null, months, busiestMonth: null };
  }

  const wd = argmax(weekdays);
  const mo = argmax(months);
  return {
    latest: latest && {
      name: latest.o.name,
      time: formatTime(latest.p),
      date: formatDate(latest.p),
      lateNight: latest.score >= 22 * 60,
    },
    favoriteWeekday: { day: WEEKDAYS[wd], count: weekdays[wd] },
    months,
    busiestMonth: { month: MONTHS[mo], count: months[mo] },
  };
}

/** Conversions whose count reads well: between 2 and 10,000 of the thing. */
export function pickConversions(total: number, max = 2): WrappedData['yogurt']['extras'] {
  const out: WrappedData['yogurt']['extras'] = [];
  for (const c of CONVERSIONS) {
    const count = Math.floor(total / c.price);
    if (count >= 2 && count <= 10000) out.push({ label: c.label, count, approx: c.approx });
    if (out.length >= max) break;
  }
  return out;
}

function yogurtSection(orders: WrappedOrder[], total: number, year: number): WrappedData['yogurt'] {
  const tubs = Math.floor(total / YOGURT.price);
  let cheapest: { name: string; price: number } | null = null;
  for (const o of orders) {
    for (const item of o.items) {
      const price = item.price ?? 0;
      if (price <= 0) continue;
      if (!cheapest || price < cheapest.price) cheapest = { name: item.name, price };
    }
  }
  return {
    price: YOGURT.price,
    sourceUrl: YOGURT.sourceUrl,
    tubs,
    pounds: tubs * YOGURT_LB_PER_TUB,
    tubADayUntil: year + 1 + Math.floor(tubs / 365),
    bathtubs: Math.round((tubs / QUARTS_PER_BATHTUB) * 10) / 10,
    cheapest: cheapest && total > 0 ? { ...cheapest, count: Math.floor(total / cheapest.price) } : null,
    extras: pickConversions(total),
  };
}

export function rhythmSection(orders: WrappedOrder[], total: number, year: number, now: Date): WrappedData['rhythm'] {
  const empty: WrappedData['rhythm'] = {
    daysPerOrder: 0,
    ordersPerWeek: 0,
    spendPerDay: 0,
    yogurtsPerDay: 0,
    longestStreakWeeks: 0,
    drought: null,
    busiestDay: null,
    burst: null,
    reorder: null,
    first: null,
    last: null,
  };
  if (!orders.length) return empty;

  const sorted = [...orders].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const parts = sorted.map((o) => chicagoParts(o.createdAt));

  // Days of the year so far, up to the Dec 1 cut-off.
  const startDay = chicagoParts(chicagoYearStart(year)).dayNumber;
  const endInstant = Math.min(now.getTime(), wrappedCutoff(year).getTime()) - 1;
  const daysElapsed = Math.max(1, chicagoParts(new Date(endInstant)).dayNumber - startDay + 1);

  // Week streak: weeks counted from Jan 1.
  const weeks = [...new Set(parts.map((p) => Math.floor((p.dayNumber - startDay) / 7)))].sort((a, b) => a - b);
  let streak = 1;
  let longestStreakWeeks = 1;
  for (let i = 1; i < weeks.length; i++) {
    streak = weeks[i] === weeks[i - 1] + 1 ? streak + 1 : 1;
    longestStreakWeeks = Math.max(longestStreakWeeks, streak);
  }

  // Longest gap between two consecutive ordering days.
  let drought: WrappedData['rhythm']['drought'] = null;
  for (let i = 1; i < parts.length; i++) {
    const gap = parts[i].dayNumber - parts[i - 1].dayNumber;
    if (gap > 1 && (!drought || gap > drought.days)) {
      drought = { days: gap, from: formatDate(parts[i - 1]), to: formatDate(parts[i]) };
    }
  }

  // Busiest single day.
  const perDay = new Map<number, number>();
  for (const p of parts) perDay.set(p.dayNumber, (perDay.get(p.dayNumber) ?? 0) + 1);
  let busiestDay: WrappedData['rhythm']['busiestDay'] = null;
  for (const [dayNumber, count] of perDay) {
    if (!busiestDay || count > busiestDay.count) {
      const p = parts.find((x) => x.dayNumber === dayNumber)!;
      busiestDay = { date: formatDate(p), count };
    }
  }

  // Most orders inside any 60-minute window.
  let burst: WrappedData['rhythm']['burst'] = null;
  let lo = 0;
  for (let hi = 0; hi < sorted.length; hi++) {
    while (sorted[hi].createdAt.getTime() - sorted[lo].createdAt.getTime() > 60 * 60 * 1000) lo++;
    const count = hi - lo + 1;
    if (!burst || count > burst.count) burst = { count, date: formatDate(parts[lo]) };
  }

  // The item name that appears in the most separate orders.
  const itemOrders = new Map<string, { name: string; orders: Set<number> }>();
  for (const o of sorted) {
    for (const item of o.items) {
      const key = item.name.toLowerCase().replace(/\s+/g, ' ').trim();
      if (!key) continue;
      const entry = itemOrders.get(key) ?? { name: item.name.trim(), orders: new Set<number>() };
      entry.orders.add(o.id);
      itemOrders.set(key, entry);
    }
  }
  let reorder: WrappedData['rhythm']['reorder'] = null;
  for (const e of itemOrders.values()) {
    if (e.orders.size >= 2 && (!reorder || e.orders.size > reorder.times)) reorder = { name: e.name, times: e.orders.size };
  }

  const spendPerDay = total / daysElapsed;
  return {
    daysPerOrder: round1(daysElapsed / sorted.length),
    ordersPerWeek: round1((sorted.length / daysElapsed) * 7),
    spendPerDay: round2(spendPerDay),
    yogurtsPerDay: round1(spendPerDay / YOGURT.price),
    longestStreakWeeks,
    drought,
    busiestDay,
    burst,
    reorder,
    first: { name: sorted[0].name, date: formatDate(parts[0]) },
    last: { name: sorted[sorted.length - 1].name, date: formatDate(parts[parts.length - 1]) },
  };
}

// ---------------------------------------------------------------------------
// Relay Twin: weighted cosine similarity over a few groups of features.

type FeatureGroup = 'vendor' | 'words' | 'time' | 'weekday' | 'size';
export type TwinVector = Record<FeatureGroup, Map<string, number>>;

const GROUP_WEIGHTS: Record<FeatureGroup, number> = { vendor: 1, words: 1, time: 0.5, weekday: 0.5, size: 0.3 };

const STOPWORDS = new Set([
  'with', 'for', 'and', 'the', 'from', 'pack', 'black', 'white', 'inch', 'inches', 'size', 'pcs', 'piece', 'pieces',
  'set', 'kit', 'each', 'type', 'grade', 'high', 'mini', 'plus', 'new', 'per', 'long', 'thick', 'film', 'that',
  'this', 'other', 'misc', 'part', 'parts', 'order', 'stuff', 'item', 'items', 'male', 'female', 'round', 'standard',
]);

const TIME_BUCKETS = ['in the morning', 'in the afternoon', 'in the evening', 'late at night'];
function timeBucket(hour: number): string {
  if (hour >= 5 && hour < 12) return TIME_BUCKETS[0];
  if (hour >= 12 && hour < 17) return TIME_BUCKETS[1];
  if (hour >= 17 && hour < 22) return TIME_BUCKETS[2];
  return TIME_BUCKETS[3];
}

const SIZE_BUCKETS = ['tiny', 'small', 'mid-size', 'big', 'huge'];
function sizeBucket(cost: number): string {
  if (cost < 25) return SIZE_BUCKETS[0];
  if (cost < 100) return SIZE_BUCKETS[1];
  if (cost < 500) return SIZE_BUCKETS[2];
  if (cost < 2000) return SIZE_BUCKETS[3];
  return SIZE_BUCKETS[4];
}

function bump(m: Map<string, number>, key: string, by = 1) {
  m.set(key, (m.get(key) ?? 0) + by);
}

export function itemWords(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
}

export function buildTwinVector(orders: WrappedOrder[]): TwinVector {
  const v: TwinVector = { vendor: new Map(), words: new Map(), time: new Map(), weekday: new Map(), size: new Map() };
  for (const o of orders) {
    const p = chicagoParts(o.createdAt);
    if (o.vendor.trim()) bump(v.vendor, normalizeVendor(o.vendor));
    bump(v.time, timeBucket(p.hour));
    bump(v.weekday, WEEKDAYS[p.weekday]);
    bump(v.size, sizeBucket(o.totalCost));
    // Count each word once per order, so one 389-line cart doesn't drown the rest.
    const words = new Set(o.items.flatMap((i) => itemWords(i.name)));
    for (const w of words) bump(v.words, w);
  }
  // Keep the 30 strongest words.
  v.words = new Map([...v.words.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30));
  return v;
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [k, x] of a) {
    na += x * x;
    const y = b.get(k);
    if (y) dot += x * y;
  }
  for (const y of b.values()) nb += y * y;
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export function twinScore(a: TwinVector, b: TwinVector): number {
  let sum = 0;
  let weights = 0;
  for (const g of Object.keys(GROUP_WEIGHTS) as FeatureGroup[]) {
    sum += GROUP_WEIGHTS[g] * cosine(a[g], b[g]);
    weights += GROUP_WEIGHTS[g];
  }
  return sum / weights;
}

/** Up to 3 short phrases naming what two users have most in common. */
export function twinReasons(a: TwinVector, b: TwinVector): string[] {
  const scored: { score: number; text: string }[] = [];
  for (const g of Object.keys(GROUP_WEIGHTS) as FeatureGroup[]) {
    const sa = sum(a[g]);
    const sb = sum(b[g]);
    if (!sa || !sb) continue;
    // The feature both users lean on hardest, as a share of each one's total.
    let best: { key: string; score: number } | null = null;
    for (const [k, x] of a[g]) {
      const y = b[g].get(k);
      if (!y) continue;
      const score = Math.min(x / sa, y / sb);
      if (!best || score > best.score) best = { key: k, score };
    }
    if (!best) continue;
    const vendorName = VENDOR_NAMES[best.key] ?? best.key;
    const text = {
      vendor: `you both live on ${vendorName}`,
      words: `you both can't stop buying ${best.key}`,
      time: `you both order ${best.key}`,
      weekday: `you both love a ${best.key} order`,
      size: `you both place ${best.key} orders`,
    }[g];
    scored.push({ score: GROUP_WEIGHTS[g] * best.score, text });
  }
  return scored
    .sort((x, y) => y.score - x.score)
    .slice(0, 3)
    .map((s) => s.text);
}

export type TwinPair = { partnerId: number; score: number; reasons: string[] };

/**
 * Pairs everyone who ordered with exactly one twin. Every possible pair is scored,
 * then pairs are taken best-first, skipping anyone already paired, so twins are
 * mutual and nobody is shared. With an odd number of people the one left over
 * still gets a twin: their best match, who keeps their own mutual twin too.
 */
export function pairTwins(ordersByUser: Map<number, WrappedOrder[]>, names: Map<number, string>): Map<number, TwinPair> {
  const ids = [...ordersByUser.keys()].filter((id) => (ordersByUser.get(id)?.length ?? 0) > 0 && names.get(id)).sort((a, b) => a - b);
  const vectors = new Map(ids.map((id) => [id, buildTwinVector(ordersByUser.get(id)!)]));

  const pairs: { a: number; b: number; score: number }[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      pairs.push({ a: ids[i], b: ids[j], score: twinScore(vectors.get(ids[i])!, vectors.get(ids[j])!) });
    }
  }
  // Best first; ties broken by ids so the pairing is the same on every request.
  pairs.sort((x, y) => y.score - x.score || x.a - y.a || x.b - y.b);

  const twins = new Map<number, TwinPair>();
  const link = (me: number, other: number, score: number) =>
    twins.set(me, { partnerId: other, score, reasons: twinReasons(vectors.get(me)!, vectors.get(other)!) });

  for (const { a, b, score } of pairs) {
    if (twins.has(a) || twins.has(b)) continue;
    link(a, b, score);
    link(b, a, score);
  }
  for (const { a, b, score } of pairs) {
    if (!twins.has(a)) link(a, b, score);
    else if (!twins.has(b)) link(b, a, score);
  }
  return twins;
}

function twinFor(userId: number, twins: Map<number, TwinPair>, names: Map<number, string>): WrappedData['twin'] {
  const t = twins.get(userId);
  if (!t) return null;
  const closeness: TwinCloseness = t.score >= 0.8 ? 'close' : t.score >= 0.5 ? 'similar' : 'opposite';
  return { name: names.get(t.partnerId)!, closeness, reasons: t.reasons };
}

// ---------------------------------------------------------------------------
// Entry point

/**
 * @param allOrders every order in `year` up to wrappedCutoff(year), all users
 * @param names     user id → display name, for the twin
 */
export function computeWrapped(
  userId: number,
  userName: string,
  allOrders: WrappedOrder[],
  names: Map<number, string>,
  year: number,
  now: Date = wrappedCutoff(year),
): WrappedData {
  const orders = allOrders.filter((o) => o.userId === userId);
  const total = round2(orders.reduce((s, o) => s + o.totalCost, 0));

  let biggest: WrappedOrder | null = null;
  for (const o of orders) if (!biggest || o.totalCost > biggest.totalCost) biggest = o;

  const ordersByUser = new Map<number, WrappedOrder[]>();
  for (const o of allOrders) {
    const list = ordersByUser.get(o.userId) ?? [];
    list.push(o);
    ordersByUser.set(o.userId, list);
  }

  return {
    year,
    firstName: userName.trim().split(/\s+/)[0] || 'you',
    hasOrders: orders.length > 0,
    intro: {
      orders: orders.length,
      items: orders.reduce((s, o) => s + o.items.length, 0),
      parts: orders.reduce((s, o) => s + o.items.reduce((t, i) => t + (i.quantity ?? 1), 0), 0),
    },
    damage: {
      total,
      biggest: biggest && biggest.totalCost > 0 ? { name: biggest.name, vendor: biggest.vendor, cost: biggest.totalCost } : null,
    },
    vendors: vendorsSection(orders),
    clock: clockSection(orders),
    yogurt: yogurtSection(orders, total, year),
    rhythm: rhythmSection(orders, total, year, now),
    twin: twinFor(userId, pairTwins(ordersByUser, names), names),
  };
}

// ---------------------------------------------------------------------------
// Small utilities

function argmax(xs: number[]): number {
  let best = 0;
  for (let i = 1; i < xs.length; i++) if (xs[i] > xs[best]) best = i;
  return best;
}

function sum(m: Map<string, number>): number {
  let s = 0;
  for (const x of m.values()) s += x;
  return s;
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}
