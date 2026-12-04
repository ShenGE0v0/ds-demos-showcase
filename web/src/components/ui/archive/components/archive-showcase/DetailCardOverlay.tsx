import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MutableRefObject,
} from 'react';
import { resolveRecordPrompt, type ArchiveCardStats, type ArchiveRecord } from '../../data';
import { formatArchiveCardStats } from '../../data-stats';
import type { DetailCardProjectionState } from '../../detail-card-projection';
import { resolveStickerCategory } from '../../detail-card-surface-text';
import {
  applyEtchMask,
  bindEtchMask,
  clamp01,
  type EtchMaskHandle,
} from '../../mist-etch-dissolve';
import { sanitizeHttpUrl } from '../../url';
import styles from './DetailCardOverlay.module.css';
import { EtchMaskDefs } from './EtchMaskDefs';
import { useCoverWellEtchMaskHandle } from './shared';

export interface DetailCardOverlayHandle {
  applyProjection: (state: DetailCardProjectionState | null) => void;
  containsActiveElement: () => boolean;
  selectAllText: () => boolean;
}

export interface DetailCardOverlayProps {
  contentId: string;
  open: boolean;
  record: ArchiveRecord | undefined;
  stats: ArchiveCardStats | undefined;
  modalOpen: boolean;
  stageInert?: boolean;
  onCopyPrompt: () => Promise<boolean>;
  onReturnFocus: () => void;
}

function resolveHostLabel(source: string | undefined): string {
  if (!source) return 'DEEPDEMOS ARCHIVE RECORD';
  try {
    return new URL(source).hostname || source;
  } catch {
    return source;
  }
}

function clearOverlayDissolve(element: HTMLDivElement, maskBoundRef: MutableRefObject<boolean>) {
  if (
    maskBoundRef.current ||
    element.style.getPropertyValue('mask-image') ||
    element.style.getPropertyValue('-webkit-mask-image')
  ) {
    element.style.removeProperty('mask-image');
    element.style.removeProperty('-webkit-mask-image');
    maskBoundRef.current = false;
  }
  element.style.removeProperty('filter');
  if (element.dataset.detailDissolving !== 'false') {
    element.dataset.detailDissolving = 'false';
  }
}

function applyElementProjection(
  element: HTMLDivElement | null,
  state: DetailCardProjectionState | null,
  open: boolean,
  suppressed: boolean,
  onReturnFocus: () => void,
  maskHandle: EtchMaskHandle | undefined,
  maskBoundRef: MutableRefObject<boolean>,
) {
  if (!element) return;
  const projection = state?.visible && !suppressed ? state : null;
  const accessible = open && !suppressed;
  const wasInert = element.hasAttribute('inert');
  if (!accessible && !wasInert) {
    const selection = window.getSelection();
    if (selection?.anchorNode && element.contains(selection.anchorNode))
      selection.removeAllRanges();
    if (!suppressed && element.contains(document.activeElement)) onReturnFocus();
  }
  let presentation = accessible ? 'fallback' : 'hidden';
  if (projection) presentation = 'projected';
  if (element.dataset.detailPresentation !== presentation) {
    element.dataset.detailPresentation = presentation;
  }
  // 矩阵是按放大后的局部尺寸解出来的，图层的字号与自身尺寸必须同步放大同一倍数，
  // 否则文字会溢出内框；两者一致时，屏幕上落点不变、文字按原生分辨率重排。
  const requested = projection?.renderScale;
  const renderScale =
    typeof requested === 'number' && Number.isFinite(requested) && requested > 0 ? requested : 1;
  const scaleValue = String(renderScale);
  if (element.style.getPropertyValue('--detail-overlay-scale') !== scaleValue) {
    element.style.setProperty('--detail-overlay-scale', scaleValue);
  }
  element.style.transform = projection?.matrix3d ?? '';
  element.style.opacity = projection?.opacity.toFixed(3) ?? '';
  element.style.pointerEvents = projection
    ? accessible && projection.interactive
      ? 'auto'
      : 'none'
    : '';
  const dissolveProgress = projection
    ? clamp01(projection.dissolveProgress ?? projection.opacity)
    : 0;
  const dissolving = Boolean(
    projection && maskHandle && dissolveProgress > 0 && dissolveProgress < 1,
  );
  if (dissolving && maskHandle) {
    if (!maskBoundRef.current) {
      bindEtchMask(element, maskHandle);
      maskBoundRef.current = true;
    }
    applyEtchMask(maskHandle, dissolveProgress, false);
    const remaining = 1 - dissolveProgress;
    const blurPx = remaining * remaining * 5.5 * renderScale;
    const bloom = 1 + Math.sin(dissolveProgress * Math.PI) * 0.15;
    element.style.filter = `blur(${blurPx.toFixed(2)}px) brightness(${bloom.toFixed(3)})`;
    if (element.dataset.detailDissolving !== 'true') {
      element.dataset.detailDissolving = 'true';
    }
  } else {
    clearOverlayDissolve(element, maskBoundRef);
  }
  if (wasInert === accessible) element.toggleAttribute('inert', !accessible);
  const ariaHidden = String(!accessible);
  if (element.getAttribute('aria-hidden') !== ariaHidden) {
    element.setAttribute('aria-hidden', ariaHidden);
  }
}

