import type { DemoSummary, RankingEntry } from '@/api';

/**
 * 首页的「精选」= 口碑够好的作品：评分人数 > 3 且均分 > 4。
 * 作品库不跑这套，它是纯「最新」——两边因此是两套排序。
 */
export const FEATURED_MIN_RATING_COUNT = 3;
export const FEATURED_MIN_RATING_AVERAGE = 4;
export const FEATURED_SCAN_LIMIT = 100;
export const FEATURED_PREFIX_LIMIT = 50;

export function isFeaturedRating(rating: { average: number; count: number } | undefined): boolean {
  if (!rating) return false;
  return rating.count > FEATURED_MIN_RATING_COUNT && rating.average > FEATURED_MIN_RATING_AVERAGE;
}

export function pickFeaturedDemos(entries: readonly RankingEntry[]): DemoSummary[] {
  const seen = new Set<string>();
  const picked: DemoSummary[] = [];
  for (const entry of entries) {
    if (picked.length >= FEATURED_PREFIX_LIMIT) break;
    if (!isFeaturedRating(entry.demo.rating)) continue;
    if (seen.has(entry.demo.slug)) continue;
    seen.add(entry.demo.slug);
    picked.push(entry.demo);
  }
  return picked;
}

/** 精选段打乱一次，按页面加载缓存：切路由不重排，刷新才重摇。 */
let cachedSignature: string | null = null;
let cachedOrder: DemoSummary[] = [];

export function shuffleFeaturedOnce(
  items: readonly DemoSummary[],
  random: () => number = Math.random,
): DemoSummary[] {
  const signature = items.map((item) => item.slug).join('\u0000');
  if (cachedSignature === signature) return cachedOrder;

  const demos = [...items];
  for (let i = demos.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const swap = demos[i];
    demos[i] = demos[j];
    demos[j] = swap;
  }

  cachedSignature = signature;
  cachedOrder = demos;
  return cachedOrder;
}

export function resetFeaturedShuffleCache(): void {
  cachedSignature = null;
  cachedOrder = [];
}

/** 首页第 1 页：精选在前、最新补位，按 slug 去重。 */
export function mergeFeaturedFirst(
  featured: readonly DemoSummary[],
  latest: readonly DemoSummary[],
): DemoSummary[] {
  const seen = new Set<string>();
  const merged: DemoSummary[] = [];
  for (const demo of [...featured, ...latest]) {
    if (seen.has(demo.slug)) continue;
    seen.add(demo.slug);
    merged.push(demo);
  }
  return merged;
}

/** 第 2 页起：剔除已出现在第 1 页的精选。 */
export function withoutFeatured(
  latest: readonly DemoSummary[],
  featured: readonly DemoSummary[],
): DemoSummary[] {
  if (featured.length === 0) return [...latest];
  const featuredSlugs = new Set(featured.map((demo) => demo.slug));
  return latest.filter((demo) => !featuredSlugs.has(demo.slug));
}

type ArchiveDatasetInput = import('@/components/ui').ArchiveDatasetInput;
type ArchiveRecordInput = ArchiveDatasetInput['records'][number];

export const HOME_LANE_SIZE = 32;
export const HOME_FEATURED_LANE = '精选';

/** 首页按「精选 + 每 32 条一列」重新分区。 */
export function partitionHomeColumns(
  dataset: ArchiveDatasetInput,
  featuredSlugs: ReadonlySet<string>,
): ArchiveDatasetInput {
  const featuredItems: ArchiveRecordInput[] = [];
  const restItems: ArchiveRecordInput[] = [];

  for (const record of dataset.records) {
    if (record.id && featuredSlugs.has(record.id)) {
      featuredItems.push({ ...record, category: HOME_FEATURED_LANE });
    } else {
      restItems.push(record);
    }
  }

  const columns: string[] = [];
  const records: ArchiveRecordInput[] = [];

  if (featuredItems.length > 0) {
    columns.push(HOME_FEATURED_LANE);
    records.push(...featuredItems);
  }

  for (let i = 0; i < restItems.length; i += HOME_LANE_SIZE) {
    const colName = `第 ${columns.length + 1} 列`;
    columns.push(colName);
    const chunk = restItems.slice(i, i + HOME_LANE_SIZE);
    for (const item of chunk) {
      records.push({ ...item, category: colName });
    }
  }

  return {
    ...dataset,
    records,
    columns,
    categories: columns,
  };
}
