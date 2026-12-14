import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MutableRefObject,
  type SyntheticEvent,
} from 'react';
import type { ArchiveRecord } from '../../data';
import { MistDissolveSurface } from '../../mist-dissolve-surface';
import { MIST_HIDE_DURATION_MS, MIST_RETURN_DURATION_MS } from '../../mist-etch-dissolve';
import { sanitizeHttpUrl } from '../../url';
import { DetailPaperActions } from './DetailPaperActions';
import { DetailPaperRating } from './DetailPaperRating';
import styles from './DetailPaperPanel.module.css';

const DETAIL_SETTLE_FALLBACK_MS = 2200;

export interface DetailPaperPanelProps {
  visible: boolean;
  record: ArchiveRecord | undefined;
  promptText: string;
  animated: boolean;
  modalSiblingsInert: boolean;
  sceneContainerRef?: MutableRefObject<HTMLDivElement | null>;
  onCopyPrompt: () => void;
  onReturnFocusToScene: () => void;
}

function resolveHostLabel(source: string | undefined): string {
  if (!source) return 'DEEPDEMOS ARCHIVE RECORD';
  try {
    return new URL(source).hostname || 'DEEPDEMOS ARCHIVE RECORD';
  } catch {
    return source;
  }
}

/**
 * 横屏 3D 详情特写右侧平行暖棉纸档案单。
 *
 * 替代原嵌在 3D 斜透视玻璃内的 Canvas 详情覆盖页：保留双层模切暖棉纸质感，
 * 以与屏幕完全平行的 2D 锐利排版承载阅读、原生拖选复制与滚动，
 * 并沿用 DESIGN.md 720ms 入场凝结 / 820ms 离场消散的微蚀动效。
 */