function scrollDetailBody(event: KeyboardEvent, body: HTMLDivElement | null) {
  if (!body || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  switch (event.key) {
    case 'ArrowDown':
      body.scrollTop += 40;
      break;
    case 'ArrowUp':
      body.scrollTop -= 40;
      break;
    case 'PageDown':
      body.scrollTop += body.clientHeight;
      break;
    case 'PageUp':
      body.scrollTop -= body.clientHeight;
      break;
    case 'Home':
      body.scrollTop = 0;
      break;
    case 'End':
      body.scrollTop = body.scrollHeight;
      break;
    default:
      return;
  }
  event.preventDefault();
}

/**
 * 桌面与横屏展开细节卡时，用闭式四点单应矩阵把原生 DOM 阅读层贴合到 3D 棉纸内框，
 * 以获得原生浏览器文字锐度，并避免 WebGL 纹理放大/重绘开销。
 */
export const DetailCardOverlay = forwardRef<DetailCardOverlayHandle, DetailCardOverlayProps>(
  function DetailCardOverlay(
    { contentId, open, record, stats, modalOpen, stageInert = false, onCopyPrompt, onReturnFocus },
    ref,
  ) {
    const rootRef = useRef<HTMLDivElement | null>(null);
    const bodyRef = useRef<HTMLDivElement | null>(null);
    const lastStateRef: MutableRefObject<DetailCardProjectionState | null> = useRef(null);
    const maskBoundRef = useRef(false);
    const copyTimerRef = useRef<number>(0);
    const mountedRef = useRef(true);
    const recordRef = useRef(record);
    recordRef.current = record;
    const [copied, setCopied] = useState(false);
    const uid = useId().replace(/:/gu, '');
    const etchMask = useCoverWellEtchMaskHandle(`detail-card-mist-${uid}`);
    const suppressed = modalOpen || stageInert;

    useImperativeHandle(
      ref,
      () => ({
        applyProjection: (state) => {
          lastStateRef.current = state;
          applyElementProjection(
            rootRef.current,
            state,
            open,
            suppressed,
            onReturnFocus,
            etchMask.getHandle(),
            maskBoundRef,
          );
        },
        containsActiveElement: () => Boolean(rootRef.current?.contains(document.activeElement)),
        selectAllText: () => {
          const selection = window.getSelection();
          const body = bodyRef.current;
          if (!selection || !body || !open || suppressed) return false;
          const range = document.createRange();
          range.selectNodeContents(body);
          selection.removeAllRanges();
          selection.addRange(range);
          return true;
        },
      }),
      [etchMask, onReturnFocus, open, suppressed],
    );

    useLayoutEffect(() => {
      applyElementProjection(
        rootRef.current,
        lastStateRef.current,
        open,
        suppressed,
        onReturnFocus,
        etchMask.getHandle(),
        maskBoundRef,
      );
    }, [etchMask, onReturnFocus, open, suppressed]);

    useEffect(() => {
      setCopied(false);
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = 0;
      }
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
    }, [record]);

    useEffect(() => {
      mountedRef.current = true;
      const root = rootRef.current;
      return () => {
        mountedRef.current = false;
        if (copyTimerRef.current) {
          window.clearTimeout(copyTimerRef.current);
          copyTimerRef.current = 0;
        }
        if (root) clearOverlayDissolve(root, maskBoundRef);
      };
    }, []);

    const category = resolveStickerCategory(record);
    const department =
      record?.department && record.department !== '未标注' && record.department !== category
        ? record.department
        : '';
    const lead = record?.lead ?? '';
    const sourceUrl = sanitizeHttpUrl(record?.source);
    const promptText = resolveRecordPrompt(record);
    const descText = record?.abstract?.trim() || '暂无作品简介。';
    const findings = record?.findings?.length ? record.findings : [];
    const statsText = formatArchiveCardStats({
      ...record?.stats,
      ...stats,
      sample: stats?.sample ?? record?.stats?.sample ?? '评分未加载',
    });

    const handleCopy = () => {
      if (!promptText) return;
      const targetRecord = record;
      void onCopyPrompt().then((ok) => {
        if (!ok || !mountedRef.current || recordRef.current !== targetRecord) return;
        setCopied(true);
        if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => {
          copyTimerRef.current = 0;
          if (mountedRef.current) setCopied(false);
        }, 1800);
      });
    };

    return (
      <>
        <EtchMaskDefs masks={[etchMask]} />
        <div
          ref={rootRef}
          id={contentId}
          role="region"
          className={styles.detailOverlay}
          data-detail-dom-overlay="true"
          data-detail-presentation="hidden"
          data-detail-dissolving="false"
          aria-hidden="true"
          aria-labelledby={`${contentId}-title`}
          onKeyDown={(event) => scrollDetailBody(event, bodyRef.current)}
        >
          <h2 id={`${contentId}-title`} className={styles.title}>
            {record?.title ?? '档案正文'}
          </h2>
          <header className={styles.header}>
            <div className={styles.metaList}>
              <span>{record?.id || 'X-000'}</span>
              {category ? (
                <>
                  <span className={styles.metaSep} aria-hidden="true">
                    ·
                  </span>
                  <span className={styles.categoryStamp}>
                    <span className={styles.categoryMicro}>分类</span>
                    <span className={styles.categoryValue}>{category}</span>
                  </span>
                </>
              ) : null}
              <span className={styles.metaSep} aria-hidden="true">
                ·
              </span>
              <span>{record?.date || '0000-00-00'}</span>
              {record?.en ? <span className={styles.modelMeta}>模型：{record.en}</span> : null}
              {department ? (
                <>
                  <span className={styles.metaSep} aria-hidden="true">
                    ·
                  </span>
                  <span>{department}</span>
                </>
              ) : null}
              {lead ? (
                <>
                  <span className={styles.metaSep} aria-hidden="true">
                    ·
                  </span>
                  <span>作者：{lead}</span>
                </>
              ) : null}
            </div>
            {sourceUrl ? (
              <a
                className={styles.sourceLink}
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                打开原作品 ↗
              </a>
            ) : null}
          </header>

          <div
            ref={bodyRef}
            className={styles.bodyScroll}
            tabIndex={0}
            role="group"
            aria-label="档案正文"
          >
            <section className={styles.section}>
              <h3 className={styles.sectionTitle}>描述</h3>
              <p className={styles.descText}>{descText}</p>
            </section>

            <section className={styles.section}>
              <div className={styles.sectionHeader}>
                <h3 className={styles.sectionTitle}>第一轮提示词</h3>
                {promptText ? (
                  <button
                    type="button"
                    className={styles.copyBtn}
                    data-copied={copied ? 'true' : undefined}
                    onClick={handleCopy}
                  >
                    {copied ? '已复制 ✓' : '复制提示词'}
                  </button>
                ) : null}
              </div>
              <div className={styles.promptBox} data-empty={promptText ? undefined : 'true'}>
                {promptText || '暂无首轮提示词。'}
              </div>
            </section>

            <section className={styles.section}>
              <h3 className={styles.sectionTitle}>档案记录</h3>
              <ul className={styles.findingsList}>
                {findings.map((item, idx) => (
                  <li key={idx} className={styles.findingsItem}>
                    <span className={styles.bullet} aria-hidden="true">
                      •
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
                <li className={styles.findingsItem}>
                  <span className={styles.bullet} aria-hidden="true">
                    •
                  </span>
                  <span>{statsText}</span>
                </li>
              </ul>
            </section>
          </div>

          <footer className={styles.footer}>{resolveHostLabel(sourceUrl)}</footer>
        </div>
      </>
    );
  },
);
