import { forwardRef, type ReactNode } from 'react';
import styles from './ArchiveStartupOverlay.module.css';

export type ArchiveLoadingStage = 'list' | 'bundle' | 'model' | 'warmup' | 'ready';

interface LoadingStageMeta {
  step: string;
  label: string;
  progress: number;
}

const LOADING_STAGE_META: Record<ArchiveLoadingStage, LoadingStageMeta> = {
  list: {
    step: '01 / 03',
    label: '正在获取公开作品目录',
    progress: 24,
  },
  bundle: {
    step: '02 / 03',
    label: '正在载入三维渲染引擎',
    progress: 56,
  },
  model: {
    step: '03 / 03',
    label: '正在装载三维卡匣模型',
    progress: 80,
  },
  warmup: {
    step: '03 / 03',
    label: '正在预热场景光影',
    progress: 94,
  },
  ready: {
    step: 'READY',
    label: '档案终端已就绪',
    progress: 100,
  },
};

const CASSETTE_TICKS = Array.from({ length: 9 }, (_, index) => index);

export interface ArchiveLoadingContentProps {
  stage: ArchiveLoadingStage;
  children?: ReactNode;
}

export const ArchiveLoadingContent = forwardRef<HTMLDivElement, ArchiveLoadingContentProps>(
  function ArchiveLoadingContent({ stage, children }, ref) {
    const meta = LOADING_STAGE_META[stage];
    const ready = stage === 'ready';

    return (
      <div ref={ref} className={styles.stageBody}>
        <div className={styles.headerRow}>
          <div className={styles.identity}>
            <svg
              className={styles.glyph}
              viewBox="0 0 110 72"
              width="34"
              height="22"
              aria-hidden="true"
              focusable="false"
            >
              <circle cx="34" cy="36" r="26" fill="none" stroke="currentColor" strokeWidth="11" />
              <circle cx="76" cy="36" r="26" fill="none" stroke="currentColor" strokeWidth="11" />
              <circle cx="34" cy="36" r="6" fill="currentColor" />
            </svg>
            <div className={styles.titleStack}>
              <span className={styles.titlePrimary}>探索档案</span>
              <span className={styles.titleSub}>DEEPDEMOS ARCHIVE</span>
            </div>
          </div>
          <span
            className={[styles.indexMeta, ready ? styles.indexMetaReady : '']
              .filter(Boolean)
              .join(' ')}
          >
            {meta.step}
          </span>
        </div>

        <div className={styles.rulerWrap} aria-hidden="true">
          <div className={styles.rulerTicks}>
            {CASSETTE_TICKS.map((tick) => (
              <span
                key={tick}
                className={[styles.rulerTick, tick === 4 ? styles.rulerTickCenter : '']
                  .filter(Boolean)
                  .join(' ')}
              />
            ))}
          </div>
          <i className={styles.loadingBar}>
            <span className={styles.loadingFill} style={{ width: `${meta.progress}%` }} />
            <span className={styles.loadingSweep} />
          </i>
        </div>

        <div className={styles.footerRow}>
          <span className={styles.loadingLabel}>{meta.label}</span>
          <span className={styles.hint}>滚轮 / 方向键浏览 · Enter 详情</span>
        </div>

        {children}
      </div>
    );
  },
);
