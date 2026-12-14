import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteDemoRating,
  getDemo,
  listDemos,
  listRankings,
  putDemoRating,
  type DemoDetail,
  type DemoList,
  type DemoRating,
  type DemoSummary,
} from '@/api';
import type { ArchiveRecord } from '@/components/ui';
import { isTombstone } from '@/features/demo/tombstone';
import { buildExploreArchiveDataset } from './archive-adapter';
import {
  FEATURED_SCAN_LIMIT,
  mergeFeaturedFirst,
  partitionHomeColumns,
  pickFeaturedDemos,
  shuffleFeaturedOnce,
  withoutFeatured,
} from './home-featured';

export const EXPLORE_PAGE_SIZE = 50;
const EMPTY_ITEMS: readonly DemoSummary[] = [];

export function explorePublicDetailQueryKey(slug: string | null) {
  return ['explore', 'public', 'demo-detail', slug] as const;
}

function isPublicDetailAccessible(detail: DemoDetail): boolean {
  return !isTombstone(detail) && detail.demoType.trim().length > 0 && detail.title !== null;
}

async function loadPublicList(page: number): Promise<DemoList> {
  const response = await listDemos(
    { page, pageSize: EXPLORE_PAGE_SIZE, sort: 'latest' },
    { credentials: 'omit' },
  );
  if (response.status !== 200) {
    throw new Error('作品列表加载失败');
  }
  return response.data;
}

async function loadPublicDetail(slug: string): Promise<DemoDetail> {
  // 详情使用同源凭据以便回显当前访客（登录或匿名）的评分 mine；公开列表仍保持 omit 隔离。
  const response = await getDemo(slug);
  if (response.status !== 200 || !isPublicDetailAccessible(response.data)) {
    throw new Error('作品详情加载失败');
  }
  return response.data;
}

// 首页的排序：精选（评分人数 > 3 且均分 > 4）置顶，后面接最新。
async function loadHomeFeatured(): Promise<DemoSummary[]> {
  const response = await listRankings(
    { board: 'avg', range: 'all', limit: FEATURED_SCAN_LIMIT },
    { credentials: 'omit' },
  );
  if (response.status !== 200) {
    throw new Error('精选作品加载失败');
  }
  return pickFeaturedDemos(response.data.items);
}

