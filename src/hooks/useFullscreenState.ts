import { useCallback, useEffect, useRef, useState } from 'react';
import { ambientAudio } from '../audio/ambientAudio';

export function useFullscreenState() {
  const [fullscreen, setFullscreen] = useState(false);
  const [idleInFullscreen, setIdleInFullscreen] = useState(false);
  const idleTimerRef = useRef<number | null>(null);

  const enterFullscreen = useCallback(() => {
    setFullscreen(true);
    if (typeof document === 'undefined' || document.fullscreenElement) return;
    try {
      const request = document.documentElement.requestFullscreen?.();
      if (request && typeof request.catch === 'function') {
        void request.catch(() => undefined);
      }
    } catch {
      // Ignore: fall back to the cinematic UI mode.
    }
  }, []);

  const exitFullscreen = useCallback(() => {
    setFullscreen(false);
    if (typeof document === 'undefined' || !document.fullscreenElement) return;
    try {
      const result = document.exitFullscreen?.();
      if (result && typeof result.catch === 'function') {
        void result.catch(() => undefined);
      }
    } catch {
      // Ignore: native fullscreen was already released.
    }
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    ambientAudio.playUi(fullscreen ? 'collapse' : 'expand');
    if (fullscreen) exitFullscreen();
    else enterFullscreen();
  }, [fullscreen, enterFullscreen, exitFullscreen]);

  // Mirror native fullscreen changes (Esc, browser UI, permission loss).
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onChange = () => {
      if (!document.fullscreenElement) setFullscreen(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // Auto-hide fullscreen chrome after brief pointer inactivity.
  useEffect(() => {
    if (!fullscreen) return undefined;
    const bump = () => {
      setIdleInFullscreen(false);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(() => setIdleInFullscreen(true), 2400);
    };
    bump();
    window.addEventListener('pointermove', bump);
    window.addEventListener('pointerdown', bump);
    return () => {
      window.removeEventListener('pointermove', bump);
      window.removeEventListener('pointerdown', bump);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, [fullscreen]);

  return {
    fullscreen,
    idleInFullscreen,
    enterFullscreen,
    exitFullscreen,
    handleToggleFullscreen,
  };
}
