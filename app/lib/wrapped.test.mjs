// Run with: npm run test:wrapped   (Node 22.6+ strips the TypeScript types itself)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chicagoParts,
  chicagoYearStart,
  computeWrapped,
  normalizeVendor,
  pairTwins,
  pickConversions,
  rhythmSection,
  wrappedCutoff,
  YOGURT,
} from './wrapped.ts';

let nextId = 1;
function order(userId, createdAt, extra = {}) {
  return {
    id: nextId++,
    userId,
    name: extra.name ?? `Order ${nextId}`,
    vendor: extra.vendor ?? 'Amazon',
    totalCost: extra.totalCost ?? 10,
    status: extra.status ?? 'DELIVERED',
    costVerified: extra.costVerified ?? true,
    deliveryLocation: extra.deliveryLocation ?? 'Instrumentation',
    createdAt: new Date(createdAt),
    items: extra.items ?? [{ name: 'Thick film resistors', quantity: 10, price: 0.1, status: 'PICKED_UP' }],
  };
}

test('normalizeVendor merges spellings', () => {
  for (const v of ['McMaster', 'mcmaster-carr', 'McMaster Carr', ' MCMASTER-CARR.com ']) {
    assert.equal(normalizeVendor(v), 'mcmaster');
  }
  assert.equal(normalizeVendor('Mouser Electronics'), 'mouser');
  assert.equal(normalizeVendor('Digi-Key'), 'digikey');
  assert.equal(normalizeVendor('The Home Depot'), 'homedepot');
});

test('chicagoParts handles DST on both sides', () => {
  // January: CST, UTC-6. 2026-01-15 03:30Z → Jan 14, 9:30 PM.
  const jan = chicagoParts(new Date('2026-01-15T03:30:00Z'));
  assert.deepEqual([jan.month, jan.day, jan.hour, jan.minute], [1, 14, 21, 30]);
  // July: CDT, UTC-5. 2026-07-15 03:30Z → Jul 14, 10:30 PM.
  const jul = chicagoParts(new Date('2026-07-15T03:30:00Z'));
  assert.deepEqual([jul.month, jul.day, jul.hour], [7, 14, 22]);
  assert.equal(chicagoParts(chicagoYearStart(2026)).hour, 0);
  assert.equal(chicagoParts(chicagoYearStart(2026)).day, 1);
  // Jan 1 2026 was a Thursday.
  assert.equal(chicagoParts(new Date('2026-01-01T18:00:00Z')).weekday, 4);
});

test('pickConversions only keeps readable counts', () => {
  assert.deepEqual(pickConversions(1), []);
  for (const c of pickConversions(500)) assert.ok(c.count >= 2 && c.count <= 10000);
  assert.ok(pickConversions(500).length <= 2);
  // $200k is too many Spotify months/sandwiches/nuggets except where under 10k
  for (const c of pickConversions(200000)) assert.ok(c.count <= 10000);
});

test('yogurt math is always there', () => {
  const orders = [order(1, '2026-03-04T18:00:00Z', { totalCost: 4180 })];
  const w = computeWrapped(1, 'Sam Example', orders, new Map([[1, 'Sam Example']]), 2026, new Date('2026-12-02T00:00:00Z'));
  assert.equal(w.yogurt.tubs, Math.floor(4180 / YOGURT.price));
  assert.equal(w.yogurt.pounds, w.yogurt.tubs * 2);
  assert.equal(w.yogurt.tubADayUntil, 2027 + Math.floor(w.yogurt.tubs / 365));
  assert.equal(w.yogurt.cheapest.price, 0.1);
  assert.equal(w.yogurt.cheapest.count, 41800);
  assert.equal(w.firstName, 'Sam');
});

test('rhythm: streak, drought, busiest day, burst, reorder', () => {
  const orders = [
    // week 0 (Jan 1-7), two orders 20 min apart on Jan 5
    order(1, '2026-01-05T18:00:00Z', { items: [{ name: 'Threaded inserts', quantity: 1, price: 5, status: 'PICKED_UP' }] }),
    order(1, '2026-01-05T18:20:00Z'),
    order(1, '2026-01-05T18:50:00Z'),
    // week 1, week 2 → streak of 3
    order(1, '2026-01-09T18:00:00Z', { items: [{ name: 'threaded  inserts', quantity: 1, price: 5, status: 'PICKED_UP' }] }),
    order(1, '2026-01-16T18:00:00Z'),
    // 60-day drought, then one more
    order(1, '2026-03-17T18:00:00Z'),
  ];
  const r = rhythmSection(orders, 60, 2026, new Date('2026-12-31T12:00:00Z'));
  assert.equal(r.longestStreakWeeks, 3);
  assert.deepEqual(r.drought, { days: 60, from: 'Jan 16', to: 'Mar 17' });
  assert.deepEqual(r.busiestDay, { date: 'Jan 5', count: 3 });
  assert.deepEqual(r.burst, { count: 3, date: 'Jan 5' });
  // The fixture's default item is in 4 orders, so it beats "threaded inserts" (2, with spacing/case merged).
  assert.deepEqual(r.reorder, { name: 'Thick film resistors', times: 4 });
  const onlyInserts = orders.map((o) => ({ ...o, items: o.items.filter((i) => /insert/i.test(i.name)) }));
  assert.deepEqual(rhythmSection(onlyInserts, 60, 2026, new Date('2026-12-31T12:00:00Z')).reorder, {
    name: 'Threaded inserts',
    times: 2,
  });
  assert.equal(r.first.date, 'Jan 5');
  assert.equal(r.last.date, 'Mar 17');
  assert.equal(r.ordersPerWeek, Math.round((6 / 365) * 7 * 10) / 10);
});

