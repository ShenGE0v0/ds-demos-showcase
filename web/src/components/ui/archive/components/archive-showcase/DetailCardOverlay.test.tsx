import { act, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { expect, test, vi } from 'vitest';
import { createArchiveStore, type ArchiveRecord } from '../../data';
import { DetailAccessRegion, type DetailAccessRegionHandle } from './DetailAccessRegion';
import { DetailCardOverlay, type DetailCardOverlayHandle } from './DetailCardOverlay';
import { ShowcaseStage } from './showcase-stage';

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

test('展开与收起期间应用 28x16 微蚀遮罩与光学柔焦，落定或关闭后彻底清除', () => {
  const overlayRef = createRef<DetailCardOverlayHandle>();
  const matrix = 'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,12,24,0,1)';
  const renderOverlay = (open: boolean, modalOpen = false) => (
    <DetailCardOverlay
      ref={overlayRef}
      contentId="reader-etch"
      open={open}
      record={archive.records[0]}
      stats={undefined}
      modalOpen={modalOpen}
      onCopyPrompt={async () => false}
      onReturnFocus={vi.fn()}
    />
  );

  const { container, rerender } = render(renderOverlay(true));
  const reader = screen.getByRole('region', { name: '示例作品' });

  // 1. 展开中段：应绑定兄弟节点的 8 层微蚀 mask、应用 blur/brightness 并保持 matrix3d
  overlayRef.current?.applyProjection({
    visible: true,
    matrix3d: matrix,
    opacity: 0.608,
    dissolveProgress: 0.45,
    interactive: false,
    renderScale: 2,
  });

  expect(reader).toHaveAttribute('data-detail-dissolving', 'true');
  expect(reader.style.transform).toBe(matrix);
  expect(reader.style.filter).toContain('blur(');
  expect(reader.style.filter).toContain('brightness(');

  const maskImage =
    reader.style.getPropertyValue('mask-image') ||
    reader.style.getPropertyValue('-webkit-mask-image');
  const maskMatch = /^url\(["']?#([^"')]+)["']?\)$/.exec(maskImage);
  expect(maskMatch).not.toBeNull();

  const maskEl = container.querySelector(`mask#${CSS.escape(maskMatch![1])}`);
  expect(maskEl).not.toBeNull();
  expect(reader.contains(maskEl)).toBe(false);

  const paths = [...maskEl!.querySelectorAll('path')];
  expect(paths).toHaveLength(8);
  const stratum0 = Number(paths[0].getAttribute('fill-opacity'));
  const stratum7 = Number(paths[7].getAttribute('fill-opacity'));
  expect(stratum0).toBeGreaterThan(stratum7);

  // 2. 中途反向：从 0.65 回退到 0.25，遮罩各层不透明度可逆回落且模糊增强
  overlayRef.current?.applyProjection({
    visible: true,
    matrix3d: matrix,
    opacity: 0.878,
    dissolveProgress: 0.65,
    interactive: false,
    renderScale: 2,
  });
  const blurAt65 = Number(/blur\(([\d.]+)px\)/.exec(reader.style.filter)?.[1] ?? '0');
  const midAt65 = Number(paths[3].getAttribute('fill-opacity'));

  overlayRef.current?.applyProjection({
    visible: true,
    matrix3d: matrix,
    opacity: 0.338,
    dissolveProgress: 0.25,
    interactive: false,
    renderScale: 2,
  });
  const blurAt25 = Number(/blur\(([\d.]+)px\)/.exec(reader.style.filter)?.[1] ?? '0');
  const midAt25 = Number(paths[3].getAttribute('fill-opacity'));
  expect(midAt25).toBeLessThan(midAt65);
  expect(blurAt25).toBeGreaterThan(blurAt65);

  // 3. 落定态（dissolveProgress = 1）：清除遮罩与滤镜，保留原生文字锐度
  overlayRef.current?.applyProjection({
    visible: true,
    matrix3d: matrix,
    opacity: 1,
    dissolveProgress: 1,
    interactive: true,
    renderScale: 2,
  });
  expect(reader).toHaveAttribute('data-detail-dissolving', 'false');
  expect(reader.style.getPropertyValue('mask-image')).toBe('');
  expect(reader.style.getPropertyValue('-webkit-mask-image')).toBe('');
  expect(reader.style.getPropertyValue('filter')).toBe('');

  // 4. 弹窗遮挡态（modalOpen = true）：回到溶解中再打开弹窗，必须清除遮罩与滤镜
  overlayRef.current?.applyProjection({
    visible: true,
    matrix3d: matrix,
    opacity: 0.5,
    dissolveProgress: 0.4,
    interactive: false,
    renderScale: 2,
  });
  expect(reader).toHaveAttribute('data-detail-dissolving', 'true');

  rerender(renderOverlay(true, true));
  expect(reader).toHaveAttribute('data-detail-dissolving', 'false');
  expect(reader.style.getPropertyValue('mask-image')).toBe('');
  expect(reader.style.getPropertyValue('-webkit-mask-image')).toBe('');
  expect(reader.style.getPropertyValue('filter')).toBe('');

  // 5. 关闭态（applyProjection(null)）：保持清除
  rerender(renderOverlay(false, false));
  overlayRef.current?.applyProjection(null);
  expect(reader).toHaveAttribute('data-detail-dissolving', 'false');
  expect(reader.style.getPropertyValue('mask-image')).toBe('');
  expect(reader.style.getPropertyValue('-webkit-mask-image')).toBe('');
  expect(reader.style.getPropertyValue('filter')).toBe('');
});

test('启动遮罩期间 stageInert 强制隐藏并禁用交互，异步复制切档后不串状态且页脚净化非法协议', async () => {
  const overlayRef = createRef<DetailCardOverlayHandle>();
  const returnFocus = vi.fn();
  const unsafeRecord: ArchiveRecord = {
    ...archive.records[0],
    title: '记录 A',
    prompt: '第一轮提示词 A',
    source: 'javascript:alert(1)',
  };
  const nextRecord: ArchiveRecord = {
    ...archive.records[0],
    title: '记录 B',
    prompt: '第一轮提示词 B',
    source: 'https://demo.example.com/path',
  };
  let resolveCopy: (ok: boolean) => void = () => {};
  const onCopyPrompt = vi.fn(
    () =>
      new Promise<boolean>((resolve) => {
        resolveCopy = resolve;
      }),
  );

  const renderOverlay = (record: ArchiveRecord, stageInert: boolean) => (
    <DetailCardOverlay
      ref={overlayRef}
      contentId="reader-startup"
      open
      record={record}
      stats={undefined}
      modalOpen={false}
      stageInert={stageInert}
      onCopyPrompt={onCopyPrompt}
      onReturnFocus={returnFocus}
    />
  );

  const { container, rerender } = render(renderOverlay(unsafeRecord, true));
  const reader = container.querySelector('[data-detail-dom-overlay="true"]') as HTMLDivElement;
  expect(reader).not.toBeNull();

  // 启动遮罩期即使收到投影也必须保持隐藏与 inert，不能被键盘穿透
  overlayRef.current?.applyProjection({
    visible: true,
    matrix3d: 'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)',
    opacity: 1,
    dissolveProgress: 1,
    interactive: true,
    renderScale: 2,
  });
  expect(reader).toHaveAttribute('data-detail-presentation', 'hidden');
  expect(reader).toHaveAttribute('aria-hidden', 'true');
  expect(reader.hasAttribute('inert')).toBe(true);
  expect(overlayRef.current?.selectAllText()).toBe(false);
  expect(returnFocus).not.toHaveBeenCalled();

  // 非法协议不会原样进入页脚
  expect(reader.querySelector('footer')?.textContent).toBe('DEEPDEMOS ARCHIVE RECORD');

  // 解除启动遮罩后恢复可访问与投影
  rerender(renderOverlay(unsafeRecord, false));
  expect(reader).toHaveAttribute('data-detail-presentation', 'projected');
  expect(reader).toHaveAttribute('aria-hidden', 'false');
  expect(reader.hasAttribute('inert')).toBe(false);

  // 复制 Promise 未返回前切到记录 B，旧回调返回后不得把记录 B 标为已复制
  fireEvent.click(screen.getByRole('button', { name: '复制提示词' }));
  rerender(renderOverlay(nextRecord, false));
  await act(async () => {
    resolveCopy(true);
    await Promise.resolve();
  });
  expect(screen.getByRole('button', { name: '复制提示词' })).toBeInTheDocument();
  expect(reader.querySelector('footer')?.textContent).toBe('demo.example.com');
});

test('MobileControls 与 ArchiveToast 位于 #viewport 下且排在 DetailCardOverlay 之后，弹窗打开时触屏控件立即隐藏', () => {
  const renderStage = (modalOpen: boolean) => (
    <ShowcaseStage
      viewportRef={{ current: null }}
      stageRef={{ current: null }}
      sceneContainerRef={{ current: null }}
      atmosphereRef={{ current: null }}
      titleOverlayRef={{ current: null }}
      coverPreviewRef={{ current: null }}
      modelVotesRef={{ current: null }}
      mobileControlsRef={{ current: null }}
      mobileSheetRef={{ current: null }}
      detailAccessRef={{ current: null }}
      detailCardOverlayRef={{ current: null }}
      searchModalRef={{ current: null }}
      toastRef={{ current: null }}
      viewportClassName="viewport"
      activeMode="detail"
      introActive={false}
      displayTitle="示例作品"
      displayRecord={archive.records[0]}
      currentSelectedRecord={archive.records[0]}
      promptText=""
      resolvedCoverUrl={null}
      coverVisible={false}
      modelVotes={[]}
      activeSortId={null}
      mobileSheetState="off"
      detailCardOpen
      detailAccessVisible
      dockVisible
      backVisible
      coarsePointer
      orientation="landscape"
      modalOpen={modalOpen}
      modalClosing={false}
      modalSiblingsInert={modalOpen}
      stageInert={false}
      searchRecords={archive.records}
      searchCategories={archive.categories}
      searchQuery=""
      searchFilter="全部作品"
      startupPhase="started"
      startupStage="ready"
      startupOverlayVisible={false}
      startupFading={false}
      startupError={null}
      hideStartupControls={false}
      showStartupControls={false}
      effectiveReduced
      reducedSurfaceTransitions
      animatedTitles={false}
      animatedCover={false}
      touchCoverInteractive={false}
      onResolveProviderUrl={() => ''}
      onResolveAssetUrl={(path) => path}
      onTouchOpen={vi.fn()}
      onReturnFocusToScene={vi.fn()}
      onShouldAnimate={() => false}
      onSelectModel={vi.fn()}
      onOpenSearch={vi.fn()}
      onBackToArchive={vi.fn()}
      onToggleDetail={vi.fn()}
      onCopyDetailPrompt={async () => false}
      onDetailFocusIn={vi.fn()}
      onToggleMobileSheet={vi.fn()}
      onMobileSheetDomChange={vi.fn()}
      onSearchQueryChange={vi.fn()}
      onSearchFilterChange={vi.fn()}
      onSelectSearchRecord={vi.fn()}
      onResetSearch={vi.fn()}
      onCloseSearch={vi.fn()}
      onCompleteStartup={vi.fn()}
    />
  );

  const { container, rerender } = render(renderStage(false));

  const viewport = container.querySelector('#viewport') as HTMLDivElement;
  const stage = container.querySelector('#stage') as HTMLDivElement;
  const overlay = container.querySelector('[data-detail-dom-overlay="true"]') as HTMLDivElement;
  const dock = container.querySelector('#mobile-dock') as HTMLElement;
  const backBtn = container.querySelector('#mobile-detail-back') as HTMLButtonElement;
  const toast = container.querySelector('.toast') as HTMLDivElement;

  expect(overlay.parentElement).toBe(viewport);
  expect(dock.parentElement).toBe(viewport);
  expect(backBtn.parentElement).toBe(viewport);
  expect(toast.parentElement).toBe(viewport);
  expect(stage.contains(backBtn)).toBe(false);
  expect(stage.contains(toast)).toBe(false);
  expect(overlay.compareDocumentPosition(backBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(backBtn.compareDocumentPosition(toast) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(dock).not.toHaveAttribute('data-modal-hidden');
  expect(backBtn).not.toHaveAttribute('data-modal-hidden');

  rerender(renderStage(true));
  expect(dock).toHaveAttribute('data-modal-hidden', 'true');
  expect(dock).toHaveAttribute('aria-hidden', 'true');
  expect(dock.inert).toBe(true);
  expect(backBtn).toHaveAttribute('data-modal-hidden', 'true');
  expect(backBtn).toHaveAttribute('aria-hidden', 'true');
  expect(backBtn.inert).toBe(true);

  rerender(renderStage(false));
  expect(dock).not.toHaveAttribute('data-modal-hidden');
  expect(backBtn).not.toHaveAttribute('data-modal-hidden');
  expect(backBtn.inert).toBe(false);
});
