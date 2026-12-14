import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getPublicStats: vi.fn(),
  getVisitStats: vi.fn(),
}));

vi.mock('@/api', () => ({
  getPublicStats: api.getPublicStats,
  getVisitStats: api.getVisitStats,
}));

import { ArchiveStatsLine } from './ArchiveStatsLine';

function renderStats(currentLane: string | null, active: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(
    <QueryClientProvider client={client}>
      <ArchiveStatsLine currentLane={currentLane} active={active} />
    </QueryClientProvider>,
  );
  return { client, ...result };
}

describe('ArchiveStatsLine（首页底部站点概况条）', () => {
  beforeEach(() => {
    api.getPublicStats.mockReset();
    api.getVisitStats.mockReset();
    api.getPublicStats.mockResolvedValue({
      status: 200,
      data: {
        demoTotal: 700,
        classificationTotal: 92,
        recentDemoTotal: 6,
      },
    });
    api.getVisitStats.mockResolvedValue({
      status: 200,
      data: {
        onlineSources: { count: 3 },
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('active 为 true 时显示当前列与全站统计文案并接入 MistDissolveSurface SVG 遮罩', async () => {
    renderStats('第 2 列', true);

    const line = await screen.findByTestId('archive-stats-line');
    expect(line).toHaveTextContent('第 2 列');
    expect(line).toHaveTextContent('700 Demo');
    expect(line).toHaveTextContent('92 标签值');
    expect(line).toHaveTextContent('6 近 7 天');
    expect(line).toHaveTextContent('3 活跃来源');
    const paths = line.parentElement?.querySelectorAll('svg.clean-dissolve-defs mask path');
    expect(paths?.length).toBeGreaterThanOrEqual(8);
  });

  test('active 初始为 false 时不渲染，从 true 切回 false 时锁住原列并在 820ms 离场后卸载', async () => {
    const first = renderStats('精选', false);
    await waitFor(() => expect(screen.queryByTestId('archive-stats-line')).toBeNull());
    first.unmount();

    const { client, rerender } = renderStats('精选', true);
    expect(await screen.findByTestId('archive-stats-line')).toBeInTheDocument();

    vi.useFakeTimers();
    rerender(
      <QueryClientProvider client={client}>
        <ArchiveStatsLine currentLane="未分类" active={false} />
      </QueryClientProvider>,
    );
    const exiting = screen.getByTestId('archive-stats-line');
    expect(exiting).toBeInTheDocument();
    expect(exiting).toHaveTextContent('精选');
    expect(exiting).not.toHaveTextContent('未分类');

    act(() => {
      vi.advanceTimersByTime(950);
    });
    expect(screen.queryByTestId('archive-stats-line')).toBeNull();
  });
});
