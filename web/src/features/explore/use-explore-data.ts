import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteDemoRating,
  getDemo,
  listDemos,
  putDemoRating,
  type DemoDetail,
  type DemoList,
  type DemoRating,
  type DemoSummary,
} from '@/api';
import type { ArchiveRecord } from '@/components/ui';
import { isTombstone } from '@/features/demo/tombstone';
import { buildExploreArchiveDataset } from './archive-adapter';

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

export function useExploreData(page: number) {
  const queryClient = useQueryClient();
  const listQuery = useQuery({
    queryKey: ['explore', 'public', 'list', page, EXPLORE_PAGE_SIZE],
    queryFn: () => loadPublicList(page),
    placeholderData: keepPreviousData,
  });
  const items = listQuery.data?.items ?? EMPTY_ITEMS;
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [ratingError, setRatingError] = useState<{ id: string; message: string } | null>(null);

  useEffect(() => {
    setSelectedSlug((current) => {
      if (current && items.some((item) => item.slug === current)) return current;
      return items[0]?.slug ?? null;
    });
  }, [items]);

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
  const dataset = useMemo(
    () => buildExploreArchiveDataset(items, details, origin),
    [details, items, origin],
  );

  const selectRecord = useCallback((record: ArchiveRecord) => {
    setSelectedSlug((current) => (current === record.id ? current : record.id));
  }, []);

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
