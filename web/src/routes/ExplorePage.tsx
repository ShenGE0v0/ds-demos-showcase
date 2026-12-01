import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  ArchiveShowcase,
  Button,
  EmptyState,
  ErrorState,
  Pagination,
  Skeleton,
} from '@/components/ui';
import { Page } from '@/components/layout/page';
import { EXPLORE_PAGE_SIZE, useExploreData } from '@/features/explore/use-explore-data';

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
  const sceneKey = [
    page,
    sceneAttempt,
    data?.items[0]?.slug ?? 'empty',
    data?.items.at(-1)?.slug ?? 'empty',
  ].join(':');

  return (
    <Page
      title="探索"
      description="以档案场景浏览公开作品；摘要可立即查看，选中后再读取公开详情。"
      actions={
        <div className="flex flex-wrap gap-3 text-sm">
          <Link className="underline" to="/models">
            模型目录
          </Link>
          <Link className="underline" to="/search">
            搜索作品
          </Link>
          <Link className="underline" to="/demos">
            作品库
          </Link>
        </div>
      }
    >
      {listQuery.isPending ? (
        <div className="mt-6" role="status" aria-label="正在加载探索作品">
          <Skeleton lines={7} lineHeight="h-16" />
        </div>
      ) : null}

      {listQuery.isError ? (
        <div className="mt-6">
          <ErrorState
            title="探索作品加载失败"
            description="公开作品列表暂时不可用，请稍后重试，或前往作品库浏览。"
            onRetry={() => void listQuery.refetch()}
            retrying={listQuery.isFetching}
          />
        </div>
      ) : null}

      {data && data.items.length === 0 ? (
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
              <Link className="text-sm underline" to="/demos">
                返回作品库
              </Link>
            )
          }
        />
      ) : null}

      {data && data.items.length > 0 ? (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600">
            <span>
              本页 {data.items.length} 个作品，共 {data.total} 个公开作品
            </span>
            <span>每页最多 {EXPLORE_PAGE_SIZE} 个</span>
          </div>

          {detailQuery.isError ? (
            <div className="mt-3 rounded border border-gray-200 p-2">
              <ErrorState
                title="作品详情加载失败"
                description="当前仍可使用公开摘要浏览；重试后会补齐作者、模型和简介。"
                onRetry={retryDetail}
                retrying={detailQuery.isFetching}
              />
            </div>
          ) : null}

          <div className="mt-3">
            {sceneFailed ? (
              <div className="rounded border border-gray-200">
                <ErrorState
                  title="档案场景不可用"
                  description="当前浏览器可能无法使用 WebGL。可重试场景，或从页面顶部进入作品库。"
                  onRetry={retryScene}
                />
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
                containerClassName="h-[min(70vh,720px)] min-h-[480px]"
              />
            )}
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm text-gray-500">
              第 {data.page} / {pageCount} 页
            </span>
            <Pagination
              page={data.page}
              pageCount={pageCount}
              onPageChange={goToPage}
              disabled={listQuery.isFetching}
            />
          </div>
        </>
      ) : null}
    </Page>
  );
}