test('zero-order user gets the fallback shape', () => {
  const others = [order(2, '2026-05-01T18:00:00Z')];
  const w = computeWrapped(1, 'Nobody', others, new Map([[2, 'Other']]), 2026);
  assert.equal(w.hasOrders, false);
  assert.equal(w.intro.orders, 0);
  assert.equal(w.damage.biggest, null);
  assert.equal(w.twin, null);
  assert.equal(w.rhythm.first, null);
  assert.equal(w.waiting, undefined);
});

const electronics = (userId, n = 3) =>
  Array.from({ length: n }, (_, i) =>
    order(userId, `2026-02-${String(4 + i * 7).padStart(2, '0')}T04:00:00Z`, {
      vendor: 'Mouser',
      items: [{ name: 'Ceramic capacitors', quantity: 50, price: 0.02 }],
    }),
  );
const hardware = (userId, n = 3) =>
  Array.from({ length: n }, (_, i) =>
    order(userId, `2026-05-${String(5 + i * 7).padStart(2, '0')}T15:00:00Z`, {
      vendor: 'McMaster-Carr',
      totalCost: 900,
      items: [{ name: 'Aluminum round bar', quantity: 2, price: 450 }],
    }),
  );

test('twins are mutual and nobody is shared', () => {
  // Two electronics people and two hardware people: they should pair up within type.
  const byUser = new Map([
    [1, electronics(1)],
    [2, electronics(2)],
    [3, hardware(3)],
    [4, hardware(4)],
  ]);
  const names = new Map([[1, 'A'], [2, 'B'], [3, 'C'], [4, 'D']]);
  const twins = pairTwins(byUser, names);
  assert.equal(twins.get(1).partnerId, 2);
  assert.equal(twins.get(2).partnerId, 1);
  assert.equal(twins.get(3).partnerId, 4);
  assert.equal(twins.get(4).partnerId, 3);
  assert.equal(Math.round(twins.get(1).score * 100), 100);
  assert.ok(twins.get(1).reasons.some((r) => r.includes('Mouser')));
  // Each person is someone's twin exactly once.
  const partners = [...twins.values()].map((t) => t.partnerId).sort();
  assert.deepEqual(partners, [1, 2, 3, 4]);
});

test('odd one out still gets a twin, and one order is enough', () => {
  const byUser = new Map([
    [1, electronics(1)],
    [2, electronics(2)],
    [3, hardware(3, 1)], // a single order
  ]);
  const names = new Map([[1, 'A'], [2, 'B'], [3, 'C']]);
  const twins = pairTwins(byUser, names);
  assert.equal(twins.get(1).partnerId, 2);
  assert.equal(twins.get(2).partnerId, 1);
  assert.ok([1, 2].includes(twins.get(3).partnerId));
  // People with no orders are never paired.
  const withEmpty = pairTwins(
    new Map([[1, electronics(1)], [2, electronics(2)], [5, []]]),
    new Map([[1, 'A'], [2, 'B'], [5, 'E']]),
  );
  assert.deepEqual([...withEmpty.keys()].sort(), [1, 2]);
});

test('computeWrapped returns the paired twin', () => {
  const all = [...electronics(1), ...electronics(2), ...hardware(3), ...hardware(4)];
  const names = new Map([[1, 'Ana Lee'], [2, 'Ben Ray'], [3, 'Cy Do'], [4, 'Di Wu']]);
  const twin = computeWrapped(3, 'Cy Do', all, names, 2026).twin;
  assert.equal(twin.name, 'Di Wu');
  // Only a level is sent, never the match score itself.
  assert.equal(twin.closeness, 'close');
  assert.deepEqual(Object.keys(twin).sort(), ['closeness', 'name', 'reasons']);
});

test('cut-off is Dec 2 00:00 Chicago and rhythm counts days through Dec 1', () => {
  const cut = wrappedCutoff(2026);
  const p = chicagoParts(cut);
  assert.deepEqual([p.month, p.day, p.hour, p.minute], [12, 2, 0, 0]);
  const r = rhythmSection([order(1, '2026-03-01T18:00:00Z')], 335, 2026, new Date('2026-12-25T00:00:00Z'));
  assert.equal(r.daysPerOrder, 335); // Jan 1 .. Dec 1
  assert.equal(r.spendPerDay, 1);
});