export function DetailPaperPanel({
  visible,
  record,
  promptText,
  animated,
  modalSiblingsInert,
  sceneContainerRef,
  onCopyPrompt,
  onReturnFocusToScene,
}: DetailPaperPanelProps) {
  const panelRef = useRef<HTMLElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const headRef = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const footRef = useRef<HTMLElement | null>(null);
  const surfaceRef = useRef<MistDissolveSurface | null>(null);
  const lastVisibleRef = useRef(false);
  const copiedTimerRef = useRef(0);
  const settleObserverRef = useRef<MutationObserver | null>(null);
  const settleTimerRef = useRef(0);
  const [copiedRecordId, setCopiedRecordId] = useState<string | null>(null);

  // 退场期间保留上一份有效作品数据，避免 820ms 微蚀消散中途文字闪空。
  const [renderedRecord, setRenderedRecord] = useState<ArchiveRecord | undefined>(record);
  const [renderedPrompt, setRenderedPrompt] = useState(promptText);
  if (visible && record && (record !== renderedRecord || promptText !== renderedPrompt)) {
    setRenderedRecord(record);
    setRenderedPrompt(promptText);
  }

  const clearCopied = useCallback(() => {
    if (copiedTimerRef.current) {
      window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = 0;
    }
    setCopiedRecordId(null);
  }, []);

  const clearSettleWait = useCallback(() => {
    if (settleObserverRef.current) {
      settleObserverRef.current.disconnect();
      settleObserverRef.current = null;
    }
    if (settleTimerRef.current) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = 0;
    }
  }, []);

  useEffect(() => clearCopied, [clearCopied]);
  useEffect(() => clearSettleWait, [clearSettleWait]);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    clearCopied();
  }, [record?.id, clearCopied]);

  useLayoutEffect(() => {
    const panelEl = panelRef.current;
    if (!panelEl) return;
    if (panelEl.dataset.visibility === undefined) {
      panelEl.dataset.visibility = 'hidden';
      panelEl.hidden = true;
    }
  }, []);

  useEffect(() => {
    const panelEl = panelRef.current;
    const sheetEl = sheetRef.current;
    const headEl = headRef.current;
    const bodyEl = bodyRef.current;
    const footEl = footRef.current;
    if (!panelEl || !sheetEl || !headEl || !bodyEl || !footEl) return;

    const surface = new MistDissolveSurface({
      svgHost: panelEl,
      revealDuration: MIST_RETURN_DURATION_MS,
      hideDuration: MIST_HIDE_DURATION_MS,
      blocks: [
        {
          el: sheetEl,
          variant: 'cover',
          cols: 14,
          rows: 9,
          delay: 0,
          span: 0.78,
          hideDelay: 0.12,
          hideSpan: 0.88,
        },
        {
          el: headEl,
          variant: 'text',
          cols: 10,
          rows: 3,
          delay: 0.08,
          span: 0.72,
          hideDelay: 0.04,
          hideSpan: 0.76,
        },
        {
          el: bodyEl,
          variant: 'text',
          cols: 12,
          rows: 6,
          delay: 0.14,
          span: 0.76,
          hideDelay: 0,
          hideSpan: 0.8,
        },
        {
          el: footEl,
          variant: 'text',
          cols: 8,
          rows: 2,
          delay: 0.22,
          span: 0.72,
          hideDelay: 0,
          hideSpan: 0.72,
        },
      ],
    });
    surfaceRef.current = surface;
    return () => {
      surface.dispose();
      surfaceRef.current = null;
    };
  }, []);

  useEffect(() => {
    const panelEl = panelRef.current;
    const surface = surfaceRef.current;
    if (!panelEl || !surface) return;

    const shouldShow = visible && Boolean(record);
    if (shouldShow === lastVisibleRef.current) {
      if (shouldShow && !panelEl.hidden) {
        panelEl.inert = modalSiblingsInert;
      } else if (!shouldShow) {
        panelEl.inert = true;
      }
      return;
    }
    lastVisibleRef.current = shouldShow;
    const canAnimate = animated && !document.hidden;

    const beginReveal = () => {
      clearSettleWait();
      if (!lastVisibleRef.current) return;
      panelEl.hidden = false;
      panelEl.inert = modalSiblingsInert;
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
      if (!canAnimate) {
        surface.finish();
        panelEl.dataset.visibility = 'visible';
        return;
      }
      panelEl.dataset.visibility = 'revealing';
      surface.reveal(true, () => {
        if (!lastVisibleRef.current) return;
        panelEl.dataset.visibility = 'visible';
      });
    };

    if (shouldShow) {
      clearSettleWait();
      const sceneEl = sceneContainerRef?.current;
      const shouldWaitSettle =
        canAnimate && Boolean(sceneEl) && sceneEl?.dataset.detailSettled !== 'true';
      if (!shouldWaitSettle) {
        beginReveal();
        return;
      }
      // 档案卡匣与镜头尚未完全就位：保持隐藏并监听就位标记，待彻底静止后再微蚀入场。
      panelEl.hidden = true;
      panelEl.inert = true;
      panelEl.dataset.visibility = 'hidden';
      const observer = new MutationObserver(() => {
        if (sceneEl?.dataset.detailSettled === 'true') {
          beginReveal();
        }
      });
      observer.observe(sceneEl as HTMLDivElement, {
        attributes: true,
        attributeFilter: ['data-detail-settled'],
      });
      settleObserverRef.current = observer;
      settleTimerRef.current = window.setTimeout(beginReveal, DETAIL_SETTLE_FALLBACK_MS);
      return;
    }

    clearSettleWait();
    const wasAlreadyHidden = panelEl.hidden || panelEl.dataset.visibility === 'hidden';
    // 退场中的面板立刻禁止交互与聚焦，若焦点仍在面板内则先交还场景。
    if (panelEl.contains(document.activeElement)) {
      onReturnFocusToScene();
    }
    panelEl.inert = true;
    clearCopied();
    if (!canAnimate || wasAlreadyHidden) {
      surface.finish();
      panelEl.dataset.visibility = 'hidden';
      panelEl.hidden = true;
      return;
    }
    panelEl.dataset.visibility = 'hiding';
    surface.hide(true, () => {
      if (lastVisibleRef.current) return;
      panelEl.dataset.visibility = 'hidden';
      panelEl.hidden = true;
    });
  }, [
    visible,
    record,
    animated,
    modalSiblingsInert,
    sceneContainerRef,
    clearCopied,
    clearSettleWait,
    onReturnFocusToScene,
  ]);

  const activeRecord = visible ? record : renderedRecord;
  const activePrompt = visible ? promptText : renderedPrompt;
  const sourceUrl = activeRecord ? sanitizeHttpUrl(activeRecord.source) : '';
  const category = (activeRecord?.category ?? '').replace(/\s+/gu, ' ').trim();
  const description = activeRecord?.abstract?.trim() || '暂无作品简介。';
  const hostLabel = resolveHostLabel(activeRecord?.source);
  const copied = Boolean(activeRecord && copiedRecordId === activeRecord.id);

  const handleCopy = () => {
    if (!activePrompt || !activeRecord) return;
    onCopyPrompt();
    clearCopied();
    setCopiedRecordId(activeRecord.id);
    copiedTimerRef.current = window.setTimeout(() => {
      copiedTimerRef.current = 0;
      setCopiedRecordId(null);
    }, 1800);
  };

  // 纸页内滚动与划选文字不穿透给背后 3D 画布，避免误旋转卡匣或切档。
  const stopCanvasEvent = (event: SyntheticEvent) => {
    event.stopPropagation();
  };

  return (
    <aside
      ref={panelRef}
      data-testid="detail-paper-panel"
      className={styles.panel}
      aria-label={activeRecord ? `${activeRecord.title} 档案详情` : '档案详情'}
      onPointerDown={stopCanvasEvent}
      onPointerMove={stopCanvasEvent}
      onWheel={stopCanvasEvent}
    >
      <div ref={sheetRef} className={styles.sheet}>
        <div className={styles.inner}>
          <header ref={headRef} className={styles.head}>
            <p className={styles.meta}>
              <span className={styles.metaId}>{activeRecord?.id || 'X-000'}</span>
              {category ? (
                <>
                  <span className={styles.metaSep} aria-hidden="true">
                    ·
                  </span>
                  <span>
                    <span className={styles.metaCategoryMicro}>分类</span>
                    <span className={styles.metaCategoryValue}>{category}</span>
                  </span>
                </>
              ) : null}
              {activeRecord?.date ? (
                <>
                  <span className={styles.metaSep} aria-hidden="true">
                    ·
                  </span>
                  <span>{activeRecord.date}</span>
                </>
              ) : null}
              {activeRecord?.lead ? (
                <>
                  <span className={styles.metaSep} aria-hidden="true">
                    ·
                  </span>
                  <span>作者：{activeRecord.lead}</span>
                </>
              ) : null}
            </p>
            {sourceUrl ? (
              <a
                className={styles.openSource}
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                打开原作品 ↗
              </a>
            ) : null}
          </header>

          <div ref={bodyRef} className={styles.body} tabIndex={0}>
            <section className={styles.section}>
              <h3 className={styles.sectionTitle}>描述</h3>
              <p className={styles.description}>{description}</p>
            </section>

            <section className={styles.section}>
              <div className={styles.sectionHead}>
                <h3 className={styles.sectionTitle}>第一轮提示词</h3>
                {activePrompt ? (
                  <button
                    type="button"
                    className={`${styles.copyBtn} ${copied ? styles.copyBtnCopied : ''}`}
                    onClick={handleCopy}
                  >
                    {copied ? '已复制' : '复制提示词'}
                  </button>
                ) : null}
              </div>
              <p className={`${styles.promptBox} ${activePrompt ? '' : styles.promptEmpty}`}>
                {activePrompt || '暂无首轮提示词。'}
              </p>
            </section>

            <DetailPaperActions record={activeRecord} />

            <DetailPaperRating record={activeRecord} />
          </div>

          <footer ref={footRef} className={styles.foot}>
            <span>{hostLabel}</span>
            <span>ESC 返回</span>
          </footer>
        </div>
      </div>
    </aside>
  );
}
