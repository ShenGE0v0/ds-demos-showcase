import { describe, expect, it } from 'vitest';
import type { DemoSummary, RankingEntry } from '@/api';
import {
  isFeaturedRating,
  mergeFeaturedFirst,
  partitionHomeColumns,
  pickFeaturedDemos,
  resetFeaturedShuffleCache,
  shuffleFeaturedOnce,
  withoutFeatured,
} from './home-featured';

function makeDemo(slug: string, average = 4.5, count = 5): DemoSummary {
  return {
    slug,
    classifications: [],
    title: `作品 ${slug}`,
    coverUrl: null,
    rating: { average, count },
    demoType: 'web',
    createdAt: '2026-12-10T00:00:00Z',
    lifecycleState: 'published',
    matchedIn: 'title',
  };
}

function makeRankingEntry(slug: string, average = 4.5, count = 5, rank = 1): RankingEntry {
  return {
    rank,
    value: average,
    demo: makeDemo(slug, average, count),
  };
}

describe('home-featured', () => {
  it('精选判定要求评分人数严格大于 3 且均分严格大于 4', () => {
    expect(isFeaturedRating(undefined)).toBe(false);
    expect(isFeaturedRating({ count: 3, average: 4.8 })).toBe(false);
    expect(isFeaturedRating({ count: 4, average: 4 })).toBe(false);
    expect(isFeaturedRating({ count: 4, average: 4.01 })).toBe(true);
  });

  it('pickFeaturedDemos 会过滤达标作品并按 slug 去重且限制上限', () => {
    const entries: RankingEntry[] = [
      makeRankingEntry('low-count', 5, 3, 1),
      makeRankingEntry('low-avg', 4, 10, 2),
      makeRankingEntry('featured-a', 4.6, 4, 3),
      makeRankingEntry('featured-a', 4.9, 9, 4),
      makeRankingEntry('featured-b', 4.2, 6, 5),
    ];
    for (let i = 0; i < 60; i++) {
      entries.push(makeRankingEntry(`extra-${i}`, 4.7, 5, 10 + i));
    }

    const picked = pickFeaturedDemos(entries);
    expect(picked).toHaveLength(50);
    expect(picked[0]?.slug).toBe('featured-a');
    expect(picked[1]?.slug).toBe('featured-b');
    expect(new Set(picked.map((item) => item.slug)).size).toBe(50);
  });

  it('shuffleFeaturedOnce 同集合在页面周期内稳定，重置缓存后可重新洗牌', () => {
    resetFeaturedShuffleCache();
    const items = [makeDemo('a'), makeDemo('b'), makeDemo('c'), makeDemo('d')];

    const first = shuffleFeaturedOnce(items, () => 0);
    const second = shuffleFeaturedOnce([...items], () => 0.99);
    expect(first.map((item) => item.slug)).toEqual(['b', 'c', 'd', 'a']);
    expect(second).toBe(first);

    resetFeaturedShuffleCache();
    const reshuffled = shuffleFeaturedOnce(items, () => 0.99);
    expect(reshuffled.map((item) => item.slug)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('mergeFeaturedFirst 与 withoutFeatured 保持两套排序拼接且不重复', () => {
    const featured = [makeDemo('feat-1'), makeDemo('feat-2')];
    const latest = [makeDemo('new-1'), makeDemo('feat-2'), makeDemo('new-2')];

    expect(mergeFeaturedFirst(featured, latest).map((item) => item.slug)).toEqual([
      'feat-1',
      'feat-2',
      'new-1',
      'new-2',
    ]);
    expect(withoutFeatured(latest, featured).map((item) => item.slug)).toEqual([
      'new-1',
      'new-2',
    ]);
    expect(withoutFeatured(latest, []).map((item) => item.slug)).toEqual([
      'new-1',
      'feat-2',
      'new-2',
    ]);
  });

  it('partitionHomeColumns 将精选归入「精选」列，其余按每 32 条拆为「第 N 列」', () => {
    const records = Array.from({ length: 35 }, (_, idx) => ({
      id: idx < 2 ? `feat-${idx}` : `item-${idx}`,
      title: `作品 ${idx}`,
      author: 'a',
      category: '旧分类',
      year: '2026',
    }));
    const partitioned = partitionHomeColumns(
      { records, columns: ['旧分类'], categories: ['旧分类'] },
      new Set(['feat-0', 'feat-1']),
    );

    expect(partitioned.columns).toEqual(['精选', '第 2 列', '第 3 列']);
    expect(partitioned.categories).toEqual(['精选', '第 2 列', '第 3 列']);
    expect(partitioned.records.filter((r) => r.category === '精选').map((r) => r.id)).toEqual([
      'feat-0',
      'feat-1',
    ]);
    expect(partitioned.records.filter((r) => r.category === '第 2 列')).toHaveLength(32);
    expect(partitioned.records.filter((r) => r.category === '第 3 列')).toHaveLength(1);
  });
});
