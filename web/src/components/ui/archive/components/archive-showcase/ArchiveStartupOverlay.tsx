import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
} from 'react';
import { createPortal } from 'react-dom';
import {
  applyMistEtchDissolve,
  bindEtchMask,
  buildEtchMaskBuckets,
  clamp01,
  clearMistEtchStyles,
  MIST_ETCH_STRATA,
  MIST_HIDE_DURATION_MS,
  type EtchMaskHandle,
} from '../../mist-etch-dissolve';
import { Button } from '../ui';
import { ArchiveLoadingContent, type ArchiveLoadingStage } from './ArchiveLoadingContent';
import styles from './ArchiveStartupOverlay.module.css';
import { EtchMaskDefs, type DeclarativeEtchMask } from './EtchMaskDefs';

export type StartupPhase = 'empty' | 'loading' | 'waiting' | 'started' | 'error';

export interface ArchiveStartupOverlayProps {
  phase: StartupPhase;
  stage?: ArchiveLoadingStage;
  visible: boolean;
  fading: boolean;
  hideControls: boolean;
  showControls?: boolean;
  reducedMotion: boolean;
  error?: unknown;
  onEnter: () => void;
  onReconnect?: () => void;
  portalTarget?: HTMLElement | null;
}

export function ArchiveStartupOverlay({
  phase,
  stage,
  visible,
  fading,
  hideControls,
  showControls = true,
  reducedMotion,
  error,
  onEnter,
  onReconnect,
  portalTarget,
}: ArchiveStartupOverlayProps) {
  const inlineRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);
  rootRef.current = portalTarget ?? inlineRef.current;

  const rawId = useId();
  const maskId = useMemo(
    () => `archive-startup-etch-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`,
    [rawId],
  );
  const maskBuckets = useMemo(() => buildEtchMaskBuckets(28, 12, 41), []);
  const maskRef = useRef<SVGMaskElement | null>(null);
  const pathRefs = useRef<(SVGPathElement | null)[]>([]);
  const etchMask = useMemo<DeclarativeEtchMask>(
    () => ({
      id: maskId,
      buckets: maskBuckets,
      maskRef,
      pathRefs,
    }),
    [maskId, maskBuckets],
  );

  const resolvedStage: ArchiveLoadingStage =
    stage ?? (phase === 'waiting' || phase === 'started' ? 'ready' : 'model');

  useLayoutEffect(() => {
    const el = portalTarget;
    if (!el) return;
    el.hidden = !visible;
    el.inert = fading || !visible;
    if (!visible) return;
    const dataEntry =
      phase === 'empty'
        ? 'empty'
        : phase === 'error'
          ? 'error'
          : phase === 'waiting'
            ? 'waiting'
            : phase === 'started'
              ? 'started'
              : 'loading';
    const classes = [
      styles.loading,
      fading ? styles.loaded : '',
      fading ? 'loaded' : '',
      reducedMotion ? styles.reduceMotion : '',
    ]
      .filter(Boolean)
      .join(' ');
    el.className = classes;
    el.dataset.entry = dataEntry;
    if (phase === 'empty') {
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'false');
      el.setAttribute('aria-labelledby', 'empty-archive-title');
      el.removeAttribute('aria-describedby');
      el.removeAttribute('aria-label');
    } else if (phase === 'error') {
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-labelledby', 'startup-error-title');
      el.setAttribute('aria-describedby', 'startup-error-help');
      el.removeAttribute('aria-label');
    } else if (showControls) {
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-label', '进入 DeepDemos 档案终端');
      el.removeAttribute('aria-labelledby');
      el.removeAttribute('aria-describedby');
    } else {
      el.setAttribute('role', 'status');
      el.removeAttribute('aria-modal');
      el.setAttribute('aria-label', '正在加载档案场景');
      el.removeAttribute('aria-labelledby');
      el.removeAttribute('aria-describedby');
    }
  }, [portalTarget, phase, visible, fading, reducedMotion, showControls]);

  useEffect(() => {
    if (!portalTarget || !visible || !showControls || phase === 'empty' || phase === 'error') {
      return;
    }
    const waiting = phase === 'waiting';
    const onClick = (e: globalThis.MouseEvent) => {
      e.stopPropagation();
      if (waiting) onEnter();
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Enter' || e.key === ' ') {
        if (waiting) {
          e.preventDefault();
          onEnter();
        }
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        const btn = portalTarget.querySelector<HTMLButtonElement>('.entry-start');
        if (btn && !btn.disabled) btn.focus();
      }
    };
    portalTarget.addEventListener('click', onClick);
    portalTarget.addEventListener('keydown', onKeyDown);
    return () => {
      portalTarget.removeEventListener('click', onClick);
      portalTarget.removeEventListener('keydown', onKeyDown);
    };
  }, [portalTarget, visible, phase, onEnter, showControls]);

  useEffect(() => {
    const root = inlineRef.current;
    if (!root) return;
    root.inert = fading;
  }, [fading]);

  useEffect(() => {
    if (!visible) return;
    const root = portalTarget ?? inlineRef.current;
    if (!root) return;
    if (showControls && phase === 'waiting' && !fading) {
      root.querySelector<HTMLButtonElement>('.entry-start')?.focus({
        preventScroll: true,
      });
    } else if (phase === 'error') {
      root.querySelector<HTMLButtonElement>('.error-state .entry-start')?.focus({
        preventScroll: true,
      });
    }
  }, [portalTarget, phase, fading, visible, showControls]);

  useEffect(() => {
    const el = contentRef.current ?? undefined;
    if (!el) return;
    if (!visible || !fading || phase === 'empty' || phase === 'error') {
      clearMistEtchStyles(el);
      return;
    }
    const maskEl = maskRef.current;
    const paths = pathRefs.current.filter((p): p is SVGPathElement => Boolean(p));
    if (reducedMotion || document.hidden || !maskEl || paths.length !== MIST_ETCH_STRATA) {
      clearMistEtchStyles(el);
      el.style.opacity = '0';
      return () => {
        clearMistEtchStyles(el);
      };
    }

    const handle: EtchMaskHandle = {
      id: maskId,
      mask: maskEl,
      paths,
      opacities: new Float32Array(MIST_ETCH_STRATA).fill(1),
    };
    bindEtchMask(el, handle, true);
    applyMistEtchDissolve(el, handle, 0, true, 'text', 'state');

    let rafId = 0;
    const startAt = performance.now();
    const tick = (now: number) => {
      const progress = clamp01((now - startAt) / MIST_HIDE_DURATION_MS);
      applyMistEtchDissolve(el, handle, progress, true, 'text', 'state');
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        clearMistEtchStyles(el);
        el.style.opacity = '0';
        rafId = 0;
      }
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      clearMistEtchStyles(el);
    };
  }, [fading, maskId, phase, reducedMotion, visible]);

  if (!visible) return null;

  let body: ReactElement;
  if (phase === 'empty') {
    body = (
      <div className={styles.emptyState} role="status">
        <h1 id="empty-archive-title">暂无档案</h1>
        <p>当前没有可浏览的作品。</p>
      </div>
    );
  } else if (phase === 'error') {
    const reason =
      error instanceof Error && error.message ? error.message : String(error ?? '未知错误');
    body = (
      <>
        <i className={styles.loadingBar} hidden aria-hidden="true" />
        <div className={`error-state ${styles.errorState}`}>
          <strong id="startup-error-title">CONNECTION INTERRUPTED</strong>
          <p id="startup-error-help">
            档案终端未能载入。请检查网络和浏览器硬件加速设置，然后重新连接。
          </p>
          <p className={`error-detail ${styles.errorDetail}`}>{reason}</p>
          <Button
            className={`entry-start ${styles.errorReconnect}`}
            onClick={() => {
              if (onReconnect) onReconnect();
              else location.reload();
            }}
          >
            RECONNECT →
          </Button>
        </div>
      </>
    );
  } else {
    const waiting = phase === 'waiting';
    body = (
      <>
        <EtchMaskDefs masks={[etchMask]} />
        <ArchiveLoadingContent ref={contentRef} stage={resolvedStage}>
          {showControls ? (
            <div
              className={`entry-controls ${styles.entryControls}`}
              style={hideControls ? { visibility: 'hidden' } : undefined}
            >
              <Button
                className={`entry-start ${styles.entryStart}`}
                disabled={!waiting}
                onClick={(e) => {
                  e.stopPropagation();
                  if (waiting) onEnter();
                }}
              >
                {waiting ? '点击进入 →' : '正在准备终端…'}
              </Button>
              <p className={`entry-status ${styles.entryStatus}`} role="status">
                {waiting ? '轻触屏幕或按 Enter 开始' : '资源就绪后即可进入'}
              </p>
            </div>
          ) : null}
        </ArchiveLoadingContent>
      </>
    );
  }

  if (portalTarget) {
    return createPortal(body, portalTarget);
  }

  const waiting = phase === 'waiting';
  const dataEntry =
    phase === 'empty'
      ? 'empty'
      : phase === 'error'
        ? 'error'
        : phase === 'waiting'
          ? 'waiting'
          : phase === 'started'
            ? 'started'
            : 'loading';
  const classes = [
    styles.loading,
    fading ? styles.loaded : '',
    fading ? 'loaded' : '',
    reducedMotion ? styles.reduceMotion : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (phase === 'empty') {
    return (
      <div
        id="loading"
        ref={inlineRef}
        className={classes}
        data-entry="empty"
        aria-labelledby="empty-archive-title"
      >
        {body}
      </div>
    );
  }

  if (phase === 'error') {
    return (
      <div
        id="loading"
        ref={inlineRef}
        className={classes}
        data-entry="error"
        role="dialog"
        aria-modal="true"
        aria-labelledby="startup-error-title"
        aria-describedby="startup-error-help"
      >
        {body}
      </div>
    );
  }

  if (!showControls) {
    return (
      <div
        id="loading"
        ref={inlineRef}
        className={classes}
        role="status"
        aria-label="正在加载档案场景"
        data-entry={dataEntry}
      >
        {body}
      </div>
    );
  }

  return (
    <div
      id="loading"
      ref={inlineRef}
      className={classes}
      role="dialog"
      aria-modal="true"
      aria-label="进入 DeepDemos 档案终端"
      data-entry={dataEntry}
      onClick={(e: MouseEvent<HTMLDivElement>) => {
        e.stopPropagation();
        if (waiting) onEnter();
      }}
      onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
        e.stopPropagation();
        if (e.key === 'Enter' || e.key === ' ') {
          if (waiting) {
            e.preventDefault();
            onEnter();
          }
          return;
        }
        if (e.key === 'Tab') {
          e.preventDefault();
          const btn = inlineRef.current?.querySelector<HTMLButtonElement>('.entry-start');
          if (btn && !btn.disabled) btn.focus();
        }
      }}
    >
      {body}
    </div>
  );
}
