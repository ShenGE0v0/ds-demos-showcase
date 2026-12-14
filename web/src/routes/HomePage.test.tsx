import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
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
        props.loading ? 'loading' : `mode:${props.layoutMode}`,
      );
    },
  };
});

import { ArchiveStageLayout } from '@/app/ArchiveStageLayout';
import { DemosPage } from './DemosPage';
import { ExplorePage } from './ExplorePage';
import { HomePage } from './HomePage';

function pageResult(page: number, count = 2, total = 75) {
  return {
    status: 200 as const,
    data: {
      items: Array.from({ length: count }, (_, index) => ({
        slug: `demo-${page}-${index}`,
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

function detail(slug: string) {
  return {
    status: 200 as const,
    data: {
      slug,
      title: `作品 ${slug}`,
      description: `简介 ${slug}`,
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
      rating: { average: 4.8, count: 5 },
      author: { username: slug, displayName: `作者 ${slug}` },
      publishedAt: '2026-12-02T00:00:00Z',
      models: [],
      classifications: [],
      moderationState: 'approved',
    },
  };
}

function renderStageRouter(initialPath: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <ArchiveStageLayout />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'demos', element: <DemosPage /> },
          { path: 'explore', element: <ExplorePage /> },
        ],
      },
    ],
    { initialEntries: [initialPath] },
  );
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe('HomePage 与共享 3D 舞台切换', () => {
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
    api.listDemos.mockImplementation(async (params: { page: number }) => pageResult(params.page));
    api.getDemo.mockImplementation(async (slug: string) => detail(slug));
  });

  test('首页以阵列模式挂载且不展示探索页内切换条', async () => {
    renderStageRouter('/');
    expect(await screen.findByTestId('archive-showcase')).toHaveAttribute(
      'data-layout-mode',
      'wave',
    );
    expect(screen.getByRole('heading', { level: 1, name: 'DeepDemos 展示' })).toBeInTheDocument();
    expect(screen.queryByTestId('explore-layout-switch')).not.toBeInTheDocument();
    expect(archive.mountCount).toBe(1);
  });

  test('/ ↔ /demos ↔ /explore 共享常驻 3D 场景不卸载，直接切换阵列与档案墙', async () => {
    const router = renderStageRouter('/');
    expect(await screen.findByTestId('archive-showcase')).toHaveAttribute(
      'data-layout-mode',
      'wave',
    );
    expect(archive.mountCount).toBe(1);

    await router.navigate('/demos');
    await waitFor(() => expect(archive.lastProps?.layoutMode).toBe('wall'));
    expect(screen.getByRole('heading', { level: 1, name: '作品库' })).toBeInTheDocument();
    expect(screen.queryByTestId('explore-layout-switch')).not.toBeInTheDocument();
    expect(archive.mountCount).toBe(1);

    await router.navigate('/explore');
    await waitFor(() => expect(archive.lastProps?.layoutMode).toBe('wave'));
    expect(screen.getByTestId('explore-layout-switch')).toBeInTheDocument();
    expect(archive.mountCount).toBe(1);

    await router.navigate('/');
    await waitFor(() => expect(archive.lastProps?.layoutMode).toBe('wave'));
    expect(archive.mountCount).toBe(1);
  });

  test('首页列表加载失败显示重试与排行榜降级入口', async () => {
    api.listDemos.mockRejectedValueOnce(new Error('network error'));
    renderStageRouter('/');
    expect(await screen.findByText('展示作品加载失败')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '前往排行榜' })).toHaveAttribute('href', '/rankings');

    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByTestId('archive-showcase')).toBeInTheDocument();
  });
});
