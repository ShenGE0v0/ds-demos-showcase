import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { expect, test, vi } from 'vitest';
import { createArchiveStore } from '../../data';
import { DetailAccessRegion, type DetailAccessRegionHandle } from './DetailAccessRegion';
import { DetailCardOverlay, type DetailCardOverlayHandle } from './DetailCardOverlay';

const archive = createArchiveStore([
  {
    title: '示例作品',
    en: '示例模型',
    lead: 'anonymous',
    abstract: '示例正文',
    source: 'https://example.test/demos/sample',
  },
]);

test('键盘回退和投影共用一套正文，关闭时焦点返回开关', () => {
  const overlayRef = createRef<DetailCardOverlayHandle>();
  const accessRef = createRef<DetailAccessRegionHandle>();
  const renderReader = (open: boolean) => (
    <>
      <a href="/demos">作品库</a>
      <DetailAccessRegion
        ref={accessRef}
        contentId="reader"
        visible
        open={open}
        onToggle={vi.fn()}
        onFocusIn={vi.fn()}
      />
      <DetailCardOverlay
        ref={overlayRef}
        contentId="reader"
        open={open}
        record={archive.records[0]}
        stats={undefined}
        modalOpen={false}
        onCopyPrompt={async () => false}
        onReturnFocus={() => accessRef.current?.focusToggle()}
      />
    </>
  );
  const { rerender } = render(renderReader(true));
  const reader = screen.getByRole('region', { name: '示例作品' });
  const body = screen.getByRole('group', { name: '档案正文' });
  const source = screen.getByRole('link', { name: '打开原作品 ↗' });

  expect(reader).toHaveAttribute('data-detail-presentation', 'fallback');
  expect(screen.getByText('模型：示例模型')).toBeInTheDocument();
  expect(screen.getByText('作者：anonymous')).toBeInTheDocument();
  source.focus();

  overlayRef.current?.applyProjection({
    visible: true,
    matrix3d: 'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)',
    opacity: 1,
    interactive: true,
    renderScale: 1,
  });
  expect(reader).toHaveAttribute('data-detail-presentation', 'projected');
  expect(reader.style.getPropertyValue('--detail-overlay-scale')).toBe('1');
  expect(screen.getAllByRole('heading', { name: '描述' })).toHaveLength(1);
  expect(screen.getByRole('link', { name: '打开原作品 ↗' })).toBe(source);
  expect(source).toHaveFocus();

  // 高 DPI 下场景按放大后的局部尺寸求解矩阵，图层必须把同一倍率交给 CSS，
  // 否则字号不跟着放大，文字会挤在内框左上角。
  overlayRef.current?.applyProjection({
    visible: true,
    matrix3d: 'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)',
    opacity: 1,
    interactive: true,
    renderScale: 2,
  });
  expect(reader.style.getPropertyValue('--detail-overlay-scale')).toBe('2');

  expect(fireEvent.keyDown(source, { key: 'ArrowDown' })).toBe(false);
  expect(body.scrollTop).toBe(40);
  expect(overlayRef.current?.selectAllText()).toBe(true);
  expect(window.getSelection()?.toString()).toContain('示例正文');
  expect(window.getSelection()?.toString()).not.toContain('作品库');

  overlayRef.current?.applyProjection(null);
  expect(reader).toHaveAttribute('data-detail-presentation', 'fallback');
  // 回退态是正常文档流里的阅读区，倍率必须归 1，否则字号翻倍会撑破容器。
  expect(reader.style.getPropertyValue('--detail-overlay-scale')).toBe('1');
  expect(source).toHaveFocus();

  rerender(renderReader(false));
  expect(screen.getByRole('button', { name: '查看详情' })).toHaveFocus();
  expect(screen.queryByRole('region', { name: '示例作品' })).not.toBeInTheDocument();
  expect(window.getSelection()?.toString()).toBe('');
});
