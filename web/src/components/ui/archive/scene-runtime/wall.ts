import type { WallCameraPose } from '../archive-wall';
import { stepWallGridIndex, type ArchiveLayoutMode } from '../archive-wall';
import { OVERVIEW_LIFT, SELECTED_ROW_ANCHOR_Z } from '../scene-fields';
import type { ArchiveSceneRuntime } from './runtime-types';
import { syncWallDetailOverlays } from './wall-overlays';
import { renderWallFrame } from './wall-render';

export const wallSceneMethods = {
  setLayoutMode(this: ArchiveSceneRuntime, mode: ArchiveLayoutMode) {
    const animated =
      this.loaded &&
      this.motion.selectionTransition &&
      this.motion.selectionWave &&
      !document.hidden;
    if (this.wall.mode === mode && !this.wall.pendingPageSwap) {
      if (mode === 'wall' && (this.wall.phase === 'wall' || this.wall.phase === 'rising-wall')) {
        return;
      }
      if (mode === 'wave' && (this.wall.phase === 'wave' || this.wall.phase === 'rising-wave')) {
        return;
      }
    }
    this.cancelPointer();
    this.setHover(null);
    this.wall.hoveredIndex = null;
    if (this.intro) this.finishIntro(true, false);
    if (this.rearrange) this.finishRearrange(true, false);
    for (const { group } of this.outgoing) {
      this.releaseOutgoingGroup(group);
    }
    this.outgoing.length = 0;
    this.pulses = [];
    this.frozenPulses = [];
    this.pendingPulse = null;
    this.slide.finish();
    this.consecutiveReusedFrames = 0;
    this.lastInteraction = this.clock;

    const fromDetail =
      this.targetDetail > 0 ||
      this.detail > 0.05 ||
      this.fixedDetailCameraHeld ||
      this.lift.value > OVERVIEW_LIFT + 0.05;
    const detailHandoff = fromDetail
      ? {
          position: this.camera.position.clone(),
          aim: this.cameraAim.clone(),
          fov: this.camera.fov,
          cardPosition: this.model.position.clone(),
        }
      : null;

    if (fromDetail) {
      // 详情模式下切换视图时彻底释放旧详情相机锁与退场状态，避免与档案墙/波浪转场镜头互抢抽搐。
      this.targetDetail = 0;
      this.clearDetailTextSelectionState(false);
      this.setDetailCardOpen(false);
      this.resetCoverDissolveToVisible();
      this.detailCardScrollY = 0;
      this.setDetailHover(null);
      this.detailDrawer = { value: 0, velocity: 0 };
      this.fixedDetailCameraHeld = false;
      this.fixedDetailCameraPose = undefined;
      this.fixedDetailTargetPose = undefined;
      this.fixedDetailLiftTarget = undefined;
      this.fixedDetailCameraBasis = undefined;
      this.detailCameraMove = { value: 0, velocity: 0 };
      this.detailCameraAimMove = { value: 0, velocity: 0 };
      this.returnY = null;
      this.targetRotation = 0;
      this.detail = 0;
      this.lift = { value: OVERVIEW_LIFT, velocity: 0 };
    }

    const changed = this.wall.setMode(
      mode,
      animated,
      {
        position: this.camera.position,
        aim: this.cameraAim,
        fov: this.camera.fov,
      },
      detailHandoff,
    );
    if (!changed) return;
    // 首帧从点击时刻计时，排除静置降频时的上一帧间隔。
    if (animated) this.last = performance.now() / 1000;

    if (mode === 'wall') {
      const pose = this.wall.syncBounds(
        this.container.clientWidth,
        this.container.clientHeight,
        this.data.records.length,
      );
      this.wall.ensureIndexVisible(this.selectedIndex, pose, true);
      if (
        this.loaded &&
        !this.isDetailBadgeActive() &&
        !this.isContentDissolveHoldingOld() &&
        (this.overviewBadgeFullIndex !== this.selectedIndex || this.overviewBadgeFullDirty)
      ) {
        this.bindOverviewFullBadge(this.selectedIndex);
        this.bindOverviewCover(this.selectedIndex);
        this.redrawDetailSticker();
      }
    } else {
      // 回收切回波浪前先将隐藏在地下的轨道对齐到当前选中卡匣，避免跨过交接帧时整列阵列骤跳横移。
      const chosen = this.cellPosition(this.selectedCell);
      this.columnCamera = { value: chosen.x, velocity: 0 };
      this.rail = { value: SELECTED_ROW_ANCHOR_Z - chosen.z, velocity: 0 };
      this.shoulder = { value: this.selectedCell.row, velocity: 0 };
      this.laneFocus = { value: this.selectedCell.lane, velocity: 0 };
      this.slotUnderlights.select(this.selectedCell, true);
      if (
        this.loaded &&
        !this.isDetailBadgeActive() &&
        !this.isContentDissolveHoldingOld() &&
        (this.overviewBadgeFullIndex !== this.selectedIndex || this.overviewBadgeFullDirty)
      ) {
        this.bindOverviewFullBadge(this.selectedIndex);
        this.bindOverviewCover(this.selectedIndex);
        this.redrawDetailSticker();
      }
      if (!animated) {
        this.wallFaces.hideAll();
        this.wallLight.hide();
        const floor = this.scene.getObjectByName('archive-floor');
        if (floor) floor.visible = true;
        this.model.visible = true;
        this.cameraInitialized = false;
        this.lift = { value: OVERVIEW_LIFT * this.targetReveal, velocity: 0 };
        this.slotUnderlights.setIntroGain(1);
      }
    }
    this.renderState.invalidate();
  },

  getLayoutMode(this: ArchiveSceneRuntime): ArchiveLayoutMode {
    return this.wall.mode;
  },

  isWallLayout(this: ArchiveSceneRuntime): boolean {
    return this.wall.isWallLayout;
  },

  isWallInteractive(this: ArchiveSceneRuntime): boolean {
    return this.wall.isWallInteractive;
  },

  stepWallGrid(this: ArchiveSceneRuntime, axis: 'row' | 'lane', direction: number): number {
    return stepWallGridIndex(
      this.selectedIndex,
      this.data.records.length,
      this.wall.cols,
      axis,
      direction,
    );
  },

  setWallHover(this: ArchiveSceneRuntime, index: number | null) {
    if (this.wall.hoveredIndex === index) return;
    this.wall.hoveredIndex = index;
    this.lastInteraction = this.clock;
    this.consecutiveReusedFrames = 0;
    this.onHover?.(index);
  },

  wallWorldUnitsPerPixel(this: ArchiveSceneRuntime): number {
    const h = Math.max(1, this.container.clientHeight);
    const pose = this.wall.syncBounds(this.container.clientWidth, h, this.data.records.length);
    return pose.visibleHeight / h;
  },

  scrollWallByPixels(this: ArchiveSceneRuntime, deltaPx: number) {
    if (!this.wall.isWallInteractive) return;
    this.lastInteraction = this.clock;
    this.consecutiveReusedFrames = 0;
    const worldDelta = deltaPx * this.wallWorldUnitsPerPixel();
    this.wall.scrollByWorld(worldDelta, !this.motion.selectionTransition);
    this.renderState.invalidate();
  },

  dragWallByPixels(this: ArchiveSceneRuntime, deltaPx: number) {
    if (!this.wall.isWallInteractive) return;
    this.lastInteraction = this.clock;
    this.consecutiveReusedFrames = 0;
    const worldDelta = deltaPx * this.wallWorldUnitsPerPixel();
    this.wall.dragByWorld(worldDelta);
    this.renderState.invalidate();
  },

  releaseWallDrag(this: ArchiveSceneRuntime, velocityPxPerSec: number) {
    if (!this.wall.isWallLayout) return;
    this.lastInteraction = this.clock;
    this.consecutiveReusedFrames = 0;
    const velWorld = this.motion.dragMomentum
      ? velocityPxPerSec * this.wallWorldUnitsPerPixel()
      : 0;
    this.wall.releaseDrag(velWorld);
    this.renderState.invalidate();
  },

  pickWallIndex(this: ArchiveSceneRuntime, clientX: number, clientY: number): number | null {
    if (!this.wall.isWallInteractive || this.modelBounds.isEmpty()) return null;
    const r = this.canvasRect();
    if (r.width <= 0 || r.height <= 0) return null;
    this.cursor.set(
      ((clientX - r.left) / r.width) * 2 - 1,
      (-(clientY - r.top) / r.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.cursor, this.camera);
    this.model.updateMatrixWorld();
    const instances = this.wallFaces.model?.parts[0];
    if (instances) instances.updateMatrixWorld();

    let bestDistSq = Infinity;
    let bestIndex: number | null = null;
    const testMatrix = (worldMatrix: import('three').Matrix4) => {
      if (Math.abs(worldMatrix.determinant()) < 1e-12) return false;
      this.pickInvMatrix.copy(worldMatrix).invert();
      this.pickLocalRay.copy(this.raycaster.ray).applyMatrix4(this.pickInvMatrix);
      if (!this.pickLocalRay.intersectBox(this.modelBounds, this.pickHitPoint)) {
        return false;
      }
      this.pickHitPoint.applyMatrix4(worldMatrix);
      const distSq = this.pickHitPoint.distanceToSquared(this.raycaster.ray.origin);
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        return true;
      }
      return false;
    };

    if (this.model.visible && testMatrix(this.model.matrixWorld)) {
      bestIndex = this.selectedIndex;
    }
    if (instances) {
      const worldIsIdentity = instances.matrixWorld.equals(this.pickIdentityMatrix);
      for (let i = 0; i < this.drawnWallIndices.length; i++) {
        instances.getMatrixAt(i, this.pickInstMatrix);
        if (!worldIsIdentity) {
          this.pickInstMatrix.premultiply(instances.matrixWorld);
        }
        if (testMatrix(this.pickInstMatrix)) {
          bestIndex = this.drawnWallIndices[i];
        }
      }
    }
    return bestIndex;
  },

  updateWallFrame(
    this: ArchiveSceneRuntime,
    dt: number,
    detailBlend: number,
    pose: WallCameraPose,
    wasMoving: boolean,
  ) {
    renderWallFrame(this, dt, detailBlend, pose, wasMoving);
  },

  updateWallDetailOverlays(
    this: ArchiveSceneRuntime,
    dt: number,
    detail: number,
    selVisible: boolean,
  ) {
    syncWallDetailOverlays(this, dt, detail, selVisible);
  },
};

export type WallSceneMethods = typeof wallSceneMethods;
