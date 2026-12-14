import type * as THREE from 'three';
import {
  createSelectedContentDissolveState,
  stepSelectedContentDissolve,
} from '../selected-content-dissolve';
import type { ArchiveSceneRuntime } from './runtime-types';

function releaseHeldDissolveTextures(runtime: ArchiveSceneRuntime, defer: boolean) {
  const badge = runtime.heldDissolveBadgeTexture;
  const cover = runtime.heldDissolveCoverTexture;
  runtime.heldDissolveBadgeTexture = undefined;
  runtime.heldDissolveCoverTexture = undefined;
  if (!badge && !cover) return;
  const disposeAll = () => {
    badge?.dispose();
    cover?.dispose();
  };
  if (defer) {
    setTimeout(() => {
      if (!runtime.disposed) disposeAll();
    }, 0);
  } else {
    disposeAll();
  }
}

export const contentDissolveSceneMethods = {
  isContentDissolveHoldingOld(this: ArchiveSceneRuntime): boolean {
    return Boolean(this.contentDissolve && !this.contentDissolve.swapped);
  },

  beginSelectedContentDissolve(this: ArchiveSceneRuntime): boolean {
    if (!this.loaded || !this.motion.surfaceTransitions || document.hidden) return false;
    releaseHeldDissolveTextures(this, true);

    // 标题徽章：优先直接摘取已有 0.5x 缓存（0ms）托管至离场结束，避免点击帧同步重绘 2K 画布。
    const badgeAlreadyFull =
      !this.overviewFullCache.has(this.selectedIndex) &&
      this.overviewBadgeUniform.value === this.overviewBadgeTexture &&
      this.overviewBadgeFullIndex === this.selectedIndex &&
      !this.overviewBadgeFullDirty;
    if (!badgeAlreadyFull) {
      if (!this.overviewFullCache.has(this.selectedIndex)) {
        this.bindOverviewFullBadge(this.selectedIndex);
      }
      const cachedFull = this.overviewFullCache.get(this.selectedIndex);
      if (cachedFull) {
        this.overviewFullCache.delete(this.selectedIndex);
        this.heldDissolveBadgeTexture = cachedFull.texture;
        this.overviewBadgeUniform.value = cachedFull.texture;
        this.overviewBadgeHeightFraction.value = 1;
        this.overviewBadgeHeadingEdge.value = cachedFull.headingEdge;
        this.overviewBadgeFullHeadingEdge = cachedFull.headingEdge;
      } else {
        this.drawFullOverviewBadge(this.selectedIndex);
      }
    }

    // 封面卡：同样优先摘取已有 0.5x 缓存托管，仅在完全未命中时按 0.5x 补绘一次。
    const coverAlreadyFull =
      this.detailCoverBoundIndex === this.selectedIndex &&
      this.detailCoverFrontMat?.map === this.detailCoverTexture &&
      !this.detailCoverFullDirty;
    if (!coverAlreadyFull) {
      const existingCover = this.overviewCoverCache.get(this.selectedIndex);
      if (!existingCover || existingCover.stale) {
        this.bindOverviewCover(this.selectedIndex);
      }
      const cachedCover = this.overviewCoverCache.get(this.selectedIndex);
      if (cachedCover && !cachedCover.stale) {
        this.overviewCoverCache.delete(this.selectedIndex);
        this.heldDissolveCoverTexture = cachedCover.texture;
        this.bindCoverFrontTexture(cachedCover.texture);
      } else {
        this.drawFullDetailCover(this.selectedIndex);
      }
    }

    // 贴纸若已处于最新状态直接复用，不重复绘制。
    if (this.detailStickerDirty || !this.detailStickerTexture) {
      this.redrawDetailSticker();
    }

    this.contentDissolve = createSelectedContentDissolveState();
    this.selectedContentDissolveProgress.value = 0;
    this.selectedContentDissolveHiding.value = 1;
    this.renderState.invalidate();
    return true;
  },

  finishSelectedContentDissolve(this: ArchiveSceneRuntime, skipBind = false) {
    if (!this.contentDissolve) {
      releaseHeldDissolveTextures(this, true);
      return;
    }
    const needsSwap = !this.contentDissolve.swapped;
    this.contentDissolve = null;
    this.selectedContentDissolveProgress.value = 0;
    this.selectedContentDissolveHiding.value = 1;
    if (needsSwap && !skipBind && this.loaded) {
      this.bindReloadSelectedBadge(this.selectedIndex);
    }
    releaseHeldDissolveTextures(this, true);
    this.renderState.invalidate();
  },

  updateSelectedContentDissolve(this: ArchiveSceneRuntime, dt: number, immediate: boolean) {
    if (!this.contentDissolve) return;
    const result = stepSelectedContentDissolve(this.contentDissolve, dt, immediate);
    const nextState = result.state;
    this.contentDissolve = nextState;

    // 在 820ms 离场空窗期分两帧错峰预绘新作品的 0.5x 徽章与封面，消除换档瞬间长帧尖峰。
    if (nextState?.phase === 'exit' && this.loaded) {
      if (nextState.elapsed >= 0.14 && !nextState.prebakedBadge) {
        const prevTex = this.overviewBadgeUniform.value;
        const prevFrac = this.overviewBadgeHeightFraction.value;
        const prevEdge = this.overviewBadgeHeadingEdge.value;
        this.bindOverviewFullBadge(this.selectedIndex);
        this.overviewBadgeUniform.value = prevTex;
        this.overviewBadgeHeightFraction.value = prevFrac;
        this.overviewBadgeHeadingEdge.value = prevEdge;
        nextState.prebakedBadge = true;
      }
      const nextPhotoReady = this.cardPhotos.get(this.selectedIndex) !== null;
      if (
        nextState.elapsed >= 0.34 &&
        !nextState.prebakedCover &&
        (nextPhotoReady || nextState.elapsed >= 0.52)
      ) {
        const prevCover = this.detailCoverFrontMat?.map as THREE.CanvasTexture | undefined;
        const prevBound = this.detailCoverBoundIndex;
        this.bindOverviewCover(this.selectedIndex);
        if (prevCover) this.bindCoverFrontTexture(prevCover);
        this.detailCoverBoundIndex = prevBound;
        nextState.prebakedCover = true;
      }
    }

    if (result.shouldSwap && this.loaded) {
      this.bindReloadSelectedBadge(this.selectedIndex);
      releaseHeldDissolveTextures(this, true);
    }
    this.selectedContentDissolveProgress.value = result.progress;
    this.selectedContentDissolveHiding.value = result.hiding;
    if (result.active || result.shouldSwap) {
      this.lastInteraction = this.clock;
      this.renderState.invalidate();
    }
  },
};

export type ContentDissolveSceneMethods = typeof contentDissolveSceneMethods;
