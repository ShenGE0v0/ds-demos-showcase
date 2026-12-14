import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getDemo: vi.fn(),
  listDemos: vi.fn(),
  listRankings: vi.fn(),
  getPublicStats: vi.fn(),
  getVisitStats: vi.fn(),
  putDemoRating: vi.fn(),
  deleteDemoRating: vi.fn(),
  getCollectionStatus: vi.fn(),
  listCollections: vi.fn(),
  addCollectionItem: vi.fn(),
  removeCollectionItem: vi.fn(),
}));

const archive = vi.hoisted(() => ({
  preload: vi.fn(),
  mountCount: 0,
  lastProps: null as null | {
    records: Array<{ id: string }>;
    loading?: boolean;
    selectedId?: string;
    layoutMode?: 'wave' | 'wall';
    onSelectRecord: (record: { id: string; title: string }, index: number) => void;
  },
}));

vi.mock('@/api', () => ({
  getDemo: api.getDemo,
  listDemos: api.listDemos,
  listRankings: api.listRankings,
  getPublicStats: api.getPublicStats,
  getVisitStats: api.getVisitStats,
  putDemoRating: api.putDemoRating,
  deleteDemoRating: api.deleteDemoRating,
  getCollectionStatus: api.getCollectionStatus,
  listCollections: api.listCollections,
  addCollectionItem: api.addCollectionItem,
  removeCollectionItem: api.removeCollectionItem,
}));

vi.mock('@/components/ui/archive-showcase', async () => {
  const React = await import('react');
  return {
    preloadArchiveShowcase: archive.preload,
    ArchiveShowcase: (props: NonNullable<typeof archive.lastProps>) => {
      React.useEffect(() => {
        archive.mountCount += 1;
      }, []);
      archive.lastProps = props;
      return React.createElement(
        'div',
        { 'data-testid': 'archive-showcase', 'data-layout-mode': props.layoutMode },
        props.loading ? 'loading' : `wall:${props.records.length}`,
      );
    },
  };
});

import { DemosPage } from './DemosPage';

function pageResult(page: number, count = 2, total = 75) {
  return {
    status: 200 as const,
    data: {
      items: Array.from({ length: count }, (_, index) => ({
        slug: `wall-${page}-${index}`,
        title: `作品 ${page}-${index}`,
        coverUrl: null,
        createdAt: '2026-12-02T00:00:00Z',
        classifications: [],
        lifecycleState: 'published',
        matchedIn: 'title',
      })),
      page,
      pageSize: 50,
      total,
    },
  };
}

function renderDemos(initialEntry = '/demos') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <DemosPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DemosPage（档案墙作品库）', () => {
  beforeEach(() => {
    api.listDemos.mockReset();
    api.listRankings.mockReset();
    api.getPublicStats.mockReset();
    api.getVisitStats.mockReset();
    api.getDemo.mockReset();
    archive.preload.mockClear();
    archive.mountCount = 0;
    archive.lastProps = null;
    api.listRankings.mockResolvedValue({ status: 200, data: { entries: [] } });
    api.getPublicStats.mockResolvedValue({
      status: 200,
      data: { demoTotal: 10, classificationTotal: 2, recentDemoTotal: 1 },
    });
    api.getVisitStats.mockResolvedValue({ status: 200, data: { onlineSources: { count: 0 } } });
    api.getDemo.mockResolvedValue({
      status: 200,
      data: {
        slug: 'wall-1-0',
        title: '作品 1-0',
        description: '简介',
        coverUrl: null,
        createdAt: '2026-12-02T00:00:00Z',
        updatedAt: '2026-12-02T01:00:00Z',
        demoType: 'web',
        canEdit: false,
        downloadable: true,
        lifecycleState: 'published',
        lifecycleActions: {},
        viewCount: 10,
        downloadCount: 2,
        rating: { average: 4.5, count: 2 },
        author: { username: 'u', displayName: '作者' },
        publishedAt: '2026-12-02T00:00:00Z',
        models: [],
        classifications: [],
        moderationState: 'approved',
      },
    });
  });

  test('默认以档案墙模式渲染公开作品，移除底部页内分页栏但保留 URL ?page 参数直达且无页内切换条', async () => {
    api.listDemos.mockImplementation(async (params: { page: number }) => pageResult(params.page));

    const { unmount } = renderDemos('/demos');

    expect(await screen.findByTestId('archive-showcase')).toHaveAttribute(
      'data-layout-mode',
      'wall',
    );
    expect(screen.getByRole('heading', { level: 1, name: '作品库' })).toBeInTheDocument();
    expect(screen.queryByTestId('explore-layout-switch')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '下一页' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '上一页' })).not.toBeInTheDocument();
    unmount();

    renderDemos('/demos?page=2');
    await waitFor(() =>
      expect(api.listDemos).toHaveBeenLastCalledWith(
        { page: 2, pageSize: 50, sort: 'latest' },
        { credentials: 'omit' },
      ),
    );
  });

  test('空列表显示空态与排行榜入口', async () => {
    api.listDemos.mockResolvedValue(pageResult(1, 0, 0));

    renderDemos('/demos');

    expect(await screen.findByText('还没有公开作品')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '前往排行榜' })).toHaveAttribute('href', '/rankings');
  });
});
