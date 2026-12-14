import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createArchiveStore } from './data';
import {
  OVERVIEW_BADGE_HEIGHT,
  OVERVIEW_BADGE_WIDTH,
} from './scene-card-painting';
import { contentDissolveSceneMethods } from './scene-runtime/content-dissolve';
import { dataSceneMethods } from './scene-runtime/data';
import type { ArchiveSceneRuntime } from './scene-runtime/runtime-types';
import {
  SELECTED_CONTENT_DISSOLVE_ENTER_SEC,
  SELECTED_CONTENT_DISSOLVE_EXIT_SEC,
  buildMistEtchDissolveGLSL,
  contentDissolveShadowScale,
  createSelectedContentDissolveState,
  stepSelectedContentDissolve,
} from './selected-content-dissolve';

describe('selected-content-dissolve', () => {
  it('按 820ms 线性离场 + 720ms 入场推进并在离场结束时刻触发一次数据切换', () => {
    expect(SELECTED_CONTENT_DISSOLVE_EXIT_SEC).toBeCloseTo(0.82, 5);
    expect(SELECTED_CONTENT_DISSOLVE_ENTER_SEC).toBeCloseTo(0.72, 5);

    let state = createSelectedContentDissolveState();
    expect(state).toEqual({ phase: 'exit', elapsed: 0, swapped: false });

    // 离场前半程（410ms）：保持与 mist-etch 一致的线性蚀刻节奏，不提前消散为空
    const midExit = stepSelectedContentDissolve(state, 0.41, false);
    expect(midExit.active).toBe(true);
    expect(midExit.shouldSwap).toBe(false);
    expect(midExit.hiding).toBe(1);
    expect(midExit.progress).toBeCloseTo(0.5, 4);
    state = midExit.state!;

    // 跨过 820ms：触发一次 shouldSwap 并切到入场阶段（此时新内容从 0 可见度起步）
    const atSwap = stepSelectedContentDissolve(state, 0.42, false);
    expect(atSwap.active).toBe(true);
    expect(atSwap.shouldSwap).toBe(true);
    expect(atSwap.hiding).toBe(0);
    expect(atSwap.progress).toBe(1);
    expect(atSwap.state).toEqual({ phase: 'enter', elapsed: 0, swapped: true });
    state = atSwap.state!;

    // 入场半程：progress 单调下降且 hiding=0，不会再二次触发 swap
    const midEnter = stepSelectedContentDissolve(state, 0.36, false);
    expect(midEnter.active).toBe(true);
    expect(midEnter.shouldSwap).toBe(false);
    expect(midEnter.hiding).toBe(0);
    expect(midEnter.progress).toBeCloseTo(0.5, 4);
    state = midEnter.state!;

    // 跨过 720ms：完成并归零
    const done = stepSelectedContentDissolve(state, 0.37, false);
    expect(done.active).toBe(false);
    expect(done.shouldSwap).toBe(false);
    expect(done.progress).toBe(0);
    expect(done.state).toBeNull();
  });

  it('immediate 模式在未换数据时立即触发一次换数据并复位', () => {
    const exitState = createSelectedContentDissolveState();
    const res = stepSelectedContentDissolve(exitState, 0.016, true);
    expect(res.active).toBe(false);
    expect(res.shouldSwap).toBe(true);
    expect(res.progress).toBe(0);
    expect(res.state).toBeNull();

    const afterSwapRes = stepSelectedContentDissolve(
      { phase: 'enter', elapsed: 0.2, swapped: true },
      0.016,
      true,
    );
    expect(afterSwapRes.active).toBe(false);
    expect(afterSwapRes.shouldSwap).toBe(false);
    expect(afterSwapRes.state).toBeNull();
  });

  it('阴影衰减函数与 8 层斜向微蚀刻 GLSL 生成符合预期', () => {
    expect(contentDissolveShadowScale(0)).toBe(1);
    expect(contentDissolveShadowScale(0.5)).toBeGreaterThan(0.2);
    expect(contentDissolveShadowScale(0.5)).toBeLessThan(0.8);
    expect(contentDissolveShadowScale(1)).toBe(0);

    const glsl = buildMistEtchDissolveGLSL('badgeMistDissolve', 28, 18, 193);
    expect(glsl).toContain('vec2 badgeMistDissolve(vec2 uv, float progress, float hiding)');
    expect(glsl).toContain('floor(score * 8.0)');
    expect(glsl).toContain('193.0');
  });

  it('优先零重绘摘取已有 0.5x 缓存纹理托管，并在 820ms 分帧预绘后无缝换档释放', async () => {
    const store = createArchiveStore([
      {
        id: 'demo-a',
        title: '作品 A',
        en: 'DeepSeek-V3.2',
        department: '演示',
        category: '全部',
        date: '2026-12-12',
        lead: 'author-a',
        abstract: '描述 A',
        cover: '/covers/a.png',
      },
      {
        id: 'demo-b',
        title: '作品 B',
        en: 'Qwen-Max',
        department: '演示',
        category: '全部',
        date: '2026-12-13',
        lead: 'author-b',
        abstract: '描述 B',
        cover: '/covers/b.png',
      },
    ]);

    const heldBadgeTex = new THREE.CanvasTexture(document.createElement('canvas'));
    const heldCoverTex = new THREE.CanvasTexture(document.createElement('canvas'));
    const badgeDisposeSpy = vi.spyOn(heldBadgeTex, 'dispose');
    const coverDisposeSpy = vi.spyOn(heldCoverTex, 'dispose');
    const overviewBadgeTexture = new THREE.Texture();
    const detailCoverTexture = new THREE.Texture();
    const detailStickerTexture = new THREE.Texture();
    const drawFullOverviewBadge = vi.fn();
    const drawFullDetailCover = vi.fn();
    const redrawDetailSticker = vi.fn();
    const bindOverviewFullBadge = vi.fn();
    const bindOverviewCover = vi.fn();
    const bindReloadSelectedBadge = vi.fn();
    const applyReloadStateAndOverrides = vi.fn();
    const disposeReloadCaches = vi.fn();
    const bindCoverFrontTexture = vi.fn();
    const loadCardPhoto = vi.fn();
    const getModelProviderLogo = vi.fn();
    const triggerPageSwap = vi.fn();
    const invalidate = vi.fn();

    const runtime = {
      loaded: true,
      clock: 5,
      lastInteraction: 0,
      selectedIndex: 0,
      selectedSlot: 1,
      selectedCell: { lane: 0, row: 0 },
      coordinateOrigin: { lane: 0, row: 0 },
      rotation: 0,
      targetRotation: 0,
      returnY: null,
      hoverStickerGroup: undefined,
      outgoing: [],
      pulses: [],
      frozenPulses: [],
      pendingPulse: null,
      detailDrawer: { value: 0, velocity: 0 },
      detailCardScrollY: 0,
      detailHoveredHotspot: null,
      detailCoverBoundIndex: 0,
      detailCoverDirty: false,
      detailCoverFullDirty: false,
      detailStickerDirty: false,
      navigatingDrag: false,
      motion: {
        surfaceTransitions: true,
        selectionTransition: true,
        selectionWave: true,
        detailTransition: true,
        ambientBreath: true,
        rollingText: true,
        dragMomentum: true,
      },
      data: store,
      wall: {
        mode: 'wall',
        pendingPageSwap: null,
        triggerPageSwap,
      },
      wallFaces: { invalidate: vi.fn() },
      wallLight: { hide: vi.fn() },
      slotUnderlights: { select: vi.fn() },
      renderState: { invalidate },
      disposed: false,
      overviewBadgeTexture,
      detailCoverTexture,
      detailStickerTexture,
      detailCoverFrontMat: { map: heldCoverTex, emissiveMap: heldCoverTex },
      overviewBadgeUniform: { value: heldBadgeTex },
      overviewHeaderCache: new Map(),
      hoverBadgeCache: new Map(),
      hoverBadgeFallback: undefined,
      hoverBadgeUniform: { value: undefined },
      hoverBadgeInstance: { value: -1 },
      hoverBadgeIndex: -1,
      hoverStickerCache: new Map(),
      hoverStickerIndex: -1,
      invalidateOverviewCoverCache: vi.fn(),
      overviewBadgeHeightFraction: { value: 1 },
      overviewBadgeHeadingEdge: { value: 0.28 },
      overviewBadgeFullHeadingEdge: 0.28,
      overviewBadgeFullIndex: -1,
      overviewBadgeFullDirty: true,
      overviewBadgeCanvas: { width: OVERVIEW_BADGE_WIDTH, height: OVERVIEW_BADGE_HEIGHT },
      overviewFullCache: new Map([
        [
          0,
          {
            canvas: document.createElement('canvas'),
            texture: heldBadgeTex,
            headingEdge: 0.31,
            providerLoaded: true,
            hasPhoto: true,
          },
        ],
      ]),
      overviewCoverCache: new Map([
        [
          0,
          {
            canvas: document.createElement('canvas'),
            texture: heldCoverTex,
            hasPhoto: true,
            stale: false,
          },
        ],
      ]),
      cardPhotos: new Map([[0, new Image()]]),
      cardPhotoTokens: new Map(),
      cardPhotoSrc: new Map(),
      cardPhotoSeq: 0,
      cardStatsOverrides: new Map(),
      contentDissolve: null,
      selectedContentDissolveProgress: { value: 0 },
      selectedContentDissolveHiding: { value: 1 },
      heldDissolveBadgeTexture: undefined,
      heldDissolveCoverTexture: undefined,
      drawFullOverviewBadge,
      drawFullDetailCover,
      redrawDetailSticker,
      bindOverviewFullBadge,
      bindOverviewCover,
      bindReloadSelectedBadge,
      applyReloadStateAndOverrides,
      disposeReloadCaches,
      bindCoverFrontTexture,
      loadCardPhoto,
      getModelProviderLogo,
      cancelPointer: vi.fn(),
      setHover: vi.fn(),
      hoverLifts: new Map(),
      hoverStickerCell: null,
      finishIntro: vi.fn(),
      introRelease: null,
      finishRearrange: vi.fn(),
      rearrangeRelease: null,
      archiveMomentum: null,
      releaseOutgoingGroup: vi.fn(),
      setDetailCardOpen: vi.fn(),
      resetCoverDissolveToVisible: vi.fn(),
      cellPosition: vi.fn(() => new THREE.Vector3(0, 0, 0)),
      ...contentDissolveSceneMethods,
      ...dataSceneMethods,
    } as unknown as ArchiveSceneRuntime;

    expect(runtime.beginSelectedContentDissolve()).toBe(true);
    // 命中 0.5x 缓存与未脏贴纸：点击帧零同步重绘！
    expect(drawFullOverviewBadge).not.toHaveBeenCalled();
    expect(drawFullDetailCover).not.toHaveBeenCalled();
    expect(redrawDetailSticker).not.toHaveBeenCalled();
    expect(runtime.heldDissolveBadgeTexture).toBe(heldBadgeTex);
    expect(runtime.heldDissolveCoverTexture).toBe(heldCoverTex);
    expect(runtime.overviewFullCache.has(0)).toBe(false);
    expect(runtime.overviewCoverCache.has(0)).toBe(false);

    // 替换成新排序（demo-b 排第 0 位），保旧微溶解路径仍保持旧托管纹理在线
    store.setArchiveDataset([
      {
        id: 'demo-b',
        title: '作品 B',
        en: 'Qwen-Max',
        department: '演示',
        category: '全部',
        date: '2026-12-13',
        lead: 'author-b',
        abstract: '描述 B',
        cover: '/covers/b.png',
      },
    ]);
    runtime.reloadData(0, { preserveSelectedContentDissolve: true });

    expect(triggerPageSwap).not.toHaveBeenCalled();
    expect(bindReloadSelectedBadge).not.toHaveBeenCalled();
    expect(loadCardPhoto).toHaveBeenCalledWith('/covers/b.png', 0, false);
    expect(runtime.overviewBadgeUniform.value).toBe(heldBadgeTex);

    // 离场期间若后台新详情到达触发 refreshRecord，不得标脏或重绘旧贴纸为新作品内容
    runtime.refreshRecord(0, { coverChanged: true, statsChanged: true });
    expect(runtime.detailStickerDirty).toBe(false);
    expect(redrawDetailSticker).not.toHaveBeenCalled();

    // 160ms：分帧预绘新徽章，但立刻恢复旧徽章纹理显示
    runtime.updateSelectedContentDissolve(0.16, false);
    expect(bindOverviewFullBadge).toHaveBeenCalledWith(0);
    expect(bindOverviewCover).not.toHaveBeenCalled();
    expect(runtime.overviewBadgeUniform.value).toBe(heldBadgeTex);

    // 400ms：分帧预绘新封面，但立刻恢复旧封面纹理显示
    runtime.updateSelectedContentDissolve(0.24, false);
    expect(bindOverviewCover).toHaveBeenCalledWith(0);
    expect(runtime.detailCoverBoundIndex).toBe(0);
    expect(bindReloadSelectedBadge).not.toHaveBeenCalled();

    // 跨过 820ms 离场结束：切换绑定新卡内容并延后释放旧托管纹理
    runtime.updateSelectedContentDissolve(0.43, false);
    expect(bindReloadSelectedBadge).toHaveBeenCalledTimes(1);
    expect(bindReloadSelectedBadge).toHaveBeenCalledWith(0);
    expect(runtime.heldDissolveBadgeTexture).toBeUndefined();
    expect(runtime.heldDissolveCoverTexture).toBeUndefined();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(badgeDisposeSpy).toHaveBeenCalledTimes(1);
    expect(coverDisposeSpy).toHaveBeenCalledTimes(1);

    // 720ms 入场完成：完全清晰静止
    runtime.updateSelectedContentDissolve(0.73, false);
    expect(runtime.contentDissolve).toBeNull();
    expect(runtime.selectedContentDissolveProgress.value).toBe(0);
  });
});
