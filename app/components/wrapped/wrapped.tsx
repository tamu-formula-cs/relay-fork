'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import useSWR from 'swr';
import { useSession } from 'next-auth/react';
import { Download, X } from 'lucide-react';
import type { WrappedData } from '../../lib/wrapped';
import { downloadSummaryPng } from './summary-card';
import { markWrappedPromptSeen } from './wrapped-prompt';
import { YOGURT_IMG, int, money, wholeDollars } from './format';
import styles from './wrapped.module.css';

const SLIDE_MS = 7000;
const HOLD_MS = 250; // a press longer than this pauses instead of navigating

class FetchError extends Error {
  constructor(public status: number) {
    super(`HTTP ${status}`);
  }
}

const fetcher = async (url: string): Promise<WrappedData> => {
  const res = await fetch(url);
  if (!res.ok) throw new FetchError(res.status);
  return res.json();
};

const unitPrice = (n: number) => (n < 1 ? `${+(n * 100).toFixed(2)}¢` : money(n));
const quoted = (s: string) => `“${s.trim()}”`;

function CountUp({ value, format = int, duration = 1400 }: { value: number; format?: (n: number) => string; duration?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      setShown(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / duration);
      setShown(value * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{format(shown)}</>;
}

type Slide = { key: string; theme: string; body: ReactNode };

function buildSlides(d: WrappedData, onDownload: () => void, downloading: boolean): Slide[] {
  const slides: Slide[] = [];
  const downloadButton = (
    <button
      type="button"
      className={styles.download}
      onClick={(e) => {
        e.stopPropagation();
        onDownload();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      disabled={downloading}
    >
      <Download size={18} /> {downloading ? 'Drawing…' : 'Download your card'}
    </button>
  );

  if (!d.hasOrders) {
    slides.push({
      key: 'none',
      theme: styles.themeIntro,
      body: (
        <>
          <p className={styles.kicker}>Relay Wrapped {d.year}</p>
          <h1 className={styles.huge}>0</h1>
          <h2 className={styles.title}>You ordered nothing this year. Respect.</h2>
          <p className={styles.line}>Zero orders. Zero dollars. Finance&apos;s favourite person.</p>
        </>
      ),
    });
    return slides;
  }

  // 1. Intro
  const ordersJoke =
    d.intro.orders >= 50
      ? 'The MEEN office knows you by name.'
      : d.intro.orders >= 15
        ? 'The car does not build itself. You made sure of that.'
        : 'Quality over quantity. Probably.';
  slides.push({
    key: 'intro',
    theme: styles.themeIntro,
    body: (
      <>
        <p className={styles.kicker}>Relay Wrapped {d.year}</p>
        <h2 className={styles.title}>Hey {d.firstName}. This year you placed</h2>
        <h1 className={styles.huge}>
          <CountUp value={d.intro.orders} />
        </h1>
        <h2 className={styles.title}>orders</h2>
        <p className={styles.line}>
          {int(d.intro.items)} line items · {int(d.intro.parts)} individual parts
        </p>
        <p className={styles.joke}>{ordersJoke}</p>
      </>
    ),
  });

  // 2. The damage
  const biggest = d.damage.biggest;
  const biggestShare = biggest && d.damage.total > 0 ? Math.round((biggest.cost / d.damage.total) * 100) : 0;
  slides.push({
    key: 'damage',
    theme: styles.themeMoney,
    body: (
      <>
        <p className={styles.kicker}>The damage</p>
        <h2 className={styles.title}>You requested</h2>
        <h1 className={styles.big}>
          <CountUp value={d.damage.total} format={money} />
        </h1>
        {biggest && (
          <p className={styles.line}>
            Biggest single order: <strong>{quoted(biggest.name)}</strong> from {biggest.vendor}, {money(biggest.cost)}.
          </p>
        )}
        {biggest && d.intro.orders > 1 && biggestShare >= 50 && (
          <p className={styles.joke}>That one order was {biggestShare}% of your whole year.</p>
        )}
      </>
    ),
  });

  // 3. Top artists (vendors)
  if (d.vendors.top.length) {
    const sp = d.vendors.spellings;
    slides.push({
      key: 'vendors',
      theme: styles.themeVendors,
      body: (
        <>
          <p className={styles.kicker}>Your top artists</p>
          {d.vendors.top.length === 1 ? (
            <h2 className={styles.title}>One vendor, one love: {d.vendors.top[0].name}.</h2>
          ) : (
            <ol className={styles.rankList}>
              {d.vendors.top.map((v, i) => (
                <li key={v.name} style={{ animationDelay: `${0.15 + i * 0.12}s` }}>
                  <span className={styles.rank}>{i + 1}</span>
                  <span className={styles.rankName}>{v.name}</span>
                  <span className={styles.rankMeta}>
                    {v.orders} {v.orders === 1 ? 'order' : 'orders'}
                  </span>
                </li>
              ))}
            </ol>
          )}
          {sp && (
            <p className={styles.joke}>
              You spelled {sp.vendor} {sp.variants.length} different ways: {sp.variants.slice(0, 3).map(quoted).join(', ')}
              {sp.variants.length > 3 ? ` and ${sp.variants.length - 3} more` : ''}. It&apos;s still one company.
            </p>
          )}
        </>
      ),
    });
  }

  // 4. Night owl / clockwork
  const c = d.clock;
  if (c.latest && c.favoriteWeekday && c.busiestMonth) {
    const max = Math.max(...c.months, 1);
    slides.push({
      key: 'clock',
      theme: styles.themeNight,
      body: (
        <>
          <p className={styles.kicker}>{c.latest.lateNight ? 'Night owl' : 'Clockwork'}</p>
          {c.latest.lateNight ? (
            <>
              <h2 className={styles.title}>Your latest order went in at</h2>
              <h1 className={styles.big}>{c.latest.time}</h1>
              <p className={styles.line}>
                {quoted(c.latest.name)}, {c.latest.date}. Go to bed.
              </p>
            </>
          ) : (
            <>
              <h2 className={styles.title}>Your latest order was at {c.latest.time}.</h2>
              <p className={styles.line}>A reasonable bedtime.</p>
            </>
          )}
          <p className={styles.line}>
            <strong>{c.favoriteWeekday.day}s</strong> are your ordering day ({c.favoriteWeekday.count}{' '}
            {c.favoriteWeekday.count === 1 ? 'order' : 'orders'}).
          </p>
          <div className={styles.months} aria-label="Orders per month">
            {c.months.map((n, i) => (
              <div key={i} className={styles.monthCol}>
                <div
                  className={`${styles.monthBar} ${n === max ? styles.monthPeak : ''}`}
                  style={{ height: `${(n / max) * 100}%`, animationDelay: `${0.2 + i * 0.05}s` }}
                />
                <span>{'JFMAMJJASOND'[i]}</span>
              </div>
            ))}
          </div>
          <p className={styles.joke}>{c.busiestMonth.month} was peak you.</p>
        </>
      ),
    });
  }

  // 5. Your money, in yogurt
  const y = d.yogurt;
  if (y.tubs >= 1) {
    const stack = Math.min(y.tubs, 12);
    slides.push({
      key: 'yogurt',
      theme: styles.themeYogurt,
      body: (
        <>
          <p className={styles.kicker}>Your money, in yogurt</p>
          <div className={styles.yogurtRow}>
            <img className={styles.yogurtHero} draggable={false} src={YOGURT_IMG} alt="A 32 oz tub of Friendly Farms Nonfat Plain Greek Yogurt" />
            <div>
              <h2 className={styles.title}>{money(d.damage.total)} is</h2>
              <h1 className={styles.big}>
                <CountUp value={y.tubs} />
              </h1>
              <p className={styles.line}>tubs of Aldi Friendly Farms Nonfat Plain Greek Yogurt.</p>
            </div>
          </div>
          <div className={`${styles.tubStack} ${styles.optional}`} aria-hidden>
            {Array.from({ length: stack }, (_, i) => (
              <img key={i} draggable={false} src={YOGURT_IMG} alt="" style={{ animationDelay: `${0.3 + i * 0.06}s` }} />
            ))}
            {y.tubs > stack && <span className={styles.tubMore}>+{int(y.tubs - stack)}</span>}
          </div>
          <ul className={styles.factList}>
            <li>
              That&apos;s <strong>{int(y.pounds)} lb</strong> of yogurt. One tub a day until <strong>{y.tubADayUntil}</strong>.
            </li>
            <li>
              {y.bathtubs >= 0.5 ? (
                <>
                  Enough to fill about <strong>{y.bathtubs}</strong> {y.bathtubs === 1 ? 'bathtub' : 'bathtubs'}.
                </>
              ) : (
                <>Not quite a bathtub of yogurt. Yet.</>
              )}
            </li>
            {y.cheapest && (
              <li>
                …or <strong>{int(y.cheapest.count)}</strong> of your cheapest item, {quoted(y.cheapest.name)} (
                {unitPrice(y.cheapest.price)} each).
              </li>
            )}
            {y.extras.map((x, i) => (
              <li key={x.label} className={i > 0 ? styles.optional : undefined}>
                …or {x.approx ? '≈' : ''}
                <strong>{int(x.count)}</strong> {x.label}.
              </li>
            ))}
          </ul>
          <p className={`${styles.fine} ${styles.optional}`}>Yogurt at {money(y.price)} a tub, Aldi, December 2026.</p>
        </>
      ),
    });
  }

  // 6. Rhythm
  const r = d.rhythm;
  if (d.intro.orders >= 2) {
    const lines: ReactNode[] = [
      <>
        You ordered every <strong>{r.daysPerOrder} days</strong>{r.ordersPerWeek >= 1 ? `, or ${r.ordersPerWeek} a week` : ""}.
      </>,
      <>
        <strong>{money(r.spendPerDay)}</strong> a day, about {r.yogurtsPerDay} yogurts a day.
      </>,
    ];
    if (r.busiestDay && r.busiestDay.count >= 3) {
      lines.push(
        <>
          <strong>{r.busiestDay.date}</strong>: {r.busiestDay.count} orders in one day. Are you okay?
        </>,
      );
    }
    if (r.burst && r.burst.count >= 3) {
      lines.push(
        <>
          {r.burst.count} orders inside one hour on {r.burst.date}. Speedrun.
        </>,
      );
    }
    if (r.longestStreakWeeks >= 3) {
      lines.push(
        <>
          Longest streak: <strong>{r.longestStreakWeeks} weeks</strong> in a row with an order.
        </>,
      );
    }
    if (r.drought && r.drought.days >= 21) {
      lines.push(
        <>
          Longest drought: <strong>{r.drought.days} days</strong> ({r.drought.from} → {r.drought.to}). We were worried.
        </>,
      );
    }
    if (r.reorder && r.reorder.times >= 2) {
      lines.push(
        <>
          You ordered {quoted(r.reorder.name)} <strong>{r.reorder.times} times</strong>. Have you considered buying more?
        </>,
      );
    }
    if (r.first) {
      lines.push(
        <>
          Your year started with {quoted(r.first.name)} on {r.first.date}.
        </>,
      );
    }
    slides.push({
      key: 'rhythm',
      theme: styles.themeRhythm,
      body: (
        <>
          <p className={styles.kicker}>Your rhythm</p>
          <ul className={styles.factList}>
            {lines.slice(0, 6).map((l, i) => (
              <li key={i} style={{ animationDelay: `${0.15 + i * 0.2}s` }}>
                {l}
              </li>
            ))}
          </ul>
        </>
      ),
    });
  }

  // 7. Relay Twin
  if (d.twin) {
    const reasons = d.twin.reasons;
    const sentence = reasons.length
      ? reasons.length === 1
        ? reasons[0]
        : `${reasons.slice(0, -1).join(', ')} and ${reasons[reasons.length - 1]}`
      : '';
    slides.push({
      key: 'twin',
      theme: styles.themeTwin,
      body: (
        <>
          <p className={styles.kicker}>Your Relay Twin</p>
          <h2 className={styles.title}>Out of everyone on Relay, you order most like</h2>
          <h1 className={styles.big}>{d.twin.name}</h1>
          {sentence && <p className={styles.line}>{sentence.charAt(0).toUpperCase() + sentence.slice(1)}.</p>}
          <p className={styles.joke}>
            {d.twin.closeness === 'close'
              ? 'Separated at birth.'
              : d.twin.closeness === 'similar'
                ? 'Same cart, different name.'
                : 'Opposites attract.'}
          </p>
        </>
      ),
    });
  }

  // Finale: the summary that the PNG mirrors.
  slides.push({
    key: 'wrap',
    theme: styles.themeIntro,
    body: (
      <>
        <p className={styles.kicker}>That&apos;s a wrap</p>
        <h2 className={styles.title}>{d.firstName}&apos;s {d.year} in Relay</h2>
        <dl className={styles.summary}>
          <div>
            <dt>Orders</dt>
            <dd>{int(d.intro.orders)}</dd>
          </div>
          <div>
            <dt>Requested</dt>
            <dd>{wholeDollars(d.damage.total)}</dd>
          </div>
          {d.vendors.top[0] && (
            <div>
              <dt>Top vendor</dt>
              <dd>{d.vendors.top[0].name}</dd>
            </div>
          )}
          <div>
            <dt>Yogurt tubs</dt>
            <dd>{int(d.yogurt.tubs)}</dd>
          </div>
          {d.clock.busiestMonth && (
            <div>
              <dt>Peak month</dt>
              <dd>{d.clock.busiestMonth.month}</dd>
            </div>
          )}
          {d.twin && (
            <div>
              <dt>Relay Twin</dt>
              <dd>{d.twin.name}</dd>
            </div>
          )}
        </dl>
        {downloadButton}
      </>
    ),
  });

  return slides;
}

export default function Wrapped() {
  const router = useRouter();
  const { data, error, isLoading } = useSWR<WrappedData>('/api/wrapped', fetcher, { revalidateOnFocus: false });
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const pressStart = useRef(0);
  const { data: session } = useSession();

  // Opening Wrapped counts as having seen the "check out Wrapped" pop-up.
  useEffect(() => {
    if (data) markWrappedPromptSeen(session?.user?.email);
  }, [data, session?.user?.email]);

  const onDownload = useCallback(async () => {
    if (!data) return;
    setDownloading(true);
    try {
      await downloadSummaryPng(data);
    } catch (e) {
      console.error('Could not draw the Wrapped card:', e);
    } finally {
      setDownloading(false);
    }
  }, [data]);

  const slides = useMemo(() => (data ? buildSlides(data, onDownload, downloading) : []), [data, onDownload, downloading]);
  const last = slides.length - 1;

  const go = useCallback(
    (delta: number) => setIndex((i) => Math.max(0, Math.min(last, i + delta))),
    [last],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'Escape') router.push('/');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, router]);

  if (isLoading || (!data && !error)) {
    return (
      <div className={`${styles.stage} ${styles.themeIntro}`}>
        <div className={styles.center}>
          <p className={styles.kicker}>Relay Wrapped</p>
          <h2 className={styles.title}>Counting your yogurt…</h2>
        </div>
      </div>
    );
  }

  if (error || !data) {
    const status = error instanceof FetchError ? error.status : 0;
    return (
      <div className={`${styles.stage} ${styles.themeIntro}`}>
        <div className={styles.center}>
          <p className={styles.kicker}>Relay Wrapped</p>
          <h2 className={styles.title}>
            {status === 401 ? 'Sign in to see your Wrapped.' : 'Something went wrong wrapping your year.'}
          </h2>
          <Link className={styles.download} href="/">
            Back to Relay
          </Link>
        </div>
      </div>
    );
  }

  const slide = slides[Math.min(index, last)];

  return (
    <div
      className={`${styles.stage} ${slide.theme}`}
      onPointerDown={() => {
        pressStart.current = Date.now();
        setPaused(true);
      }}
      onPointerUp={(e) => {
        setPaused(false);
        if (Date.now() - pressStart.current > HOLD_MS) return; // it was a hold, not a tap
        const rect = e.currentTarget.getBoundingClientRect();
        go(e.clientX - rect.left < rect.width / 3 ? -1 : 1);
      }}
      onPointerLeave={() => setPaused(false)}
      onPointerCancel={() => setPaused(false)} // a scroll gesture took over the touch
      onContextMenu={(e) => e.preventDefault()} // long-press holds the story, not a menu
    >
      <div className={styles.progress}>
        {slides.map((s, i) => (
          <div key={s.key} className={styles.progressTrack}>
            <div
              key={i === index ? `active-${index}` : s.key}
              className={`${styles.progressFill} ${i < index ? styles.progressDone : ''} ${i === index ? styles.progressActive : ''}`}
              style={
                i === index
                  ? {
                      animationDuration: `${SLIDE_MS}ms`,
                      animationPlayState: paused ? 'paused' : 'running',
                    }
                  : undefined
              }
              onAnimationEnd={i === index && index < last ? () => go(1) : undefined}
            />
          </div>
        ))}
      </div>

      <Link
        href="/"
        className={styles.close}
        aria-label="Close Wrapped"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
      >
        <X size={22} />
      </Link>

      <div key={slide.key} className={styles.slide}>
        {slide.body}
      </div>

      <p className={styles.hint}>
        {index + 1} / {slides.length} · {index < last ? 'tap to continue' : 'tap × to close'}
      </p>
    </div>
  );
}
