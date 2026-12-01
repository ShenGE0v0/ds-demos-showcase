import { Component, lazy, Suspense, useCallback, useState, type ReactNode } from 'react';
import type { ArchiveShowcaseProps as UpstreamArchiveShowcaseProps } from './archive';
import { EmptyState } from './empty-state';
import { ErrorState } from './error-state';
import { Skeleton } from './skeleton';

export type { ArchiveDatasetInput, ArchiveRecord, ArchiveRecordInput } from './archive';

function createArchiveShowcaseLazy() {
  return lazy(async () => {
    const module = await import('./archive');
    return { default: module.ArchiveShowcase };
  });
}

export type ArchiveShowcaseProps = Omit<UpstreamArchiveShowcaseProps, 'onError'> & {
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

function ArchiveLoadingFallback() {
  return (
    <div
      className="flex min-h-[480px] flex-col justify-center rounded border border-gray-200 p-6"
      role="status"
      aria-label="正在加载档案场景"
    >
      <p className="m-0 mb-3 text-sm text-gray-600">正在加载档案场景…</p>
      <Skeleton lines={6} lineHeight="h-14" />
    </div>
  );
}

function ArchiveRuntimeFallback({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="rounded border border-gray-200">
      <ErrorState
        title="档案场景不可用"
        description="场景资源加载失败或当前浏览器不支持 WebGL。可以重试，或前往作品库。"
        onRetry={onRetry}
      />
      <p className="m-0 pb-6 text-center text-sm">
        <a className="underline" href="/demos">
          返回作品库
        </a>
      </p>
    </div>
  );
}

export function ArchiveShowcase({
  records,
  containerClassName = '',
  emptyTitle = '暂无作品',
  emptyDescription = '公开作品加载后会出现在这里。',
  onError,
  ...props
}: ArchiveShowcaseProps) {
  const [LazyArchiveShowcase, setLazyArchiveShowcase] = useState(createArchiveShowcaseLazy);
  const [runtimeFailed, setRuntimeFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    setLazyArchiveShowcase(() => createArchiveShowcaseLazy());
    setRuntimeFailed(false);
    setAttempt((value) => value + 1);
  }, []);

  const handleSceneError = useCallback(
    (error: unknown) => {
      setRuntimeFailed(true);
      onError?.(error);
    },
    [onError],
  );

  if (records.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  if (runtimeFailed) {
    return <ArchiveRuntimeFallback onRetry={retry} />;
  }

  return (
    <div className={`relative overflow-hidden ${containerClassName}`}>
      <ArchiveErrorBoundary
        key={attempt}
        fallback={<ArchiveRuntimeFallback onRetry={retry} />}
        onError={handleSceneError}
      >
        <Suspense fallback={<ArchiveLoadingFallback />}>
          <LazyArchiveShowcase {...props} records={records} onError={handleSceneError} />
        </Suspense>
      </ArchiveErrorBoundary>
    </div>
  );
}
