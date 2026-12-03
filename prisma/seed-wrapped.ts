// Seeds fake 2026 orders so /wrapped has something to show:
//  - a full, joke-rich year for YOU (the account you sign in with locally), and
//  - 7 fake teammates with distinct ordering styles, so Relay Twin pairing has variety.
// Safe to re-run: removes orders from earlier runs (SEED-WRAPPED- prefix) first.
// Local DB only. Run with:
//   node prisma/seed-wrapped.ts                 (uses the only @tamu.edu user in the DB)
//   node prisma/seed-wrapped.ts you@tamu.edu    (or name the account)
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const PREFIX = 'SEED-WRAPPED-';
const YEAR = 2026;

// Deterministic PRNG so re-runs produce the same data
let state = 2026;
function rand() {
  state = (state * 1664525 + 1013904223) % 4294967296;
  return state / 4294967296;
}
const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
const between = (lo: number, hi: number) => lo + rand() * (hi - lo);
const intBetween = (lo: number, hi: number) => Math.floor(between(lo, hi + 1));
const cents = (n: number) => Math.round(n * 100) / 100;

/** Chicago wall-clock time → UTC instant. DST in 2026: Mar 8 – Nov 1. */
function chicago(month: number, day: number, hour: number, minute: number): Date {
  const dst = (month > 3 || (month === 3 && day >= 8)) && (month < 11 || (month === 11 && day < 1));
  return new Date(Date.UTC(YEAR, month - 1, day, hour + (dst ? 5 : 6), minute));
}
const carYearFor = (d: Date) => `AME${(d.getUTCFullYear() % 100) + (d.getUTCMonth() >= 5 ? 1 : 0)}`;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

type Part = { name: string; price: [number, number]; qty: [number, number] };
type Style = {
  orders: number;
  vendors: string[]; // repeat a vendor to weight it; spelling variants on purpose
  parts: Part[];
  hours: number[]; // Chicago hours to pick from
  weekdays: number[]; // preferred weekdays (0 = Sunday)
  months: number[]; // 12 weights
  subteam: string;
  code: string;
};

const ELECTRONICS: Part[] = [
  { name: 'Thick film resistors 0805', price: [0.01, 0.1], qty: [50, 600] },
  { name: 'Ceramic capacitors 0603', price: [0.02, 0.2], qty: [50, 300] },
  { name: 'Molex Micro-Fit connectors', price: [0.4, 2], qty: [10, 80] },
  { name: 'PCB fabrication', price: [40, 220], qty: [5, 10] },
  { name: 'Shielded wire 22AWG', price: [30, 90], qty: [1, 3] },
  { name: 'CAN transceivers', price: [1.5, 4], qty: [5, 30] },
];
const HARDWARE: Part[] = [
  { name: 'Threaded inserts', price: [0.6, 1.2], qty: [25, 100] },
  { name: 'Socket head screws M5', price: [0.1, 0.4], qty: [50, 200] },
  { name: '7075 aluminum round bar', price: [60, 240], qty: [1, 3] },
  { name: 'Rod ends', price: [18, 45], qty: [4, 12] },
  { name: 'Hex jam nuts 1/4-20', price: [0.05, 0.15], qty: [100, 300] },
];
const AMAZON: Part[] = [
  { name: 'Zip ties bulk pack', price: [8, 20], qty: [1, 3] },
  { name: 'Electrical tape', price: [3, 9], qty: [2, 10] },
  { name: 'Respirator', price: [25, 40], qty: [1, 4] },
  { name: 'USB-C cables', price: [6, 15], qty: [2, 6] },
  { name: 'Brake stuff', price: [20, 120], qty: [1, 2] },
];
const COMPOSITES: Part[] = [
  { name: 'Carbon fiber twill sheet', price: [90, 300], qty: [1, 4] },
  { name: 'Epoxy laminating resin', price: [60, 160], qty: [1, 3] },
  { name: 'Peel ply', price: [20, 60], qty: [1, 5] },
  { name: 'Foam core block', price: [40, 120], qty: [1, 4] },
];
const TIRES: Part[] = [
  { name: 'Hoosier R25B slicks', price: [250, 320], qty: [4, 8] },
  { name: 'Brake pads', price: [80, 160], qty: [2, 4] },
  { name: 'Wheel bearings', price: [30, 70], qty: [4, 8] },
];

const EVENING = [18, 19, 20, 21, 22];
const LATE = [23, 0, 1, 2];
const DAY = [9, 10, 11, 13, 14, 15, 16];

