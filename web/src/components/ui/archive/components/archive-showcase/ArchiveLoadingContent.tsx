import { useId, type ReactNode } from 'react';
import styles from './ArchiveStartupOverlay.module.css';
import { EtchMaskDefs } from './EtchMaskDefs';
import { useArchiveLoadingDissolve } from './use-archive-loading-dissolve';

export type ArchiveLoadingStage = 'list' | 'bundle' | 'model' | 'warmup' | 'ready';

export const LOADING_STAGE_LABELS: Record<ArchiveLoadingStage, string> = {
  list: '正在读取公开作品',
  bundle: '正在载入三维场景',
  model: '正在装载卡匣模型',
  warmup: '正在预热场景光影',
  ready: '准备就绪',
};

export interface ArchiveLoadingContentProps {
  stage: ArchiveLoadingStage;
  hiding?: boolean;
  reducedMotion?: boolean;
  animateOnMount?: boolean;
  onHideComplete?: () => void;
  children?: ReactNode;
}

export function ArchiveLoadingContent({
  stage,
  hiding = false,
  reducedMotion = false,
  animateOnMount = true,
  onHideComplete,
  children,
}: ArchiveLoadingContentProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const label = LOADING_STAGE_LABELS[stage];
  const ready = stage === 'ready';

  const {
    bodyRef,
    glyphMask,
    glyphRef,
    statusInMask,
    statusInRef,
    statusOutMask,
    statusOutRef,
    titleMask,
    titleRef,
  } = useArchiveLoadingDissolve({
    uid,
    label,
    hiding,
    reducedMotion,
    animateOnMount,
    onHideComplete,
  });

  return (
    <div ref={bodyRef} className={styles.stageBody} data-dissolving="false">
      <EtchMaskDefs masks={[glyphMask, titleMask, statusOutMask, statusInMask]} />

      <div className={styles.titleLockup}>
        <svg
          ref={glyphRef}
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
        <span ref={titleRef} className={styles.titlePrimary}>
          探索档案
        </span>
      </div>

      <div
        className={[styles.breathLine, ready || hiding ? styles.breathLineHidden : '']
          .filter(Boolean)
          .join(' ')}
        aria-hidden="true"
      >
        <span className={styles.breathGlint} />
      </div>

      <div className={styles.statusSlot}>
        <span
          ref={statusOutRef}
          className={[styles.statusLayer, styles.statusLayerOut].join(' ')}
          aria-hidden="true"
          hidden
        />
        <span
          ref={statusInRef}
          className={[styles.statusLayer, ready ? styles.statusReady : '']
            .filter(Boolean)
            .join(' ')}
        >
          {label}
        </span>
      </div>

      {children}
    </div>
  );
}
