'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Gift, X } from 'lucide-react';
import styles from './wrapped-prompt.module.css';

// The pop-up shows once per person per year: any answer (yes, skip, ×, Escape,
// tapping outside) or a visit to /wrapped marks it seen. Stored in this browser.
function seenKey(email: string, year: number) {
  return `relay-wrapped-prompt:${year}:${email.toLowerCase()}`;
}

export function markWrappedPromptSeen(email: string | null | undefined, year = new Date().getFullYear()) {
  if (!email) return;
  try {
    localStorage.setItem(seenKey(email, year), new Date().toISOString());
  } catch {
    // Private mode or storage full: worst case the pop-up shows again.
  }
}

export default function WrappedPrompt({ email }: { email: string | null | undefined }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const primary = useRef<HTMLButtonElement>(null);
  const year = new Date().getFullYear();

  useEffect(() => {
    if (!email || new Date().getMonth() !== 11 || pathname === '/wrapped') return;
    try {
      if (!localStorage.getItem(seenKey(email, year))) setOpen(true);
    } catch {
      // No storage: don't nag on every page.
    }
  }, [email, pathname, year]);

  useEffect(() => {
    if (!open) return;
    primary.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  function close() {
    markWrappedPromptSeen(email, year);
    setOpen(false);
  }

  function go() {
    close();
    router.push('/wrapped');
  }

  return (
    <div className={styles.overlay} onClick={close}>
      <div
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="wrapped-prompt-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className={styles.close} onClick={close} aria-label="Close">
          <X size={18} />
        </button>
        <div className={styles.art} aria-hidden>
          <Gift size={30} />
        </div>
        <p className={styles.kicker}>Relay Wrapped {year}</p>
        <h2 id="wrapped-prompt-title" className={styles.title}>
          Your year in orders is ready.
        </h2>
        <p className={styles.text}>
          Your top vendors, your latest-night order, how much you spent, and your Relay Twin.
        </p>
        <div className={styles.buttons}>
          <button type="button" ref={primary} className={styles.primary} onClick={go}>
            Show me
          </button>
          <button type="button" className={styles.secondary} onClick={close}>
            Skip
          </button>
        </div>
        <p className={styles.hint}>It&apos;s in the sidebar all December.</p>
      </div>
    </div>
  );
}