const PERSONAS: { name: string; slug: string; style: Style }[] = [
  {
    name: 'Circuit Casey',
    slug: 'circuit-casey',
    style: {
      orders: 34, subteam: 'ELECTRONICS', code: 'ECE',
      vendors: ['Mouser', 'Mouser', 'Mouser Electronics', 'DigiKey', 'Digi-Key', 'JLCPCB'],
      parts: ELECTRONICS, hours: [...EVENING, ...LATE], weekdays: [3], months: [3, 6, 4, 3, 1, 0, 0, 2, 3, 4, 3, 1],
    },
  },
  {
    name: 'Hardware Hank',
    slug: 'hardware-hank',
    style: {
      orders: 28, subteam: 'SUSPENSION', code: 'SUS',
      vendors: ['McMaster', 'McMaster-Carr', 'mcmaster carr', 'Bolt Depot', 'Midwest Steel and Aluminum'],
      parts: HARDWARE, hours: DAY, weekdays: [2], months: [4, 5, 4, 2, 1, 0, 0, 2, 3, 3, 2, 1],
    },
  },
  {
    name: 'Prime Priya',
    slug: 'prime-priya',
    style: {
      orders: 22, subteam: 'OPERATIONS', code: 'OPS',
      vendors: ['Amazon', 'Amazon', 'amazon', 'Amazon.com'],
      parts: AMAZON, hours: [11, 12, 13, 14, 15], weekdays: [0, 6], months: [2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 1],
    },
  },
  {
    name: 'Bulk Barry',
    slug: 'bulk-barry',
    style: {
      orders: 12, subteam: 'CHASSIS', code: 'CHS',
      vendors: ['Grainger', 'Grainger', 'Midwest Steel and Aluminum'],
      parts: [...HARDWARE, { name: '4130 steel tube', price: [8, 20], qty: [20, 60] }],
      hours: [7, 8, 9], weekdays: [1], months: [3, 3, 1, 1, 0, 0, 0, 1, 2, 2, 1, 0],
    },
  },
  {
    name: 'Carbon Cassie',
    slug: 'carbon-cassie',
    style: {
      orders: 18, subteam: 'AERODYNAMICS', code: 'AERO',
      vendors: ['Easy Composites', 'Easy Composites', 'Aircraft Spruce', 'Fibre Glast'],
      parts: COMPOSITES, hours: [14, 15, 16, 17, 18], weekdays: [4], months: [2, 4, 4, 3, 1, 0, 0, 1, 2, 2, 1, 0],
    },
  },
  {
    name: 'Tire Tomas',
    slug: 'tire-tomas',
    style: {
      orders: 9, subteam: 'VEHICLE DYNAMICS', code: 'VD',
      vendors: ['Hoosier Tire West', 'Summit Racing', 'Summit'],
      parts: TIRES, hours: DAY, weekdays: [5], months: [1, 2, 2, 3, 2, 0, 0, 0, 1, 1, 1, 0],
    },
  },
  {
    name: 'Midnight Mo',
    slug: 'midnight-mo',
    style: {
      orders: 25, subteam: 'BATTERY', code: 'BAT',
      vendors: ['Amazon', 'Mouser', 'DigiKey', 'Amazon'],
      parts: [...ELECTRONICS.slice(0, 3), { name: 'Nickel strip roll', price: [20, 45], qty: [1, 4] }, ...AMAZON.slice(0, 2)],
      hours: LATE, weekdays: [0, 3, 4], months: [3, 5, 4, 2, 1, 0, 0, 1, 3, 3, 2, 1],
    },
  },
];

// YOU: a mixed electronics + hardware person with every joke planted.
const YOU: Style = {
  orders: 40, subteam: 'ELECTRONICS', code: 'ECE',
  vendors: ['McMaster', 'mcmaster-carr', 'McMaster Carr', 'Mouser', 'Mouser', 'DigiKey', 'JLCPCB', 'Amazon'],
  parts: [...ELECTRONICS, ...HARDWARE.slice(0, 3)],
  hours: [...EVENING, 23, 1], weekdays: [3], months: [3, 6, 4, 3, 2, 0, 1, 2, 3, 3, 3, 0],
};

type Draft = { name: string; vendor: string; createdAt: Date; items: { name: string; quantity: number; price: number }[] };

function weightedMonth(weights: number[]): number {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < 12; i++) {
    r -= weights[i];
    if (r < 0) return i + 1;
  }
  return 11;
}

function draftsFor(style: Style): Draft[] {
  const out: Draft[] = [];
  for (let n = 0; n < style.orders; n++) {
    const month = weightedMonth(style.months);
    const lastDay = month === 11 ? 30 : month === 12 ? 1 : DAYS_IN_MONTH[month - 1];
    let day = intBetween(1, lastDay);
    // Nudge most orders onto the persona's favourite weekday(s).
    if (rand() < 0.65) {
      const want = pick(style.weekdays);
      for (let k = 0; k < 7; k++) {
        const wd = new Date(Date.UTC(YEAR, month - 1, day)).getUTCDay();
        if (wd === want) break;
        day = day + 1 > lastDay ? 1 : day + 1;
      }
    }
    const createdAt = chicago(month, day, pick(style.hours), intBetween(0, 59));
    const lines = intBetween(1, 3);
    const items = Array.from({ length: lines }, () => {
      const part = pick(style.parts);
      return { name: part.name, quantity: intBetween(...part.qty), price: cents(between(...part.price)) };
    });
    out.push({ name: `${items[0].name}${lines > 1 ? ' + more' : ''}`, vendor: pick(style.vendors), createdAt, items });
  }
  return out;
}

