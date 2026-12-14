import { useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import {
  addCollectionItem,
  getCollectionStatus,
  listCollections,
  removeCollectionItem,
} from '@/api';
import type {
  ArchiveRecord,
  DetailActionsContextValue,
  DetailActionsError,
} from '@/components/ui';
import { useOptionalAuth } from '@/features/auth/AuthContext';

export function useExploreCollections(selectedSlug: string | null): DetailActionsContextValue {
  const auth = useOptionalAuth();
  const me = auth?.me ?? null;
  const authLoading = auth?.isLoading ?? false;
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [mutationError, setMutationError] = useState<DetailActionsError | null>(null);

  const isAuthenticated = me !== null;

  const collectionsQuery = useQuery({
    queryKey: ['collections'],
    queryFn: async () => {
      const response = await listCollections();
      if (response.status !== 200) {
        throw new Error(`收藏夹加载失败（${response.status}）`);
      }
      return response.data;
    },
    enabled: isAuthenticated,
  });

  const statusQuery = useQuery({
    queryKey: ['collection-status', selectedSlug],
    queryFn: async () => {
      const response = await getCollectionStatus({ slug: selectedSlug as string });
      if (response.status !== 200) {
        throw new Error(`收藏状态加载失败（${response.status}）`);
      }
      return response.data;
    },
    enabled: isAuthenticated && selectedSlug !== null,
  });

  const invalidate = useCallback(
    (slug: string) => {
      void queryClient.invalidateQueries({ queryKey: ['collection-status', slug] });
      void queryClient.invalidateQueries({ queryKey: ['collections'] });
      void queryClient.invalidateQueries({ queryKey: ['collection'] });
    },
    [queryClient],
  );

  const toggleItemMutation = useMutation<
    void,
    Error,
    { slug: string; collectionId: number; add: boolean }
  >({
    mutationFn: async ({ slug, collectionId, add }) => {
      const response = add
        ? await addCollectionItem(collectionId, { slug })
        : await removeCollectionItem(collectionId, slug);
      if (response.status !== 204) {
        throw new Error(
          add ? `收藏失败（HTTP ${response.status}）` : `取消收藏失败（HTTP ${response.status}）`,
        );
      }
    },
    onSuccess: (_, { slug }) => {
      setMutationError(null);
      invalidate(slug);
    },
    onError: (error, { slug }) => {
      setMutationError({ id: slug, message: error.message });
    },
  });

  const collections = useMemo(
    () => collectionsQuery.data?.items ?? [],
    [collectionsQuery.data?.items],
  );
  const defaultCollection = useMemo(
    () => collections.find((item) => item.isDefault),
    [collections],
  );

  const onToggleDefaultCollection = useCallback(
    (record: ArchiveRecord) => {
      if (!defaultCollection) return;
      setMutationError(null);
      const currentlyInDefault =
        statusQuery.data?.slug === record.id && Boolean(statusQuery.data?.inDefault);
      toggleItemMutation.mutate({
        slug: record.id,
        collectionId: defaultCollection.id,
        add: !currentlyInDefault,
      });
    },
    [defaultCollection, statusQuery.data?.inDefault, statusQuery.data?.slug, toggleItemMutation],
  );

  const onToggleCustomCollection = useCallback(
    (record: ArchiveRecord, collectionId: number, nextChecked: boolean) => {
      setMutationError(null);
      toggleItemMutation.mutate({
        slug: record.id,
        collectionId,
        add: nextChecked,
      });
    },
    [toggleItemMutation],
  );

  const onRetryCollections = useCallback(() => {
    if (!isAuthenticated) return;
    void collectionsQuery.refetch();
    if (selectedSlug) void statusQuery.refetch();
  }, [collectionsQuery, isAuthenticated, selectedSlug, statusQuery]);

  const onNavigateInternal = useCallback(
    (path: string) => {
      void navigate(path);
    },
    [navigate],
  );

  const loginUrl = `/login?return_to=${encodeURIComponent(location.pathname + location.search)}`;
  const collectionsLoading =
    isAuthenticated && (collectionsQuery.isPending || statusQuery.isPending);
  const collectionsError = isAuthenticated
    ? collectionsQuery.isError
      ? (collectionsQuery.error as Error).message
      : statusQuery.isError
        ? (statusQuery.error as Error).message
        : null
    : null;

  return useMemo<DetailActionsContextValue>(
    () => ({
      isAuthenticated,
      authLoading,
      loginUrl,
      collectionsUrl: '/me/collections',
      collections,
      collectionsLoading,
      collectionsError,
      collectionStatusSlug: statusQuery.data?.slug ?? null,
      inDefaultCollection: statusQuery.data?.inDefault ?? false,
      selectedCollectionIds: statusQuery.data?.collectionIds ?? [],
      collectionBusy: toggleItemMutation.isPending,
      collectionMutationError: mutationError,
      onToggleDefaultCollection,
      onToggleCustomCollection,
      onRetryCollections,
      onNavigateInternal,
    }),
    [
      authLoading,
      collections,
      collectionsError,
      collectionsLoading,
      isAuthenticated,
      loginUrl,
      mutationError,
      onNavigateInternal,
      onRetryCollections,
      onToggleCustomCollection,
      onToggleDefaultCollection,
      statusQuery.data?.collectionIds,
      statusQuery.data?.inDefault,
      statusQuery.data?.slug,
      toggleItemMutation.isPending,
    ],
  );
}
