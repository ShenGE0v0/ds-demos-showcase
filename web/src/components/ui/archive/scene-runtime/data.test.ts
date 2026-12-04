import type * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { OVERVIEW_HEADER_FRACTION } from '../scene-card-painting';
import { browseSceneMethods } from './browse';
import { dataSceneMethods } from './data';
import type { ArchiveSceneRuntime } from './runtime-types';

function createFakeTexture() {
  return { dispose: vi.fn() } as unknown as THREE.CanvasTexture;
}

describe('overviewBadgeHeightFraction fallback invariant', () => {
  it('keeps OVERVIEW_HEADER_FRACTION when invalidateOverviewFullCache falls back to overviewBadgeTexture', () => {
    const baseTex = createFakeTexture();
    const cachedFullTex = createFakeTexture();
    const runtime = {
      overviewBadgeTexture: baseTex,
      overviewBadgeUniform: { value: cachedFullTex },
      overviewBadgeHeightFraction: { value: 1 },
      overviewFullCache: new Map([
        [
          0,
          {
            canvas: {} as HTMLCanvasElement,
            texture: cachedFullTex,
            headingEdge: 0.7,
            providerLoaded: true,
            hasPhoto: true,
          },
        ],
      ]),
    } as unknown as ArchiveSceneRuntime;

    dataSceneMethods.invalidateOverviewFullCache.call(runtime, 0);

    expect(runtime.overviewBadgeUniform.value).toBe(baseTex);
    expect(runtime.overviewBadgeHeightFraction.value).toBe(OVERVIEW_HEADER_FRACTION);
    expect(cachedFullTex.dispose).toHaveBeenCalledTimes(1);
    expect(runtime.overviewFullCache.size).toBe(0);
  });

  it('keeps OVERVIEW_HEADER_FRACTION when refreshRecord invalidates active header cache during intro', () => {
    const baseTex = createFakeTexture();
    const cachedHeaderTex = createFakeTexture();
    const runtime = {
      data: { records: [{ title: 'demo' }] },
      rearrange: null,
      intro: true,
      loaded: true,
      selectedIndex: 0,
      pendingOverviewBadgeRefresh: false,
      overviewBadgeDirty: false,
      detailCoverDirty: false,
      overviewBadgeFullIndex: -1,
      overviewBadgeFullDirty: false,
      overviewBadgeTexture: baseTex,
      overviewBadgeUniform: { value: cachedHeaderTex },
      overviewBadgeHeightFraction: { value: 1 },
      overviewHeaderCache: new Map([
        [
          0,
          {
            canvas: {} as HTMLCanvasElement,
            texture: cachedHeaderTex,
            headingEdge: 0.7,
            providerLoaded: true,
          },
        ],
      ]),
      overviewFullCache: new Map(),
      hoverBadgeCache: new Map(),
      hoverBadgeIndex: -1,
      hoverStickerCache: new Map(),
      hoverStickerIndex: -1,
      cardPhotoTokens: new Map(),
      cardPhotoSrc: new Map(),
      cardPhotos: new Map(),
      cardStatsOverrides: new Map(),
      invalidateOverviewFullCache: vi.fn(),
      invalidateOverviewCoverCache: vi.fn(),
      redrawDetailSticker: vi.fn(),
      isDetailBadgeActive: () => false,
      clearDetailTextSelectionState: vi.fn(),
      renderState: { invalidate: vi.fn() },
    } as unknown as ArchiveSceneRuntime;

    dataSceneMethods.refreshRecord.call(runtime, 0);

    expect(runtime.overviewBadgeUniform.value).toBe(baseTex);
    expect(runtime.overviewBadgeHeightFraction.value).toBe(OVERVIEW_HEADER_FRACTION);
    expect(runtime.pendingOverviewBadgeRefresh).toBe(true);
    expect(cachedHeaderTex.dispose).toHaveBeenCalledTimes(1);
  });

  it('uses OVERVIEW_HEADER_FRACTION in disposeReloadCaches when hoverBadgeFallback is absent', () => {
    const baseTex = createFakeTexture();
    const runtime = {
      hoverBadgeFallback: undefined,
      overviewBadgeTexture: baseTex,
      overviewBadgeUniform: { value: undefined },
      overviewBadgeHeightFraction: { value: 1 },
      overviewHeaderCache: new Map(),
      overviewFullCache: new Map(),
      hoverBadgeUniform: { value: undefined },
      hoverBadgeCache: new Map(),
      hoverStickerFrontMat: undefined,
      hoverStickerCache: new Map(),
      detailCoverFrontMat: undefined,
      detailCoverTexture: undefined,
      overviewCoverCache: new Map(),
    } as unknown as ArchiveSceneRuntime;

    browseSceneMethods.disposeReloadCaches.call(runtime);

    expect(runtime.overviewBadgeUniform.value).toBe(baseTex);
    expect(runtime.overviewBadgeHeightFraction.value).toBe(OVERVIEW_HEADER_FRACTION);
  });
});