function plantedForYou(): Draft[] {
  return [
    // The big one.
    { name: 'Comp tires for Michigan', vendor: 'Hoosier Tire West', createdAt: chicago(4, 14, 16, 5), items: [{ name: 'Hoosier R25B slicks', quantity: 16, price: 300.78 }] },
    // A late-night crunch burst: 4 orders inside an hour on Feb 25.
    ...[0, 14, 31, 48].map((m, i) => ({
      name: ['Wiring harness parts', 'More connectors', 'Forgot the pins', 'Okay actually last one'][i],
      vendor: i % 2 ? 'DigiKey' : 'Mouser',
      createdAt: chicago(2, 26, 1, m), // 1:00–1:48 AM on Feb 26 (the night of Feb 25)
      items: [{ name: 'Molex Micro-Fit connectors', quantity: 40, price: 1.15 }],
    })),
    // The reorder joke.
    ...[[3, 4], [5, 13], [9, 16]].map(([month, day]) => ({
      name: 'Threaded inserts (again)',
      vendor: 'McMaster',
      createdAt: chicago(month, day, 19, 30),
      items: [{ name: 'Threaded inserts', quantity: 50, price: 0.88 }],
    })),
    // The bulk buy.
    { name: 'Resistors for literally everything', vendor: 'Mouser', createdAt: chicago(10, 7, 21, 12), items: [{ name: 'Thick film resistors 0805', quantity: 600, price: 0.01 }] },
    // After the Dec 1 cut-off: must NOT appear in Wrapped.
    { name: 'AFTER CUTOFF - should not show in Wrapped', vendor: 'Amazon', createdAt: chicago(12, 3, 12, 0), items: [{ name: 'Gift wrap', quantity: 1, price: 999 }] },
  ];
}

async function main() {
  const emailArg = process.argv[2];
  let you;
  if (emailArg) {
    you = await prisma.user.findUnique({ where: { email: emailArg } });
    if (!you) throw new Error(`No user with email ${emailArg}. Sign in to the app locally once first.`);
  } else {
    const tamu = await prisma.user.findMany({ where: { email: { endsWith: '@tamu.edu' } } });
    if (tamu.length !== 1) {
      throw new Error(`Found ${tamu.length} @tamu.edu users; pass your email: node prisma/seed-wrapped.ts you@tamu.edu`);
    }
    you = tamu[0];
  }

  const removed = await prisma.order.deleteMany({ where: { internalOrderId: { startsWith: PREFIX } } });
  if (removed.count) console.log(`Removed ${removed.count} orders from a previous run`);

  const people = [{ user: you, style: YOU, extra: plantedForYou() }];
  for (const p of PERSONAS) {
    const email = `wrapped-${p.slug}@example.com`;
    const user = await prisma.user.upsert({
      where: { email },
      update: { name: p.name, subteam: p.style.subteam },
      create: { name: p.name, email, subteam: p.style.subteam },
    });
    people.push({ user, style: p.style, extra: [] });
  }

  let count = 0;
  for (const { user, style, extra } of people) {
    for (const d of [...draftsFor(style), ...extra]) {
      const totalCost = cents(d.items.reduce((s, i) => s + i.price * i.quantity, 0));
      const id = count++;
      await prisma.order.create({
        data: {
          internalOrderId: `${PREFIX}${id}`,
          meenOrderId: String(90000 + id),
          name: d.name,
          userId: user.id,
          subteam: style.subteam,
          status: rand() < 0.7 ? 'ARCHIVED' : 'DELIVERED',
          vendor: d.vendor,
          totalCost,
          costVerified: true,
          costBreakdown: { [style.code]: 100 },
          deliveryLocation: 'Instrumentation',
          createdAt: d.createdAt,
          carYear: carYearFor(d.createdAt),
          items: {
            create: d.items.map((item, k) => ({
              internalItemId: `${PREFIX}ITEM-${id}-${k}`,
              name: item.name,
              quantity: item.quantity,
              price: item.price,
              vendor: d.vendor,
              status: 'PICKED_UP',
            })),
          },
        },
      });
    }
  }

  console.log(`Seeded ${count} orders: yours (user ${you.id}) plus ${PERSONAS.length} fake teammates.`);
  console.log('Open /wrapped while signed in as that account.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
