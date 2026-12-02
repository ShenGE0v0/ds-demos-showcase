import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ArchiveLoadingStage } from './archive/components/archive-showcase/ArchiveLoadingContent';
import { MIST_HIDE_DURATION_MS } from './archive/mist-etch-dissolve';

const wrapperLoader = vi.hoisted(() => ({
  attempts: 0,
  onStartupStageChange: undefined as undefined | ((stage: ArchiveLoadingStage) => void),
  onStartupExit: undefined as undefined | (() => void),
  onReady: undefined as undefined | (() => void),
}));

vi.mock('./archive', async () => {
  wrapperLoader.attempts += 1;
  const React = await import('react');
  return {
    ArchiveShowcase: (props: {
      onStartupStageChange?: (stage: ArchiveLoadingStage) => void;
      onStartupExit?: () => void;
      onReady?: () => void;
    }) => {
      wrapperLoader.onStartupStageChange = props.onStartupStageChange;
      wrapperLoader.onStartupExit = props.onStartupExit;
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
    wrapperLoader.onStartupExit = undefined;
    wrapperLoader.onReady = undefined;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  test('loading=true 时渲染纯文字暖纸加载屏且无双环图标，也不触发动态导入 ./archive', () => {
    render(<ArchiveShowcase loading records={[]} />);

    const status = screen.getByRole('status', { name: '正在加载档案场景' });
    expect(status).toBeInTheDocument();
    expect(status).toHaveAttribute('data-entry', 'loading');
    expect(status.querySelector('circle')).toBeNull();
    expect(screen.getByText('探索档案')).toBeInTheDocument();
    const subtitle = screen.getByText('正在读取公开作品');
    expect(subtitle.style.maskImage).toBe('');
    expect(subtitle.style.transform).toBe('');
    expect(screen.queryByText('点击进入 →')).not.toBeInTheDocument();
    expect(screen.queryByText('暂无作品')).not.toBeInTheDocument();
    expect(wrapperLoader.attempts).toBe(0);
  });

  test('从列表加载到引擎/模型/预热保持同一加载层且先静候就绪，收到退场信号后再微蚀离场', async () => {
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
    const subtitleModel = screen.getByText('正在装载卡匣模型');
    expect(subtitleModel.style.maskImage).toBe('');
    expect(subtitleModel.style.transform).toBe('');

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
      'loading',
    );
    const subtitleReady = screen.getByText('准备就绪');
    expect(subtitleReady.style.maskImage).toBe('');
    expect(subtitleReady.style.transform).toBe('');

    act(() => {
      wrapperLoader.onStartupExit?.();
    });
    expect(screen.getByRole('status', { name: '正在加载档案场景' })).toHaveAttribute(
      'data-entry',
      'started',
    );

    await act(async () => {
      vi.advanceTimersByTime(MIST_HIDE_DURATION_MS + 40);
    });

    expect(screen.queryByRole('status', { name: '正在加载档案场景' })).not.toBeInTheDocument();
  });
});
