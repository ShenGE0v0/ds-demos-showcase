import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArchiveShowcase, Button, EmptyState, Pagination, Skeleton } from '@/components/ui';
import { useExploreData } from '@/features/explore/use-explore-data';

function readPage(raw: string | null): number {
  const page = Number(raw);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

export function ExplorePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));
  const { listQuery, detailQuery, dataset, selectedSlug, selectRecord, retryDetail } =
    useExploreData(page);
  const [sceneFailed, setSceneFailed] = useState(false);
  const [sceneAttempt, setSceneAttempt] = useState(0);

  const goToPage = (nextPage: number) => {
    const params = new URLSearchParams(searchParams);
    if (nextPage <= 1) params.delete('page');
    else params.set('page', String(nextPage));
    setSceneFailed(false);
    setSearchParams(params);
  };

  const retryScene = useCallback(() => {
    setSceneFailed(false);
    setSceneAttempt((attempt) => attempt + 1);
  }, []);

  const handleSceneError = useCallback(() => {
    setSceneFailed(true);
  }, []);

  const data = listQuery.data;
  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const sceneKey = `${page}:${sceneAttempt}`;
  const hasItems = Boolean(data && data.items.length > 0);

  const headerOverlay = (
    <div className="pointer-events-none absolute left-6 top-5 z-10 flex flex-col gap-1">
      <h1 className="m-0 text-xs font-semibold tracking-[0.22em] text-[#5c5246]">探索</h1>
      {hasItems && data ? (
        <div className="pointer-events-auto flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#7a6f62] tabular-nums">
          <span>
            本页 {data.items.length} / 共 {data.total}
          </span>
          <span aria-hidden="true">·</span>
          <Link
            className="text-[#5c5246] no-underline underline-offset-4 hover:text-[#171410] hover:underline"
            to="/demos"
          >
            作品库
          </Link>
        </div>
      ) : (
        <div className="pointer-events-auto text-xs text-[#7a6f62]">
          <Link
            className="text-[#5c5246] no-underline underline-offset-4 hover:text-[#171410] hover:underline"
            to="/demos"
          >
            作品库
          </Link>
        </div>
      )}
    </div>
  );

  if (listQuery.isPending) {
    return (
      <div className="relative flex min-h-[calc(100dvh-3.5rem)] w-full flex-col items-center justify-center bg-[#f3eee5] px-6 text-[#171410]">
        {headerOverlay}
        <div className="w-full max-w-xl" role="status" aria-label="正在加载探索作品">
          <Skeleton lines={6} lineHeight="h-14" />
        </div>
      </div>
    );
  }

  if (listQuery.isError) {
    return (
      <div className="relative flex min-h-[calc(100dvh-3.5rem)] w-full flex-col items-center justify-center bg-[#f3eee5] px-6 text-center text-[#171410]">
        {headerOverlay}
        <div className="flex max-w-md flex-col items-center gap-3" role="alert">
          <p className="m-0 text-base font-semibold text-[#171410]">探索作品加载失败</p>
          <p className="m-0 text-sm text-[#5c5246]">
            公开作品列表暂时不可用，请稍后重试，或前往作品库浏览。
          </p>
          <div className="mt-1 flex items-center gap-4">
            <Button onClick={() => void listQuery.refetch()} disabled={listQuery.isFetching}>
              {listQuery.isFetching ? '重试中…' : '重试'}
            </Button>
            <Link className="text-sm text-[#5c5246] underline underline-offset-4" to="/demos">
              返回作品库
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (data && data.items.length === 0) {
    return (
      <div className="relative flex min-h-[calc(100dvh-3.5rem)] w-full flex-col items-center justify-center bg-[#f3eee5] px-6 text-[#171410]">
        {headerOverlay}
        <EmptyState
          title={page > 1 ? '这一页没有作品' : '还没有公开作品'}
          description={
            page > 1
              ? '当前页码超出了可用范围，可以回到第一页继续浏览。'
              : '作品发布并通过审核后会出现在这里。'
          }
          action={
            page > 1 ? (
              <Button onClick={() => goToPage(1)}>回到第一页</Button>
            ) : (
              <Link className="text-sm text-[#5c5246] underline underline-offset-4" to="/demos">
                返回作品库
              </Link>
            )
          }
        />
      </div>
    );
  }

  return (
    <div className="relative flex min-h-[calc(100dvh-3.5rem)] w-full flex-col bg-[#f3eee5] text-[#171410]">
      {headerOverlay}

      <div className="relative flex-1">
        {sceneFailed ? (
          <div className="flex h-[calc(100dvh-3.5rem)] min-h-[560px] flex-col items-center justify-center px-6 text-center">
            <p className="m-0 text-base font-semibold text-[#171410]">档案场景不可用</p>
            <p className="m-0 mt-2 max-w-md text-sm text-[#5c5246]">
              当前浏览器可能无法使用 WebGL。可重试场景，或前往作品库浏览。
            </p>
            <div className="mt-4 flex items-center gap-4">
              <Button onClick={retryScene}>重试</Button>
              <Link className="text-sm text-[#5c5246] underline underline-offset-4" to="/demos">
                返回作品库
              </Link>
            </div>
          </div>
        ) : (
          <ArchiveShowcase
            key={sceneKey}
            records={dataset.records}
            columns={dataset.columns}
            categories={dataset.categories}
            modelVotes={null}
            selectedId={selectedSlug ?? undefined}
            onSelectRecord={selectRecord}
            onError={handleSceneError}
            containerClassName="h-[calc(100dvh-3.5rem)] min-h-[560px] w-full"
          />
        )}

        {detailQuery.isError ? (
          <div
            className="pointer-events-auto absolute bottom-5 left-6 z-20 flex items-center gap-3 bg-[#f3eee5]/90 px-2.5 py-1 text-xs text-[#7c2d12]"
            role="alert"
          >
            <span>作品详情加载失败，当前展示公开摘要</span>
            <Button onClick={retryDetail} disabled={detailQuery.isFetching}>
              {detailQuery.isFetching ? '重试中…' : '重试'}
            </Button>
          </div>
        ) : null}
      </div>

      {data && pageCount > 1 ? (
        <div className="bg-[#f3eee5] px-6 py-2">
          <Pagination
            page={data.page}
            pageCount={pageCount}
            onPageChange={goToPage}
            disabled={listQuery.isFetching}
          />
        </div>
      ) : null}
    </div>
  );
}