export function useExploreData(
  page: number,
  options: { featuredFirst?: boolean; selectionKey?: string } = {},
) {
  // 首页与作品库是两套排序：首页精选置顶，作品库纯最新。
  const featuredFirst = options.featuredFirst === true;
  const selectionKey = options.selectionKey ?? '';
  const queryClient = useQueryClient();
  const listQuery = useQuery({
    queryKey: ['explore', 'public', 'list', page, EXPLORE_PAGE_SIZE],
    queryFn: () => loadPublicList(page),
    placeholderData: keepPreviousData,
  });
  const featuredQuery = useQuery({
    queryKey: ['home-featured'],
    queryFn: loadHomeFeatured,
    enabled: featuredFirst,
    staleTime: 5 * 60 * 1000,
  });
  const featuredDemos = useMemo(
    () => (featuredFirst ? shuffleFeaturedOnce(featuredQuery.data ?? EMPTY_ITEMS) : EMPTY_ITEMS),
    [featuredFirst, featuredQuery.data],
  );
  const items = useMemo(() => {
    const latest = listQuery.data?.items ?? EMPTY_ITEMS;
    if (!featuredFirst) return latest;
    if (page === 1) return mergeFeaturedFirst(featuredDemos, latest);
    return withoutFeatured(latest, featuredDemos);
  }, [featuredDemos, featuredFirst, listQuery.data, page]);
  const [selectionState, setSelectionState] = useState<{
    key: string;
    slug: string | null;
    manual: boolean;
  }>({ key: selectionKey, slug: null, manual: false });
  const [ratingError, setRatingError] = useState<{ id: string; message: string } | null>(null);

  // 换路由 = 换排序：选中项同步重落到新排序的第一件，避免首帧闪烁旧选区或冷启动时错停在最新榜首项。
  useEffect(() => {
    setSelectionState((prev) =>
      prev.key === selectionKey ? prev : { key: selectionKey, slug: null, manual: false },
    );
  }, [selectionKey]);

  const sameSelectionKey = selectionState.key === selectionKey;
  const selectedSlug =
    sameSelectionKey &&
    selectionState.manual &&
    selectionState.slug &&
    items.some((item) => item.slug === selectionState.slug)
      ? selectionState.slug
      : (items[0]?.slug ?? null);

  const detailQuery = useQuery({
    queryKey: explorePublicDetailQueryKey(selectedSlug),
    queryFn: () => loadPublicDetail(selectedSlug as string),
    enabled: selectedSlug !== null,
    staleTime: 5 * 60 * 1000,
  });

  const origin = typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
  const currentDetail = detailQuery.isError ? undefined : detailQuery.data;
  const prevDetailsRef = useRef<DemoDetail[]>([]);
  const details = useMemo(() => {
    const cached: DemoDetail[] = [];
    for (const item of items) {
      const queryState = queryClient.getQueryState<DemoDetail>(
        explorePublicDetailQueryKey(item.slug),
      );
      if (queryState?.status !== 'success' || !queryState.data) continue;
      const detail = currentDetail?.slug === item.slug ? currentDetail : queryState.data;
      if (detail && detail.slug === item.slug && isPublicDetailAccessible(detail)) {
        cached.push(detail);
      }
    }
    const prev = prevDetailsRef.current;
    if (prev.length === cached.length && prev.every((entry, index) => entry === cached[index])) {
      return prev;
    }
    prevDetailsRef.current = cached;
    return cached;
  }, [currentDetail, items, queryClient]);
  const dataset = useMemo(() => {
    const built = buildExploreArchiveDataset(items, details, origin);
    if (!featuredFirst) return built;
    const featuredSlugSet = new Set(featuredDemos.map((demo) => demo.slug));
    return partitionHomeColumns(built, featuredSlugSet);
  }, [details, featuredDemos, featuredFirst, items, origin]);

  const selectRecord = useCallback(
    (record: ArchiveRecord) => {
      setSelectionState((prev) =>
        prev.key === selectionKey && prev.manual && prev.slug === record.id
          ? prev
          : { key: selectionKey, slug: record.id, manual: true },
      );
    },
    [selectionKey],
  );

  const retryDetail = useCallback(() => {
    if (selectedSlug) void detailQuery.refetch();
  }, [detailQuery, selectedSlug]);

  const rateMutation = useMutation<DemoRating, Error, { slug: string; score: number }>({
    mutationFn: async ({ slug, score }) => {
      const response =
        score > 0 ? await putDemoRating(slug, { score }) : await deleteDemoRating(slug);
      if (response.status !== 200) {
        throw new Error(
          score > 0 ? `打分失败（HTTP ${response.status}）` : `撤销失败（HTTP ${response.status}）`,
        );
      }
      return response.data;
    },
    onSuccess: (nextRating, { slug }) => {
      setRatingError(null);
      queryClient.setQueryData<DemoDetail>(explorePublicDetailQueryKey(slug), (prev) =>
        prev ? { ...prev, rating: nextRating } : prev,
      );
      void queryClient.invalidateQueries({ queryKey: ['demo', slug] });
      void queryClient.invalidateQueries({ queryKey: explorePublicDetailQueryKey(slug) });
    },
    onError: (err, { slug }) => {
      setRatingError({ id: slug, message: err.message });
    },
  });

  const rateRecord = useCallback(
    (record: ArchiveRecord, score: number) => {
      setRatingError(null);
      rateMutation.mutate({ slug: record.id, score });
    },
    [rateMutation],
  );

  const ratingPendingSlug = rateMutation.isPending ? (rateMutation.variables?.slug ?? null) : null;

  return {
    listQuery,
    detailQuery,
    dataset,
    selectedSlug,
    selectRecord,
    retryDetail,
    rateRecord,
    ratingPendingSlug,
    ratingError,
  };
}
