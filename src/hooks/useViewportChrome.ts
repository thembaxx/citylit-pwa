import { useEffect, useState } from 'react';
import { COMPACT_BREAKPOINT_PX } from '../lib/motion';

function readInitialCompact(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia?.('(max-height: 560px)').matches) return true;
    const stored = window.localStorage.getItem('cl-compact');
    if (stored === '0' || stored === '1') return stored === '1';
    return window.matchMedia?.(`(max-width: ${COMPACT_BREAKPOINT_PX}px)`).matches ?? false;
  } catch {
    return false;
  }
}

export function useViewportChrome() {
  const [compact, setCompact] = useState(readInitialCompact);

  // Keep compact mode in step with viewport changes. Short screens always
  // collapse the card; outside that case an explicit user choice wins.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const narrow = window.matchMedia(`(max-width: ${COMPACT_BREAKPOINT_PX}px)`);
    const short = window.matchMedia('(max-height: 560px)');
    const syncCompact = () => {
      if (short.matches) {
        setCompact(true);
        return;
      }
      try {
        const stored = window.localStorage.getItem('cl-compact');
        if (stored === '0' || stored === '1') {
          setCompact(stored === '1');
          return;
        }
      } catch {
        // Ignore storage failures.
      }
      setCompact(narrow.matches);
    };
    syncCompact();
    narrow.addEventListener('change', syncCompact);
    short.addEventListener('change', syncCompact);
    return () => {
      narrow.removeEventListener('change', syncCompact);
      short.removeEventListener('change', syncCompact);
    };
  }, []);

  // Publish how much of the visual viewport the on-screen keyboard covers.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const publish = () => {
      const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      document.documentElement.style.setProperty('--cl-kbd-inset', `${Math.round(inset)}px`);
    };
    publish();
    vv.addEventListener('resize', publish);
    vv.addEventListener('scroll', publish);
    window.addEventListener('resize', publish);
    return () => {
      vv.removeEventListener('resize', publish);
      vv.removeEventListener('scroll', publish);
      window.removeEventListener('resize', publish);
      document.documentElement.style.removeProperty('--cl-kbd-inset');
    };
  }, []);

  return { compact, setCompact };
}
