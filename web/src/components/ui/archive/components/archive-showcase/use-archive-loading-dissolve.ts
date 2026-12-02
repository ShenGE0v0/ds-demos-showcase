import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import {
  MIST_HIDE_DURATION_MS,
  MIST_RETURN_DURATION_MS,
  MIST_SWITCH_DURATION_MS,
  applyMistEtchDissolve,
  bindEtchMask,
  clamp01,
  clearMistEtchStyles,
  easeMistReveal,
  easeOutQuad,
} from '../../mist-etch-dissolve';
import { useEtchMaskHandle } from './shared';

interface UseArchiveLoadingDissolveOptions {
  uid: string;
  label: string;
  hiding: boolean;
  reducedMotion: boolean;
  animateOnMount: boolean;
  onHideComplete?: () => void;
}

export function useArchiveLoadingDissolve({
  uid,
  label,
  hiding,
  reducedMotion,
  animateOnMount,
  onHideComplete,
}: UseArchiveLoadingDissolveOptions) {
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const glyphRef = useRef<SVGSVGElement | null>(null);
  const titleRef = useRef<HTMLSpanElement | null>(null);
  const statusOutRef = useRef<HTMLSpanElement | null>(null);
  const statusInRef = useRef<HTMLSpanElement | null>(null);

  const glyphMask = useEtchMaskHandle(`loading-glyph-mist-${uid}`, 5, 5, 149);
  const titleMask = useEtchMaskHandle(`loading-title-mist-${uid}`, 10, 4, 263);
  const statusOutMask = useEtchMaskHandle(`loading-status-out-mist-${uid}`, 10, 4, 293);
  const statusInMask = useEtchMaskHandle(`loading-status-in-mist-${uid}`, 10, 4, 389);

  const activeLabelRef = useRef(label);
  const outgoingLabelRef = useRef('');
  const mountedRef = useRef(false);
  const hidingStartedRef = useRef(false);
  const hideCompletedRef = useRef(false);
  const onHideCompleteRef = useRef(onHideComplete);
  onHideCompleteRef.current = onHideComplete;

  const revealRafRef = useRef(0);
  const revealActiveRef = useRef(false);
  const revealStartRef = useRef(0);

  const switchRafRef = useRef(0);
  const outActiveRef = useRef(false);
  const inActiveRef = useRef(false);
  const outStartRef = useRef(0);
  const outDurationRef = useRef(Math.round(MIST_SWITCH_DURATION_MS * 0.62));
  const inStartRef = useRef(0);
  const inDelayRef = useRef(Math.round(MIST_SWITCH_DURATION_MS * 0.14));
  const inDurationRef = useRef(
    MIST_SWITCH_DURATION_MS - Math.round(MIST_SWITCH_DURATION_MS * 0.14),
  );

  const hideRafRef = useRef(0);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const clearAllStyles = useCallback(() => {
    clearMistEtchStyles(glyphRef.current as unknown as HTMLElement | undefined);
    clearMistEtchStyles(titleRef.current ?? undefined);
    clearMistEtchStyles(statusOutRef.current ?? undefined);
    clearMistEtchStyles(statusInRef.current ?? undefined);
    if (bodyRef.current) {
      bodyRef.current.dataset.dissolving = 'false';
    }
  }, []);

  const clearOutgoing = useCallback(() => {
    outActiveRef.current = false;
    outgoingLabelRef.current = '';
    clearMistEtchStyles(statusOutRef.current ?? undefined);
    if (statusOutRef.current) {
      statusOutRef.current.hidden = true;
      statusOutRef.current.textContent = '';
    }
  }, []);

  const stopReveal = useCallback(() => {
    if (revealRafRef.current) {
      cancelAnimationFrame(revealRafRef.current);
      revealRafRef.current = 0;
    }
    revealActiveRef.current = false;
    clearMistEtchStyles(glyphRef.current as unknown as HTMLElement | undefined);
    clearMistEtchStyles(titleRef.current ?? undefined);
    clearMistEtchStyles(statusInRef.current ?? undefined);
    if (bodyRef.current && !outActiveRef.current && !inActiveRef.current) {
      bodyRef.current.dataset.dissolving = 'false';
    }
  }, []);

  const stopSwitch = useCallback(() => {
    if (switchRafRef.current) {
      cancelAnimationFrame(switchRafRef.current);
      switchRafRef.current = 0;
    }
    inActiveRef.current = false;
    clearMistEtchStyles(statusInRef.current ?? undefined);
    clearOutgoing();
    if (bodyRef.current && !revealActiveRef.current) {
      bodyRef.current.dataset.dissolving = 'false';
    }
  }, [clearOutgoing]);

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

  const applyRevealProgress = useCallback(
    (eased: number) => {
      const glyphEl = glyphRef.current as unknown as HTMLElement | undefined;
      const titleEl = titleRef.current ?? undefined;
      const statusEl = statusInRef.current ?? undefined;
      applyMistEtchDissolve(glyphEl, glyphMask.getHandle(), clamp01(eased / 0.76), false, 'icon');
      applyMistEtchDissolve(
        titleEl,
        titleMask.getHandle(),
        clamp01((eased - 0.12) / 0.82),
        false,
        'text',
      );
      applyMistEtchDissolve(
        statusEl,
        statusInMask.getHandle(),
        clamp01((eased - 0.2) / 0.8),
        false,
        'text',
      );
    },
    [glyphMask, statusInMask, titleMask],
  );

  const applySwitchOut = useCallback(
    (eased: number) => {
      applyMistEtchDissolve(
        statusOutRef.current ?? undefined,
        statusOutMask.getHandle(),
        clamp01(eased),
        true,
        'text',
        'switch',
      );
    },
    [statusOutMask],
  );

  const applySwitchIn = useCallback(
    (eased: number) => {
      applyMistEtchDissolve(
        statusInRef.current ?? undefined,
        statusInMask.getHandle(),
        clamp01(eased),
        false,
        'text',
        'switch',
      );
    },
    [statusInMask],
  );

  const stepReveal = useCallback(
    (now: number) => {
      revealRafRef.current = 0;
      if (!revealActiveRef.current) return;
      const raw = clamp01((now - revealStartRef.current) / MIST_RETURN_DURATION_MS);
      applyRevealProgress(easeMistReveal(raw));
      if (raw >= 1) {
        stopReveal();
        return;
      }
      revealRafRef.current = requestAnimationFrame(stepReveal);
    },
    [applyRevealProgress, stopReveal],
  );

  const stepSwitch = useCallback(
    (now: number) => {
      switchRafRef.current = 0;
      if (outActiveRef.current) {
        const rawOut = clamp01((now - outStartRef.current) / outDurationRef.current);
        applySwitchOut(easeOutQuad(rawOut));
        if (rawOut >= 1) {
          clearOutgoing();
        }
      }
      if (inActiveRef.current) {
        const elapsed = now - inStartRef.current - inDelayRef.current;
        const rawIn = elapsed <= 0 ? 0 : clamp01(elapsed / inDurationRef.current);
        applySwitchIn(easeMistReveal(rawIn));
        if (rawIn >= 1) {
          inActiveRef.current = false;
          clearMistEtchStyles(statusInRef.current ?? undefined);
        }
      }
      if (outActiveRef.current || inActiveRef.current) {
        switchRafRef.current = requestAnimationFrame(stepSwitch);
      } else {
        stopSwitch();
      }
    },
    [applySwitchIn, applySwitchOut, clearOutgoing, stopSwitch],
  );

  useLayoutEffect(() => {
    if (statusInRef.current && !mountedRef.current) {
      statusInRef.current.textContent = label;
      activeLabelRef.current = label;
    }
  }, [label]);

  useEffect(() => {
    if (mountedRef.current) return;
    mountedRef.current = true;
    if (!animateOnMount || reducedMotion || document.hidden || hiding) {
      return;
    }
    const glyphEl = glyphRef.current as unknown as HTMLElement | undefined;
    const titleEl = titleRef.current ?? undefined;
    const statusEl = statusInRef.current ?? undefined;
    const gHandle = glyphMask.getHandle();
    const tHandle = titleMask.getHandle();
    const sHandle = statusInMask.getHandle();
    if (!gHandle || !tHandle || !sHandle) return;

    revealActiveRef.current = true;
    revealStartRef.current = performance.now();
    if (bodyRef.current) bodyRef.current.dataset.dissolving = 'true';
    bindEtchMask(glyphEl, gHandle);
    bindEtchMask(titleEl, tHandle);
    bindEtchMask(statusEl, sHandle);
    applyRevealProgress(0);
    revealRafRef.current = requestAnimationFrame(stepReveal);
  }, [
    animateOnMount,
    applyRevealProgress,
    glyphMask,
    hiding,
    reducedMotion,
    statusInMask,
    stepReveal,
    titleMask,
  ]);

  useEffect(() => {
    if (!mountedRef.current) return;
    if (label === activeLabelRef.current) {
      if (reducedMotion && (outActiveRef.current || inActiveRef.current)) {
        stopSwitch();
      }
      return;
    }
    const prevLabel = activeLabelRef.current;
    activeLabelRef.current = label;

    if (hidingStartedRef.current) {
      if (statusInRef.current) statusInRef.current.textContent = label;
      return;
    }

    if (revealActiveRef.current) {
      const revealRaw = clamp01(
        (performance.now() - revealStartRef.current) / MIST_RETURN_DURATION_MS,
      );
      if (!reducedMotion && !document.hidden && revealRaw < 0.35) {
        if (statusInRef.current) statusInRef.current.textContent = label;
        applyRevealProgress(easeMistReveal(revealRaw));
        return;
      }
      stopReveal();
    }

    if (reducedMotion || document.hidden) {
      stopSwitch();
      if (statusInRef.current) statusInRef.current.textContent = label;
      return;
    }

    const now = performance.now();
    const currentInProgress = inActiveRef.current
      ? clamp01((now - inStartRef.current - inDelayRef.current) / inDurationRef.current)
      : 1;
    const keepExistingOutgoing =
      outActiveRef.current && currentInProgress < 0.42 && Boolean(outgoingLabelRef.current);

    if (!keepExistingOutgoing && prevLabel) {
      outgoingLabelRef.current = prevLabel;
      if (statusOutRef.current) {
        statusOutRef.current.textContent = prevLabel;
        statusOutRef.current.hidden = false;
      }
      outDurationRef.current = Math.round(MIST_SWITCH_DURATION_MS * 0.62);
      outStartRef.current = now;
      outActiveRef.current = true;
      bindEtchMask(statusOutRef.current ?? undefined, statusOutMask.getHandle());
      applySwitchOut(0);
    }

    if (statusInRef.current) statusInRef.current.textContent = label;
    const stagger =
      !keepExistingOutgoing && prevLabel ? Math.round(MIST_SWITCH_DURATION_MS * 0.14) : 0;
    inDelayRef.current = stagger;
    inDurationRef.current = MIST_SWITCH_DURATION_MS - stagger;
    inStartRef.current = now;
    inActiveRef.current = true;
    bindEtchMask(statusInRef.current ?? undefined, statusInMask.getHandle());
    applySwitchIn(0);

    if (bodyRef.current) bodyRef.current.dataset.dissolving = 'true';
    if (!switchRafRef.current) {
      switchRafRef.current = requestAnimationFrame(stepSwitch);
    }
  }, [
    applyRevealProgress,
    applySwitchIn,
    applySwitchOut,
    label,
    reducedMotion,
    statusInMask,
    statusOutMask,
    stepSwitch,
    stopReveal,
    stopSwitch,
  ]);

  useEffect(() => {
    if (!hiding) {
      hidingStartedRef.current = false;
      hideCompletedRef.current = false;
      stopHide();
      if (glyphRef.current) glyphRef.current.style.removeProperty('opacity');
      if (titleRef.current) titleRef.current.style.removeProperty('opacity');
      if (statusInRef.current) statusInRef.current.style.removeProperty('opacity');
      return;
    }
    if (hidingStartedRef.current) return;
    hidingStartedRef.current = true;
    hideCompletedRef.current = false;

    stopReveal();
    stopSwitch();

    const finishHide = () => {
      if (hideCompletedRef.current) return;
      hideCompletedRef.current = true;
      stopHide();
      clearAllStyles();
      if (glyphRef.current) glyphRef.current.style.opacity = '0';
      if (titleRef.current) titleRef.current.style.opacity = '0';
      if (statusInRef.current) statusInRef.current.style.opacity = '0';
      onHideCompleteRef.current?.();
    };

    const glyphEl = glyphRef.current as unknown as HTMLElement | undefined;
    const titleEl = titleRef.current ?? undefined;
    const statusEl = statusInRef.current ?? undefined;
    const gHandle = glyphMask.getHandle();
    const tHandle = titleMask.getHandle();
    const sHandle = statusInMask.getHandle();

    if (reducedMotion || document.hidden || !gHandle || !tHandle || !sHandle) {
      finishHide();
      return;
    }

    if (bodyRef.current) bodyRef.current.dataset.dissolving = 'true';
    bindEtchMask(statusEl, sHandle, true);
    bindEtchMask(titleEl, tHandle, true);
    bindEtchMask(glyphEl, gHandle, true);

    const applyHideProgress = (eased: number) => {
      applyMistEtchDissolve(statusEl, sHandle, clamp01(eased / 0.7), true, 'text', 'state');
      applyMistEtchDissolve(titleEl, tHandle, clamp01((eased - 0.1) / 0.76), true, 'text', 'state');
      applyMistEtchDissolve(
        glyphEl,
        gHandle,
        clamp01((eased - 0.18) / 0.74),
        true,
        'icon',
        'state',
      );
    };

    applyHideProgress(0);
    const startAt = performance.now();
    const stepHide = (now: number) => {
      hideRafRef.current = 0;
      const raw = clamp01((now - startAt) / MIST_HIDE_DURATION_MS);
      applyHideProgress(easeOutQuad(raw));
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
      clearAllStyles();
    };
  }, [
    clearAllStyles,
    glyphMask,
    hiding,
    reducedMotion,
    statusInMask,
    stopHide,
    stopReveal,
    stopSwitch,
    titleMask,
  ]);

  useEffect(() => {
    return () => {
      stopReveal();
      stopSwitch();
      stopHide();
      clearAllStyles();
    };
  }, [clearAllStyles, stopHide, stopReveal, stopSwitch]);

  return {
    bodyRef,
    glyphMask,
    glyphRef,
    statusInMask,
    statusInRef,
    statusOutMask,
    statusOutRef,
    titleMask,
    titleRef,
  };
}
