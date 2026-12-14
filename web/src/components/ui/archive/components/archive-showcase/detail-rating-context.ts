import { createContext, useContext } from 'react';
import type { ArchiveRecord } from '../../data';

export interface DetailRatingError {
  id: string;
  message: string;
}

export interface DetailRatingContextValue {
  onRateRecord?: (record: ArchiveRecord, score: number) => Promise<void> | void;
  ratingPendingId?: string | null;
  ratingError?: DetailRatingError | null;
}

const DetailRatingContext = createContext<DetailRatingContextValue>({});

export const DetailRatingProvider = DetailRatingContext.Provider;

export function useDetailRating(): DetailRatingContextValue {
  return useContext(DetailRatingContext);
}
