import { createContext, useContext } from 'react';
import type { ArchiveRecord } from '../../data';

export interface DetailCollectionItem {
  id: number;
  name: string;
  isDefault: boolean;
}

export interface DetailActionsError {
  id: string;
  message: string;
}

export interface DetailActionsContextValue {
  previewSlug?: string;
  previewExample?: boolean;
  isAuthenticated?: boolean;
  authLoading?: boolean;
  loginUrl?: string;
  collectionsUrl?: string;
  collections?: readonly DetailCollectionItem[];
  collectionsLoading?: boolean;
  collectionsError?: string | null;
  collectionStatusSlug?: string | null;
  inDefaultCollection?: boolean;
  selectedCollectionIds?: readonly number[];
  collectionBusy?: boolean;
  collectionMutationError?: DetailActionsError | null;
  onToggleDefaultCollection?: (record: ArchiveRecord) => Promise<void> | void;
  onToggleCustomCollection?: (
    record: ArchiveRecord,
    collectionId: number,
    nextChecked: boolean,
  ) => Promise<void> | void;
  onRetryCollections?: () => void;
  onNavigateInternal?: (path: string) => void;
}

export const EMPTY_DETAIL_ACTIONS: DetailActionsContextValue = {};

const DetailActionsContext = createContext<DetailActionsContextValue>(EMPTY_DETAIL_ACTIONS);

export const DetailActionsProvider = DetailActionsContext.Provider;

export function useDetailActions(): DetailActionsContextValue {
  return useContext(DetailActionsContext);
}
