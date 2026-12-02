import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MIST_HIDE_DURATION_MS } from '../../mist-etch-dissolve';
import { ArchiveStartupOverlay } from './ArchiveStartupOverlay';
import { MIN_LOADING_DISPLAY_MS } from './use-archive-loading-dissolve';

const runtimeState = vi.hoisted(() => ({
  resolveLoad: null as null | (() => void),
  resolveWarmUp: null as null | (() => void),
  playIntro: vi.fn(),
  revealImmediately: vi.fn(),
  dispose: vi.fn(),
}));

vi.mock('../../scene', () => {
  class MockArchiveScene {
    isIntroActive = true;
    isIdle = false;
    isSettled = false;
    detailVisibility = 0;
    isDetailCardOpen = false;
    onSelect?: () => void;
    onOpen?: () => void;
    onHover?: () => void;
    onNavigate?: () => void;
    onIntroChange?: (active: boolean) => void;
    onDetailCardOpenChange?: () => void;
    onCopyPrompt?: () => void;
    onCopySelection?: () => void;

    async load() {
      await new Promise<void>((resolve) => {
        runtimeState.resolveLoad = resolve;
      });
    }

    async warmUpOverview() {
      await new Promise<void>((resolve) => {
        runtimeState.resolveWarmUp = resolve;
      });
    }

    setMotion() {}
    setSuperPerformance() {}
    setQuality() {}
    select() {}
    setMode() {}
    revealImmediately() {
      runtimeState.revealImmediately();
    }
    playIntro() {
      runtimeState.playIntro();
    }
    setDetailCardOpen() {}
    resize() {}
    wake() {}
    update() {}
    reloadData() {}
    refreshRecord() {}
    getStats() {
      return {};
    }
    dispose() {
      runtimeState.dispose();
    }
  }

  return { ArchiveScene: MockArchiveScene };
});

import { ArchiveShowcase } from './ArchiveShowcase';

describe('ArchiveStartupOverlay', () => {
  beforeEach(() => {
    runtimeState.resolveLoad = null;
    runtimeState.resolveWarmUp = null;
    runtimeState.playIntro.mockReset();
    runtimeState.revealImmediately.mockReset();
    runtimeState.dispose.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('showControls={false} 无双环图标、小标题静止，仅大标题执行微蚀退场并清理内联样式残留', () => {
    const onEnter = vi.fn();
    const { rerender } = render(
      <ArchiveStartupOverlay
        phase="loading"
        stage="model"
        visible
        fading={false}
        hideControls={false}
        showControls={false}
        reducedMotion={false}
        onEnter={onEnter}
      />,
    );

    const status = screen.getByRole('status', { name: '正在加载档案场景' });
    expect(status).toHaveAttribute('data-entry', 'loading');
    expect(status).not.toHaveAttribute('aria-modal');
    expect(status.querySelector('circle')).toBeNull();
    expect(screen.getByText('探索档案')).toBeInTheDocument();
    const subtitle = screen.getByText('正在装载卡匣模型');
    expect(subtitle.style.maskImage).toBe('');
    expect(subtitle.style.transform).toBe('');
    expect(screen.queryByRole('button', { name: /点击进入|正在准备终端/ })).not.toBeInTheDocument();

    rerender(
      <ArchiveStartupOverlay
        phase="started"
        stage="ready"
        visible
        fading
        hideControls={false}
        showControls={false}
        reducedMotion
        onEnter={onEnter}
      />,
    );

    expect(status).toHaveAttribute('data-entry', 'started');
    const readySubtitle = screen.getByText('准备就绪');
    expect(readySubtitle.style.maskImage).toBe('');
    expect(readySubtitle.style.transform).toBe('');
    const titleEl = screen.getByText('探索档案');
    expect(titleEl.style.maskImage).toBe('');
    expect(titleEl.style.transform).toBe('');
    expect(titleEl.style.filter).toBe('');
    expect(titleEl.style.opacity).toBe('0');
  });

  test('showControls={true} 保留点击进入对话框与 Enter 交互', () => {
    const onEnter = vi.fn();
    render(
      <ArchiveStartupOverlay
        phase="waiting"
        stage="ready"
        visible
        fading={false}
        hideControls={false}
        showControls
        reducedMotion={false}
        onEnter={onEnter}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: '进入 DeepDemos 档案终端' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('data-entry', 'waiting');
    expect(screen.getByText('准备就绪')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '点击进入 →' }));
    expect(onEnter).toHaveBeenCalledTimes(1);
  });

  test('默认 skipStartupGate=true 时就绪后先停留至最短展示时长，再同步触发入场波浪与大标题微蚀离场', async () => {
    vi.useFakeTimers();

    render(
      <ArchiveShowcase
        records={[
          {
            id: 'alpha',
            title: '示例作品',
            source: 'https://example.test/demos/alpha',
          },
        ]}
      />,
    );

    const loadingBefore = screen.getByRole('status', { name: '正在加载档案场景' });
    expect(loadingBefore).toHaveAttribute('data-entry', 'loading');
    expect(screen.getByText('正在装载卡匣模型')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /点击进入|正在准备终端/ })).not.toBeInTheDocument();

    await act(async () => {
      runtimeState.resolveLoad?.();
      await Promise.resolve();
    });

    expect(screen.getByRole('status', { name: '正在加载档案场景' })).toHaveAttribute(
      'data-entry',
      'loading',
    );
    expect(screen.getByText('正在预热场景光影')).toBeInTheDocument();
    expect(runtimeState.playIntro).not.toHaveBeenCalled();

    await act(async () => {
      runtimeState.resolveWarmUp?.();
      await Promise.resolve();
    });

    expect(screen.getByText('准备就绪')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: '正在加载档案场景' })).toHaveAttribute(
      'data-entry',
      'loading',
    );
    expect(runtimeState.playIntro).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(MIN_LOADING_DISPLAY_MS);
    });

    expect(runtimeState.revealImmediately).toHaveBeenCalledTimes(1);
    expect(runtimeState.playIntro).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status', { name: '正在加载档案场景' })).toHaveAttribute(
      'data-entry',
      'started',
    );

    await act(async () => {
      vi.advanceTimersByTime(MIST_HIDE_DURATION_MS + 40);
    });

    expect(screen.queryByRole('status', { name: '正在加载档案场景' })).not.toBeInTheDocument();
  });

  test('reducedMotion=true 时跳过停顿并同步完成退场', async () => {
    vi.useFakeTimers();

    render(
      <ArchiveShowcase
        reducedMotion
        records={[
          {
            id: 'alpha',
            title: '示例作品',
            source: 'https://example.test/demos/alpha',
          },
        ]}
      />,
    );

    await act(async () => {
      runtimeState.resolveLoad?.();
      await Promise.resolve();
    });
    await act(async () => {
      runtimeState.resolveWarmUp?.();
      await Promise.resolve();
    });

    expect(runtimeState.revealImmediately).toHaveBeenCalledTimes(1);
    expect(runtimeState.playIntro).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(0);
    });

    expect(screen.queryByRole('status', { name: '正在加载档案场景' })).not.toBeInTheDocument();
  });
});
