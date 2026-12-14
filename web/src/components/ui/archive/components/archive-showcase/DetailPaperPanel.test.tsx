import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import type { ArchiveRecord } from '../../data';
import { DetailPaperPanel } from './DetailPaperPanel';
import { DetailActionsProvider } from './detail-actions-context';
import { DetailRatingProvider } from './detail-rating-context';

const sampleRecord: ArchiveRecord = {
  id: 'm4-7c3b7ed3',
  title: '雨中便利店 M4',
  en: 'Minimax-M4',
  department: '演示',
  category: '艺术',
  date: '2026-12-11',
  clearance: 'PUBLIC',
  lead: 'liankun',
  abstract: '雨夜便利店三维场景展示。',
  findings: ['作品类型：web', '浏览：21 次'],
  source: 'https://deepdemos.example/demos/m4-7c3b7ed3',
  stats: {
    sample: '5.0/5 · n=2',
    rating: { average: 5, count: 2, mine: null },
    downloadable: true,
    downloads: 1,
    comments: 0,
  },
};

describe('DetailPaperPanel（横屏平行暖棉纸详情页）', () => {
  test('在关闭动效下按 visible 同步显隐并呈现完整档案内容与来源链接', () => {
    const onCopyPrompt = vi.fn();
    const onReturnFocus = vi.fn();

    const { rerender } = render(
      <DetailPaperPanel
        visible={false}
        record={sampleRecord}
        promptText="画一座雨夜便利店"
        animated={false}
        modalSiblingsInert={false}
        onCopyPrompt={onCopyPrompt}
        onReturnFocusToScene={onReturnFocus}
      />,
    );

    const panel = screen.getByTestId('detail-paper-panel');
    expect(panel).toHaveAttribute('hidden');
    expect(panel).toHaveAttribute('data-visibility', 'hidden');

    rerender(
      <DetailPaperPanel
        visible={true}
        record={sampleRecord}
        promptText="画一座雨夜便利店"
        animated={false}
        modalSiblingsInert={false}
        onCopyPrompt={onCopyPrompt}
        onReturnFocusToScene={onReturnFocus}
      />,
    );

    expect(panel).not.toHaveAttribute('hidden');
    expect(panel).toHaveAttribute('data-visibility', 'visible');
    expect(screen.getByText('m4-7c3b7ed3')).toBeInTheDocument();
    expect(screen.getByText('艺术')).toBeInTheDocument();
    expect(screen.getByText('作者：liankun')).toBeInTheDocument();
    expect(screen.getByText('雨夜便利店三维场景展示。')).toBeInTheDocument();
    expect(screen.getByText('画一座雨夜便利店')).toBeInTheDocument();
    expect(screen.getByText('作品类型：web')).toBeInTheDocument();
    expect(screen.getByText('浏览：21 次')).toBeInTheDocument();
    expect(screen.getByText('下载 1')).toBeInTheDocument();
    expect(screen.getByText('评论 0')).toBeInTheDocument();
    expect(screen.queryByText(/评分 5\.0\/5/)).toBeNull();
    const downloadLink = screen.getByRole('link', { name: '下载 ZIP' });
    expect(downloadLink).toHaveAttribute('href', '/download/m4-7c3b7ed3');
    expect(downloadLink).toHaveAttribute('download');
    expect(screen.getByRole('link', { name: '打开原作品 ↗' })).toHaveAttribute(
      'href',
      'https://deepdemos.example/demos/m4-7c3b7ed3',
    );

    // 复制提示词触发回调并切换反馈文案
    const copyBtn = screen.getByRole('button', { name: '复制提示词' });
    fireEvent.click(copyBtn);
    expect(onCopyPrompt).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: '已复制' })).toBeInTheDocument();

    // 退场时焦点若在面板内则先归还给场景
    copyBtn.focus();
    rerender(
      <DetailPaperPanel
        visible={false}
        record={sampleRecord}
        promptText="画一座雨夜便利店"
        animated={false}
        modalSiblingsInert={false}
        onCopyPrompt={onCopyPrompt}
        onReturnFocusToScene={onReturnFocus}
      />,
    );
    expect(onReturnFocus).toHaveBeenCalledOnce();
    expect(panel).toHaveAttribute('hidden');
    expect(panel).toHaveAttribute('data-visibility', 'hidden');
  });

  test('纸页内指针与滚轮事件不向上冒泡，避免误触背后 3D 画布拖拽或切档', () => {
    const parentPointerDown = vi.fn();
    const parentWheel = vi.fn();

    render(
      <div onPointerDown={parentPointerDown} onWheel={parentWheel}>
        <DetailPaperPanel
          visible={true}
          record={sampleRecord}
          promptText=""
          animated={false}
          modalSiblingsInert={false}
          onCopyPrompt={vi.fn()}
          onReturnFocusToScene={vi.fn()}
        />
      </div>,
    );

    const panel = screen.getByTestId('detail-paper-panel');
    fireEvent.pointerDown(panel);
    fireEvent.wheel(panel, { deltaY: 120 });

    expect(parentPointerDown).not.toHaveBeenCalled();
    expect(parentWheel).not.toHaveBeenCalled();
    expect(screen.getByText('暂无首轮提示词。')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '复制提示词' })).toBeNull();
  });

  test('开启动效进入详情时走微蚀 revealing 状态，退场走 hiding 并立即 inert', () => {
    const { rerender } = render(
      <DetailPaperPanel
        visible={false}
        record={sampleRecord}
        promptText=""
        animated={true}
        modalSiblingsInert={false}
        onCopyPrompt={vi.fn()}
        onReturnFocusToScene={vi.fn()}
      />,
    );
    const panel = screen.getByTestId('detail-paper-panel');

    rerender(
      <DetailPaperPanel
        visible={true}
        record={sampleRecord}
        promptText=""
        animated={true}
        modalSiblingsInert={false}
        onCopyPrompt={vi.fn()}
        onReturnFocusToScene={vi.fn()}
      />,
    );
    expect(panel).not.toHaveAttribute('hidden');
    expect(panel).toHaveAttribute('data-visibility', 'revealing');

    rerender(
      <DetailPaperPanel
        visible={false}
        record={sampleRecord}
        promptText=""
        animated={true}
        modalSiblingsInert={false}
        onCopyPrompt={vi.fn()}
        onReturnFocusToScene={vi.fn()}
      />,
    );
    expect(panel).toHaveAttribute('data-visibility', 'hiding');
    expect(panel.inert).toBe(true);
  });

  test('CSS 在 hidden 与 data-visibility="hidden" 时显式声明 display: none，避免被 .panel 的 display: flex 覆盖', () => {
    const css = readFileSync(path.resolve(import.meta.dirname, 'DetailPaperPanel.module.css'), 'utf8');
    expect(css).toMatch(
      /\.panel\[hidden\],\s*\.panel\[data-visibility='hidden'\]\s*\{[^}]*display:\s*none;/su,
    );
  });

  test('暖棉纸交互评分区展示平均分、人数与档位，支持打分、改分、再点撤销、键盘切星及报错提示', () => {
    const onRateRecord = vi.fn();
    const { rerender } = render(
      <DetailRatingProvider value={{ onRateRecord }}>
        <DetailPaperPanel
          visible={true}
          record={sampleRecord}
          promptText=""
          animated={false}
          modalSiblingsInert={false}
          onCopyPrompt={vi.fn()}
          onReturnFocusToScene={vi.fn()}
        />
      </DetailRatingProvider>,
    );

    expect(screen.getByRole('heading', { name: '作品评分' })).toBeInTheDocument();
    expect(screen.getByText('5.0')).toBeInTheDocument();
    expect(screen.getByText('/ 5')).toBeInTheDocument();
    expect(screen.getByText('（2 人评）')).toBeInTheDocument();
    expect(screen.getByText('未评分')).toBeInTheDocument();
    expect(screen.getByText('1 鬼作')).toBeInTheDocument();
    expect(screen.getByText('5 神作')).toBeInTheDocument();
    expect(
      screen.getByText('支持匿名评分与随时改分，再次点击已选星级可撤销。'),
    ).toBeInTheDocument();

    // 点击第 4 颗星打 4 分
    fireEvent.click(screen.getByRole('radio', { name: '打 4 分（佳作）' }));
    expect(onRateRecord).toHaveBeenCalledWith(sampleRecord, 4);

    // 已评 4 分后回显状态，再点第 4 颗星触发传 0 撤销；方向键右移切为 5 分而不误撤销
    const ratedRecord: ArchiveRecord = {
      ...sampleRecord,
      stats: {
        ...sampleRecord.stats,
        rating: { average: 4.7, count: 3, mine: 4 },
      },
    };
    rerender(
      <DetailRatingProvider value={{ onRateRecord }}>
        <DetailPaperPanel
          visible={true}
          record={ratedRecord}
          promptText=""
          animated={false}
          modalSiblingsInert={false}
          onCopyPrompt={vi.fn()}
          onReturnFocusToScene={vi.fn()}
        />
      </DetailRatingProvider>,
    );

    expect(screen.getByText('4.7')).toBeInTheDocument();
    expect(screen.getByText('（3 人评）')).toBeInTheDocument();
    expect(screen.getByText('我的评分：4 分（佳作）')).toBeInTheDocument();

    const fourthStar = screen.getByRole('radio', { name: '撤销 4 分评分（佳作）' });
    expect(fourthStar).toHaveAttribute('aria-checked', 'true');
    fireEvent.keyDown(fourthStar, { key: 'ArrowRight' });
    expect(onRateRecord).toHaveBeenCalledWith(ratedRecord, 5);
    fireEvent.click(fourthStar);
    expect(onRateRecord).toHaveBeenCalledWith(ratedRecord, 0);

    // 边界按右方向键不触发撤销（保持 5 分）
    const fiveStarRecord: ArchiveRecord = {
      ...sampleRecord,
      stats: {
        ...sampleRecord.stats,
        rating: { average: 5, count: 3, mine: 5 },
      },
    };
    onRateRecord.mockClear();
    rerender(
      <DetailRatingProvider
        value={{
          onRateRecord,
          ratingPendingId: fiveStarRecord.id,
          ratingError: { id: fiveStarRecord.id, message: '打分失败（HTTP 503）' },
        }}
      >
        <DetailPaperPanel
          visible={true}
          record={fiveStarRecord}
          promptText=""
          animated={false}
          modalSiblingsInert={false}
          onCopyPrompt={vi.fn()}
          onReturnFocusToScene={vi.fn()}
        />
      </DetailRatingProvider>,
    );

    expect(screen.getByText('正在保存评分…')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('打分失败（HTTP 503）');
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toBeDisabled();
    }
  });

  test('支持不可下载禁用状态、未登录收藏轻提示及已登录默认/自定义收藏夹交互', () => {
    const onToggleDefaultCollection = vi.fn();
    const onToggleCustomCollection = vi.fn();
    const nonDownloadable: ArchiveRecord = {
      ...sampleRecord,
      stats: { ...sampleRecord.stats, downloadable: false },
    };

    const { rerender } = render(
      <DetailActionsProvider
        value={{
          isAuthenticated: false,
          loginUrl: '/login?return_to=%2Fdemos',
        }}
      >
        <DetailPaperPanel
          visible={true}
          record={nonDownloadable}
          promptText=""
          animated={false}
          modalSiblingsInert={false}
          onCopyPrompt={vi.fn()}
          onReturnFocusToScene={vi.fn()}
        />
      </DetailActionsProvider>,
    );

    expect(screen.getByRole('button', { name: '暂不支持下载' })).toBeDisabled();

    // 未登录点击「收藏」弹出轻提示和去登录链接
    fireEvent.click(screen.getByRole('button', { name: '收藏' }));
    expect(screen.getByText('登录后可收藏当前作品')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '去登录 →' })).toHaveAttribute(
      'href',
      '/login?return_to=%2Fdemos',
    );

    // 切到已登录并已加载收藏夹状态
    rerender(
      <DetailActionsProvider
        value={{
          isAuthenticated: true,
          collections: [
            { id: 1, name: '默认收藏夹', isDefault: true },
            { id: 2, name: '灵感参考', isDefault: false },
            { id: 3, name: 'Shader 精选', isDefault: false },
          ],
          collectionStatusSlug: sampleRecord.id,
          inDefaultCollection: true,
          selectedCollectionIds: [2],
          collectionsUrl: '/me/collections',
          onToggleDefaultCollection,
          onToggleCustomCollection,
        }}
      >
        <DetailPaperPanel
          visible={true}
          record={sampleRecord}
          promptText=""
          animated={false}
          modalSiblingsInert={false}
          onCopyPrompt={vi.fn()}
          onReturnFocusToScene={vi.fn()}
        />
      </DetailActionsProvider>,
    );

    const favBtn = screen.getByRole('button', { name: '已收藏' });
    expect(favBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(favBtn);
    expect(onToggleDefaultCollection).toHaveBeenCalledWith(sampleRecord);

    const pickerTrigger = screen.getByRole('button', { name: /加入收藏夹/ });
    expect(pickerTrigger).toHaveTextContent('(1)');
    fireEvent.click(pickerTrigger);

    const shaderBox = screen.getByRole('checkbox', { name: 'Shader 精选' });
    expect(shaderBox).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: '灵感参考' })).toBeChecked();
    fireEvent.click(shaderBox);
    expect(onToggleCustomCollection).toHaveBeenCalledWith(sampleRecord, 3, true);
    expect(screen.getByRole('link', { name: '管理收藏夹 →' })).toHaveAttribute(
      'href',
      '/me/collections',
    );
  });

  test('开启动效且档案尚未完全就位时保持隐藏，待 data-detail-settled="true" 后再微蚀入场', async () => {
    const sceneContainer = document.createElement('div');
    sceneContainer.dataset.detailSettled = 'false';
    const sceneContainerRef = { current: sceneContainer };

    const { rerender } = render(
      <DetailPaperPanel
        visible={false}
        record={sampleRecord}
        promptText=""
        animated={true}
        modalSiblingsInert={false}
        sceneContainerRef={sceneContainerRef}
        onCopyPrompt={vi.fn()}
        onReturnFocusToScene={vi.fn()}
      />,
    );

    const panel = screen.getByTestId('detail-paper-panel');

    rerender(
      <DetailPaperPanel
        visible={true}
        record={sampleRecord}
        promptText=""
        animated={true}
        modalSiblingsInert={false}
        sceneContainerRef={sceneContainerRef}
        onCopyPrompt={vi.fn()}
        onReturnFocusToScene={vi.fn()}
      />,
    );

    // 档案还在抬起时，纸页保持完全隐藏
    expect(panel).toHaveAttribute('hidden');
    expect(panel).toHaveAttribute('data-visibility', 'hidden');

    // 档案完全就位后再触发 720ms 微蚀入场
    sceneContainer.dataset.detailSettled = 'true';
    await waitFor(() => expect(panel).toHaveAttribute('data-visibility', 'revealing'));
    expect(panel).not.toHaveAttribute('hidden');

    // 若尚未就位前用户先按 Esc 退出，即使后续属性变为 true 也不会闪现
    sceneContainer.dataset.detailSettled = 'false';
    rerender(
      <DetailPaperPanel
        visible={false}
        record={sampleRecord}
        promptText=""
        animated={true}
        modalSiblingsInert={false}
        sceneContainerRef={sceneContainerRef}
        onCopyPrompt={vi.fn()}
        onReturnFocusToScene={vi.fn()}
      />,
    );
    rerender(
      <DetailPaperPanel
        visible={true}
        record={sampleRecord}
        promptText=""
        animated={true}
        modalSiblingsInert={false}
        sceneContainerRef={sceneContainerRef}
        onCopyPrompt={vi.fn()}
        onReturnFocusToScene={vi.fn()}
      />,
    );
    expect(panel).toHaveAttribute('data-visibility', 'hidden');

    rerender(
      <DetailPaperPanel
        visible={false}
        record={sampleRecord}
        promptText=""
        animated={true}
        modalSiblingsInert={false}
        sceneContainerRef={sceneContainerRef}
        onCopyPrompt={vi.fn()}
        onReturnFocusToScene={vi.fn()}
      />,
    );
    sceneContainer.dataset.detailSettled = 'true';
    await Promise.resolve();
    expect(panel).toHaveAttribute('hidden');
    expect(panel).toHaveAttribute('data-visibility', 'hidden');
  });
});
