import { Component, lazy, Suspense, useCallback, useRef, useState, type ReactNode } from 'react';
import type { ArchiveShowcaseProps as UpstreamArchiveShowcaseProps } from './archive';
import {
  ArchiveLoadingContent,
  type ArchiveLoadingStage,
} from './archive/components/archive-showcase/ArchiveLoadingContent';
import startupStyles from './archive/components/archive-showcase/ArchiveStartupOverlay.module.css';
import { Button } from './button';
import { EmptyState } from './empty-state';

export type { ArchiveDatasetInput, ArchiveRecord, ArchiveRecordInput } from './archive';

function createArchiveShowcaseLazy() {
  return lazy(async () => {
    const module = await import('./archive');
    return { default: module.ArchiveShowcase };
  });
}

export type ArchiveShowcaseProps = Omit<UpstreamArchiveShowcaseProps, 'onError'> & {
  loading?: boolean;
  containerClassName?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  onError?: (error: unknown) => void;
};

interface ArchiveErrorBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
  onError: (error: unknown) => void;
}

class ArchiveErrorBoundary extends Component<ArchiveErrorBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function ArchiveLoadingOverlay({
  stage,
  fading = false,
  reducedMotion = false,
  onHideComplete,
}: {
  stage: ArchiveLoadingStage;
  fading?: boolean;
  reducedMotion?: boolean;
  onHideComplete?: () => void;
}) {
  const classes = [
    startupStyles.loading,
    fading ? startupStyles.loaded : '',
    fading ? 'loaded' : '',
    reducedMotion ? startupStyles.reduceMotion : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={classes}
      role="status"
      aria-label="正在加载档案场景"
      data-entry={fading ? 'started' : 'loading'}
    >
      <ArchiveLoadingContent
        stage={stage}
        hiding={fading}
        reducedMotion={reducedMotion}
        onHideComplete={onHideComplete}
      />
    </div>
  );
}

function ArchiveRuntimeFallback({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      className="flex min-h-[480px] flex-col items-center justify-center bg-[#f3eee5] px-6 text-center text-[#171410]"
      role="alert"
    >
      <p className="m-0 text-base font-semibold text-[#171410]">档案场景不可用</p>
      <p className="m-0 mt-2 max-w-md text-sm text-[#5c5246]">
        场景资源加载失败或当前浏览器不支持 WebGL。可以重试，或前往作品库。
      </p>
      <div className="mt-4 flex items-center gap-4 text-sm">
        <Button onClick={onRetry}>重试</Button>
        <a className="text-[#5c5246] underline underline-offset-4" href="/demos">
          返回作品库
        </a>
      </div>
    </div>
  );
}

export function ArchiveShowcase({
  records,
  loading = false,
  containerClassName = '',
  emptyTitle = '暂无作品',
  emptyDescription = '公开作品加载后会出现在这里。',
  onError,
  onReady,
  ...props
}: ArchiveShowcaseProps) {
  const [LazyArchiveShowcase, setLazyArchiveShowcase] = useState(createArchiveShowcaseLazy);
  const [runtimeFailed, setRuntimeFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [sceneStage, setSceneStage] = useState<Exclude<ArchiveLoadingStage, 'list'>>('bundle');
  const [hidingOverlay, setHidingOverlay] = useState(false);
  const [overlayDone, setOverlayDone] = useState(false);
  const loadingStartedAtRef = useRef(performance.now());

  const autoEnter = props.skipStartupGate !== false;
  const reducedMotion = Boolean(props.reducedMotion);

  const retry = useCallback(() => {
    loadingStartedAtRef.current = performance.now();
    setLazyArchiveShowcase(() => createArchiveShowcaseLazy());
    setRuntimeFailed(false);
    setSceneStage('bundle');
    setHidingOverlay(false);
    setOverlayDone(false);
    setAttempt((value) => value + 1);
  }, []);

  const handleSceneError = useCallback(
    (error: unknown) => {
      setRuntimeFailed(true);
      onError?.(error);
    },
    [onError],
  );

  const handleStartupStageChange = useCallback((nextStage: ArchiveLoadingStage) => {
    if (nextStage === 'list') return;
    setSceneStage(nextStage);
  }, []);

  const handleStartupExit = useCallback(() => {
    setSceneStage('ready');
    setHidingOverlay(true);
  }, []);

  const handleReady = useCallback(() => {
    onReady?.();
  }, [onReady]);

  const handleHideComplete = useCallback(() => {
    setOverlayDone(true);
  }, []);

  const wrapperClassName = `relative overflow-hidden ${containerClassName || 'min-h-[480px]'}`;

  if (runtimeFailed) {
    return <ArchiveRuntimeFallback onRetry={retry} />;
  }

  if (!loading && records.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  const activeStage: ArchiveLoadingStage = loading ? 'list' : sceneStage;
  const showPersistentOverlay = autoEnter && (!overlayDone || loading);

  return (
    <div className={wrapperClassName}>
      {!loading ? (
        <ArchiveErrorBoundary
          key={attempt}
          fallback={<ArchiveRuntimeFallback onRetry={retry} />}
          onError={handleSceneError}
        >
          <Suspense
            fallback={
              autoEnter ? null : (
                <ArchiveLoadingOverlay stage="bundle" reducedMotion={reducedMotion} />
              )
            }
          >
            <LazyArchiveShowcase
              {...props}
              records={records}
              suppressAutoStartupOverlay={autoEnter}
              loadingStartedAt={loadingStartedAtRef.current}
              onStartupStageChange={autoEnter ? handleStartupStageChange : undefined}
              onStartupExit={autoEnter ? handleStartupExit : undefined}
              onReady={handleReady}
              onError={handleSceneError}
            />
          </Suspense>
        </ArchiveErrorBoundary>
      ) : null}

      {showPersistentOverlay ? (
        <ArchiveLoadingOverlay
          stage={activeStage}
          fading={!loading && hidingOverlay}
          reducedMotion={reducedMotion}
          onHideComplete={handleHideComplete}
        />
      ) : null}
    </div>
  );
}
