import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type MutableRefObject,
} from 'react';
import { resolveRecordPrompt, type ArchiveCardStats, type ArchiveRecord } from '../../data';
import { formatArchiveCardStats } from '../../data-stats';
import type { DetailCardProjectionState } from '../../detail-card-projection';
import { resolveStickerCategory } from '../../detail-card-surface-text';
import { sanitizeHttpUrl } from '../../url';
import styles from './DetailCardOverlay.module.css';

export interface DetailCardOverlayHandle {
  applyProjection: (state: DetailCardProjectionState | null) => void;
}

export interface DetailCardOverlayProps {
  record: ArchiveRecord | undefined;
  stats: ArchiveCardStats | undefined;
  modalOpen: boolean;
  onCopyPrompt: () => Promise<boolean>;
}

function resolveHostLabel(source: string | undefined): string {
  if (!source) return 'DEEPDEMOS ARCHIVE RECORD';
  try {
    return new URL(source).hostname || source;
  } catch {
    return source;
  }
}

function applyElementProjection(
  element: HTMLDivElement | null,
  state: DetailCardProjectionState | null,
  modalOpen: boolean,
) {
  if (!element) return;
  if (!state || !state.visible || modalOpen) {
    element.style.opacity = '0';
    element.style.visibility = 'hidden';
    element.style.pointerEvents = 'none';
    element.style.transform = '';
    element.inert = true;
    return;
  }
  element.style.transform = state.matrix3d;
  element.style.opacity = state.opacity.toFixed(3);
  element.style.visibility = 'visible';
  element.style.pointerEvents = state.interactive ? 'auto' : 'none';
  element.inert = !state.interactive;
}

/**
 * 桌面与横屏展开细节卡时，用闭式四点单应矩阵把原生 DOM 阅读层贴合到 3D 棉纸内框，
 * 以获得原生浏览器文字锐度，并避免 WebGL 纹理放大/重绘开销。
 */
export const DetailCardOverlay = forwardRef<DetailCardOverlayHandle, DetailCardOverlayProps>(
  function DetailCardOverlay({ record, stats, modalOpen, onCopyPrompt }, ref) {
    const rootRef = useRef<HTMLDivElement | null>(null);
    const bodyRef = useRef<HTMLDivElement | null>(null);
    const lastStateRef: MutableRefObject<DetailCardProjectionState | null> = useRef(null);
    const copyTimerRef = useRef<number>(0);
    const [copied, setCopied] = useState(false);

    useImperativeHandle(
      ref,
      () => ({
        applyProjection: (state) => {
          lastStateRef.current = state;
          applyElementProjection(rootRef.current, state, modalOpen);
        },
      }),
      [modalOpen],
    );

    useEffect(() => {
      applyElementProjection(rootRef.current, lastStateRef.current, modalOpen);
    }, [modalOpen]);

    useEffect(() => {
      setCopied(false);
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = 0;
      }
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
    }, [record]);

    useEffect(
      () => () => {
        if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      },
      [],
    );

    const category = resolveStickerCategory(record);
    const department =
      record?.department && record.department !== '未标注' && record.department !== category
        ? record.department
        : '';
    const rawLead = record?.lead?.trim() || '';
    const lead = rawLead === 'anonymous' ? '' : rawLead;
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
      void onCopyPrompt().then((ok) => {
        if (!ok) return;
        setCopied(true);
        if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => {
          copyTimerRef.current = 0;
          setCopied(false);
        }, 1800);
      });
    };

    return (
      <div
        ref={rootRef}
        className={styles.detailOverlay}
        data-detail-dom-overlay="true"
        aria-label={record ? `${record.title} 档案正文` : '档案正文'}
      >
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

        <div ref={bodyRef} className={styles.bodyScroll}>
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

        <footer className={styles.footer}>{resolveHostLabel(record?.source)}</footer>
      </div>
    );
  },
);
