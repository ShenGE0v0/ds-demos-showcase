import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ArchiveLoadingStage } from './archive/components/archive-showcase/ArchiveLoadingContent';
import { MIST_HIDE_DURATION_MS } from './archive/mist-etch-dissolve';

const wrapperLoader = vi.hoisted(() => ({
  attempts: 0,
  onStartupStageChange: undefined as undefined | ((stage: ArchiveLoadingStage) => void),
  onReady: undefined as undefined | (() => void),
}));

vi.mock('./archive', async () => {
  wrapperLoader.attempts += 1;
  const React = await import('react');
  return {
    ArchiveShowcase: (props: {
      onStartupStageChange?: (stage: ArchiveLoadingStage) => void;
      onReady?: () => void;
    }) => {
      wrapperLoader.onStartupStageChange = props.onStartupStageChange;
      wrapperLoader.onReady = props.onReady;
      return React.createElement('div', null, 'archive mounted');
    },
  };
});

import { ArchiveShowcase } from './archive-showcase';

describe('ArchiveShowcase wrapper loading', () => {
  beforeEach(() => {
    wrapperLoader.attempts = 0;
    wrapperLoader.onStartupStageChange = undefined;
    wrapperLoader.onReady = undefined;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  test('loading=true 时渲染极简暖纸加载屏而不渲染空态，也不触发动态导入 ./archive', () => {
    render(<ArchiveShowcase loading records={[]} />);

    const status = screen.getByRole('status', { name: '正在加载档案场景' });
    expect(status).toBeInTheDocument();
    expect(status).toHaveAttribute('data-entry', 'loading');
    expect(screen.getByText('探索档案')).toBeInTheDocument();
    expect(screen.getByText('正在读取公开作品')).toBeInTheDocument();
    expect(screen.queryByText('点击进入 →')).not.toBeInTheDocument();
    expect(screen.queryByText('暂无作品')).not.toBeInTheDocument();
    expect(wrapperLoader.attempts).toBe(0);
  });

  test('从列表加载到引擎/模型/预热保持同一加载层实例，就绪后微蚀退场并卸载', async () => {
    const { rerender } = render(<ArchiveShowcase loading records={[]} />);
    const initialOverlay = screen.getByRole('status', { name: '正在加载档案场景' });
    expect(screen.getByText('正在读取公开作品')).toBeInTheDocument();

    rerender(
      <ArchiveShowcase
        loading={false}
        records={[
          {
            id: 'example',
            title: '示例作品',
            source: 'https://example.test/demos/example',
          },
        ]}
      />,
    );

    expect(await screen.findByText('archive mounted')).toBeInTheDocument();
    expect(wrapperLoader.attempts).toBe(1);
    expect(screen.getByRole('status', { name: '正在加载档案场景' })).toBe(initialOverlay);
    expect(screen.getByText('正在载入三维场景')).toBeInTheDocument();

    vi.useFakeTimers();

    act(() => {
      wrapperLoader.onStartupStageChange?.('model');
    });
    expect(screen.getByText('正在装载卡匣模型')).toBeInTheDocument();

    act(() => {
      wrapperLoader.onStartupStageChange?.('warmup');
    });
    expect(screen.getByText('正在预热场景光影')).toBeInTheDocument();

    act(() => {
      wrapperLoader.onStartupStageChange?.('ready');
      wrapperLoader.onReady?.();
    });
    expect(screen.getByRole('status', { name: '正在加载档案场景' })).toHaveAttribute(
      'data-entry',
      'started',
    );
    expect(screen.getByText('准备就绪')).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(MIST_HIDE_DURATION_MS + 40);
    });

    expect(screen.queryByRole('status', { name: '正在加载档案场景' })).not.toBeInTheDocument();
  });
});
