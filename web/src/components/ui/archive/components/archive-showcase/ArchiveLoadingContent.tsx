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

  const { bodyRef, titleMask, titleRef } = useArchiveLoadingDissolve({
    uid,
    hiding,
    reducedMotion,
    animateOnMount,
    onHideComplete,
  });

  return (
    <div ref={bodyRef} className={styles.stageBody}>
      <EtchMaskDefs masks={[titleMask]} />

      <span ref={titleRef} className={styles.titlePrimary}>
        探索档案
      </span>

      <div
        className={[styles.breathLine, ready || hiding ? styles.breathLineHidden : '']
          .filter(Boolean)
          .join(' ')}
        aria-hidden="true"
      >
        <span className={styles.breathGlint} />
      </div>

      <span
        className={[
          styles.statusText,
          ready ? styles.statusReady : '',
          hiding ? styles.statusHidden : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {label}
      </span>

      {children}
    </div>
  );
}
