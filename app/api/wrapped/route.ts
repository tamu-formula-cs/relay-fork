export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import prisma from '../../lib/prisma';
import { requireMember } from '../../lib/requireUser';
import { chicagoParts, chicagoYearStart, computeWrapped, wrappedCutoff, type WrappedOrder } from '../../lib/wrapped';

const FIRST_YEAR = 2024;

/** Wrapped comes out in December: this year's then, last year's the rest of the year. */
function currentWrappedYear(now: Date): number {
  const { year, month } = chicagoParts(now);
  return month === 12 ? year : year - 1;
}

// GET /api/wrapped?year=2026 — the signed-in member's Relay Wrapped (Jan 1 – Dec 1).
// The response holds only the caller's own stats, plus their twin's name,
// match % and shared traits; no other user's orders, amounts or emails.
export async function GET(request: Request) {
  const actor = await requireMember();
  if (actor instanceof NextResponse) return actor;

  const latest = currentWrappedYear(new Date());
  const yearParam = new URL(request.url).searchParams.get('year');
  const year = yearParam === null ? latest : Number(yearParam);
  if (!Number.isInteger(year) || year < FIRST_YEAR || year > latest) {
    return NextResponse.json({ error: 'Invalid year' }, { status: 400 });
  }

  try {
    // Every user's orders from Jan 1 through Dec 1: twin pairing needs them all.
    // Only the fields used are read.
    const rows = await prisma.order.findMany({
      where: { createdAt: { gte: chicagoYearStart(year), lt: wrappedCutoff(year) } },
      select: {
        id: true,
        userId: true,
        name: true,
        vendor: true,
        totalCost: true,
        createdAt: true,
        items: { select: { name: true, quantity: true, price: true } },
      },
    });
    const orders: WrappedOrder[] = rows;

    const userIds = [...new Set(orders.map((o) => o.userId))];
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, name: true },
    });
    const names = new Map(users.map((u) => [u.id, u.name]));

    return NextResponse.json(computeWrapped(actor.user.id, actor.user.name, orders, names, year));
  } catch (error) {
    console.error('Error building Relay Wrapped:', error);
    return NextResponse.json({ error: 'Failed to build Wrapped' }, { status: 500 });
  }
}
