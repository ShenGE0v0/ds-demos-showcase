import { useCallback, useEffect, useRef } from 'react';
import {
  MIST_HIDE_DURATION_MS,
  MIST_RETURN_DURATION_MS,
  applyMistEtchDissolve,
  bindEtchMask,
  clamp01,
  clearMistEtchStyles,
  easeMistReveal,
  easeOutQuad,
} from '../../mist-etch-dissolve';
import { useEtchMaskHandle } from './shared';

export const MIN_LOADING_DISPLAY_MS = 1250;
export const MIN_READY_HOLD_MS = 220;

interface UseArchiveLoadingDissolveOptions {
  uid: string;
  hiding: boolean;
  reducedMotion: boolean;
  animateOnMount: boolean;
  onHideComplete?: () => void;
}

export function useArchiveLoadingDissolve({
  uid,
  hiding,
  reducedMotion,
  animateOnMount,
  onHideComplete,
}: UseArchiveLoadingDissolveOptions) {
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLSpanElement | null>(null);
  const titleMask = useEtchMaskHandle(`loading-title-mist-${uid}`, 10, 4, 263);

  const hidingRef = useRef(hiding);
  hidingRef.current = hiding;
  const hidingStartedRef = useRef(false);
  const hideCompletedRef = useRef(false);
  const onHideCompleteRef = useRef(onHideComplete);
  onHideCompleteRef.current = onHideComplete;

  const revealRafRef = useRef(0);
  const hideRafRef = useRef(0);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const stopReveal = useCallback(() => {
    if (revealRafRef.current) {
      cancelAnimationFrame(revealRafRef.current);
      revealRafRef.current = 0;
    }
    clearMistEtchStyles(titleRef.current ?? undefined);
    if (bodyRef.current) {
      bodyRef.current.dataset.dissolving = 'false';
    }
  }, []);

  const stopHide = useCallback(() => {
    if (hideRafRef.current) {
      cancelAnimationFrame(hideRafRef.current);
      hideRafRef.current = 0;
    }
    if (hideTimerRef.current !== undefined) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = undefined;
    }
  }, []);

  useEffect(() => {
    if (!animateOnMount || reducedMotion || document.hidden || hidingRef.current) {
      return;
    }
    const titleEl = titleRef.current ?? undefined;
    const handle = titleMask.getHandle();
    if (!titleEl || !handle) return;

    if (bodyRef.current) bodyRef.current.dataset.dissolving = 'true';
    bindEtchMask(titleEl, handle);
    applyMistEtchDissolve(titleEl, handle, 0, false, 'text', 'state');

    const startAt = performance.now();
    const stepReveal = (now: number) => {
      revealRafRef.current = 0;
      const raw = clamp01((now - startAt) / MIST_RETURN_DURATION_MS);
      applyMistEtchDissolve(titleEl, handle, easeMistReveal(raw), false, 'text', 'state');
      if (raw >= 1) {
        stopReveal();
        return;
      }
      revealRafRef.current = requestAnimationFrame(stepReveal);
    };
    revealRafRef.current = requestAnimationFrame(stepReveal);

    return () => {
      stopReveal();
    };
  }, [animateOnMount, reducedMotion, stopReveal, titleMask]);

  useEffect(() => {
    const bodyEl = bodyRef.current;
    const titleEl = titleRef.current ?? undefined;
    if (!hiding) {
      hidingStartedRef.current = false;
      hideCompletedRef.current = false;
      stopHide();
      if (titleEl) titleEl.style.removeProperty('opacity');
      return;
    }
    if (hidingStartedRef.current) return;
    hidingStartedRef.current = true;
    hideCompletedRef.current = false;

    stopReveal();

    const finishHide = () => {
      if (hideCompletedRef.current) return;
      hideCompletedRef.current = true;
      stopHide();
      clearMistEtchStyles(titleEl);
      if (bodyEl) bodyEl.dataset.dissolving = 'false';
      if (titleEl) titleEl.style.opacity = '0';
      onHideCompleteRef.current?.();
    };

    const handle = titleMask.getHandle();
    if (reducedMotion || document.hidden || !titleEl || !handle) {
      finishHide();
      return;
    }

    if (bodyEl) bodyEl.dataset.dissolving = 'true';
    bindEtchMask(titleEl, handle, true);
    applyMistEtchDissolve(titleEl, handle, 0, true, 'text', 'state');

    const startAt = performance.now();
    const stepHide = (now: number) => {
      hideRafRef.current = 0;
      const raw = clamp01((now - startAt) / MIST_HIDE_DURATION_MS);
      applyMistEtchDissolve(titleEl, handle, easeOutQuad(raw), true, 'text', 'state');
      if (raw >= 1) {
        finishHide();
        return;
      }
      hideRafRef.current = requestAnimationFrame(stepHide);
    };
    hideRafRef.current = requestAnimationFrame(stepHide);
    hideTimerRef.current = setTimeout(finishHide, MIST_HIDE_DURATION_MS + 32);

    return () => {
      stopHide();
      clearMistEtchStyles(titleEl);
      if (bodyEl) bodyEl.dataset.dissolving = 'false';
    };
  }, [hiding, reducedMotion, stopHide, stopReveal, titleMask]);

  return {
    bodyRef,
    titleMask,
    titleRef,
  };
}
