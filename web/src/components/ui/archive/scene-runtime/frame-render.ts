import * as THREE from 'three';
import { InstanceUpdates } from '../instance-updates';
import {
  COVER_CANVAS_H,
  COVER_CANVAS_W,
  COVER_H,
  COVER_PAD,
  COVER_W,
  STICKER_LOCAL_X,
  STICKER_LOCAL_Y,
  STICKER_TILT_Z,
} from '../detail-card-surface';
import {
  DETAIL_DOM_HEIGHT,
  DETAIL_DOM_RENDER_SCALE,
  DETAIL_DOM_WIDTH,
  computeQuadHomographyMatrix3d,
  type ProjectedCorner2D,
} from '../detail-card-projection';
import { clamp01 } from '../mist-etch-dissolve';
import { sameCell, fileAtCell, COLUMN_SPACING, ROW_SPACING } from '../archive-loop';
import {
  HOVER_PREVIEW_LIFT,
  LIGHT_OVERVIEW_APERTURE_DELTA,
  LIGHT_OVERVIEW_FOCUS_HEIGHT,
  OVERVIEW_APERTURE,
  OVERVIEW_LIFT,
} from '../scene-fields';
import {
  HOVER_STICKER_LIT_COLOR,
  HOVER_STICKER_LIT_EMISSIVE,
  HOVER_STICKER_SHADED_COLOR,
  HOVER_STICKER_SHADED_EMISSIVE,
  STICKER_PLATE_LIFT,
} from '../scene-detail-meshes';
import { executeSceneRenderPass } from '../scene-render';
import type { ArchiveSceneRuntime } from './runtime-types';
import type {
  ArchiveFrameField,
  ArchiveDetailFrame,
  ArchiveRigFrame,
  ArchiveSceneHoverLift,
} from './frame-types';

const _projCornerVec = new THREE.Vector3();
const _projTL: ProjectedCorner2D = { x: 0, y: 0 };
const _projTR: ProjectedCorner2D = { x: 0, y: 0 };
const _projBL: ProjectedCorner2D = { x: 0, y: 0 };
const _projBR: ProjectedCorner2D = { x: 0, y: 0 };

export const frameRenderSceneMethods = {
  renderFrame(
    this: ArchiveSceneRuntime,
    idle: boolean,
    trackX: number,
    hoverLift: ArchiveSceneHoverLift,
    frame: ArchiveFrameField,
    detailFrame: ArchiveDetailFrame,
    rigFrame: ArchiveRigFrame,
  ) {
    const { selectedRow, selectedLane, field } = frame;
    const { detail, selectedVisualLift, entryZ } = detailFrame;
    const { cameraMove, fixedPose, fog } = rigFrame;
    // Build and compact the instance set only after the actual damped camera
    // is final for this frame. Picking uses the same packed index-to-cell map.
    this.cells = this.visibility.update(
      this.camera,
      fog.far,
      trackX,
      entryZ + this.rail.value,
      Boolean(this.rearrange || this.rearrangeRelease),
    );
    const selectedCell = this.selectedCell;
    const outgoing = this.outgoing;
    this.drawnCells.length = 0;
    this.hoverBadgeInstance.value = -1;
    this.drawCoverage.update(this.camera, fog.far + 1.5);
    this.shadowCoverage?.begin();
    const primaryInstance = this.instances[0];
    if (primaryInstance) {
      this.matrixUpdates ??= new InstanceUpdates(primaryInstance.instanceMatrix);
    }
    if (this.slotLightAttribute) {
      this.slotLightUpdates ??= new InstanceUpdates(this.slotLightAttribute);
    }
    if (this.neighborLightAttribute) {
      this.neighborLightUpdates ??= new InstanceUpdates(this.neighborLightAttribute);
    }
    if (this.lateralLightAttribute) {
      this.lateralLightUpdates ??= new InstanceUpdates(this.lateralLightAttribute);
    }
    if (this.topRailLightAttribute) {
      this.topRailLightUpdates ??= new InstanceUpdates(this.topRailLightAttribute);
    }
    let hoverStickerFound = false;
    const useRearrangeOffsets = Boolean(this.rearrange || this.rearrangeRelease);
    if (useRearrangeOffsets) this.rearrangeRowOffsets.clear();
    for (const cell of this.cells) {
      const { row, lane } = cell;
      if (row === selectedCell.row && lane === selectedCell.lane) continue;
      let isOutgoing = false;
      for (let oIdx = 0; oIdx < outgoing.length; oIdx++) {
        const oCell = outgoing[oIdx].cell;
        if (row === oCell.row && lane === oCell.lane) {
          isOutgoing = true;
          break;
        }
      }
      if (isOutgoing) continue;
      let shiftX = 0;
      if (useRearrangeOffsets) {
        let cached = this.rearrangeRowOffsets.get(row);
        if (cached === undefined) {
          cached = this.currentRearrangeShiftX(row);
          this.rearrangeRowOffsets.set(row, cached);
        }
        shiftX = cached;
      }
      const x = (lane - 2) * COLUMN_SPACING - trackX + shiftX;
      const y = -4.6 + field(row, lane) + hoverLift(cell);
      const z = (row - 15.5) * ROW_SPACING + entryZ + this.rail.value;
      if (!this.visibility.intersects(x, y, z)) continue;
      const slope = field(row + 0.5, lane) - field(row - 0.5, lane);
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(slope * 0.024, 0, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.shadowCoverage?.add(this.dummy.matrix);
      if (!this.drawCoverage.contains(x, y, z)) continue;
      const i = this.drawnCells.length;
      if (primaryInstance) this.ensureInstanceCapacity(i + 1);
      this.drawnCells.push(cell);
      if (this.hoverCell && sameCell(cell, this.hoverCell)) {
        this.hoverBadgeInstance.value = i;
        this.drawHoverBadge(fileAtCell(cell, this.coordinateOrigin.row, this.data));
      }
      if (this.hoverStickerCell && sameCell(cell, this.hoverStickerCell)) {
        hoverStickerFound = true;
        this.hoverStickerMatrix.copy(this.dummy.matrix);
      }
      this.slotLightUpdates?.scalar(i, this.slotUnderlights.directFor(cell));
      this.neighborLightUpdates?.scalar(i, this.slotUnderlights.reflectionFor(cell));
      this.lateralLightUpdates?.scalar(i, this.slotUnderlights.lateralFor(cell));
      this.topRailLightUpdates?.scalar(i, this.slotUnderlights.topRailFor(cell));
      this.matrixUpdates?.set(i * 16, this.dummy.matrix.elements);
    }
    const countChanged = primaryInstance ? primaryInstance.count !== this.drawnCells.length : false;
    const visibleMatricesChanged = this.matrixUpdates?.commit() ?? false;
    const shadowMatricesChanged = this.shadowCoverage?.commit() ?? false;
    const slotLightsChanged = this.slotLightUpdates?.commit() ?? false;
    const neighborLightsChanged = this.neighborLightUpdates?.commit() ?? false;
    const lateralLightsChanged = this.lateralLightUpdates?.commit() ?? false;
    const topRailLightsChanged = this.topRailLightUpdates?.commit() ?? false;
    const geometryChanged = visibleMatricesChanged || shadowMatricesChanged;
    const matricesChanged =
      geometryChanged ||
      slotLightsChanged ||
      neighborLightsChanged ||
      lateralLightsChanged ||
      topRailLightsChanged;
    for (const inst of this.instances) {
      inst.count = this.drawnCells.length;
    }
    if (this.hoverStickerGroup && this.hoverStickerFrontMat && this.hoverStickerShadowMat) {
      if (this.hoverStickerCell && hoverStickerFound) {
        const hoverFile = fileAtCell(this.hoverStickerCell, this.coordinateOrigin.row, this.data);
        this.bindHoverStickerTexture(hoverFile);
        const direct = THREE.MathUtils.clamp(
          this.slotUnderlights.directFor(this.hoverStickerCell) * this.overviewSlotLightGain.value,
          0,
          1,
        );
        const liftBlend = THREE.MathUtils.smoothstep(
          hoverLift(this.hoverStickerCell),
          0.03,
          HOVER_PREVIEW_LIFT * 0.75,
        );
        this.hoverStickerMatrix.decompose(
          this.hoverStickerPos,
          this.hoverStickerQuat,
          this.hoverStickerScale,
        );
        this.hoverStickerGroup.position
          .set(STICKER_LOCAL_X, STICKER_LOCAL_Y, this.glassFrontZ + STICKER_PLATE_LIFT)
          .applyMatrix4(this.hoverStickerMatrix);
        this.hoverStickerGroup.quaternion.copy(this.hoverStickerQuat);
        this.hoverStickerGroup.rotateZ(STICKER_TILT_Z);
        this.hoverStickerFrontMat.color
          .copy(HOVER_STICKER_SHADED_COLOR)
          .lerp(HOVER_STICKER_LIT_COLOR, direct);
        this.hoverStickerFrontMat.emissive
          .copy(HOVER_STICKER_SHADED_EMISSIVE)
          .lerp(HOVER_STICKER_LIT_EMISSIVE, direct);
        this.hoverStickerFrontMat.emissiveIntensity = THREE.MathUtils.lerp(0.1, 0.5, direct);
        this.hoverStickerFrontMat.opacity = liftBlend;
        this.hoverStickerShadowMat.opacity =
          0.52 * liftBlend * THREE.MathUtils.lerp(0.55, 1, direct);
        this.hoverStickerGroup.visible = liftBlend > 0.01;
      } else {
        this.hoverStickerGroup.visible = false;
      }
    }
    // Picking uses only the first instanced surface. The other batches disable
    // renderer culling and do not need an O(n) bound recomputation each frame.
    if (primaryInstance && (geometryChanged || countChanged || !primaryInstance.boundingSphere)) {
      primaryInstance.computeBoundingSphere();
    }
    let neighborTop = -Infinity;
    const lane = selectedLane,
      row = selectedRow;
    for (let r = row - 5; r <= row + 5; r++) {
      if (r !== row) neighborTop = Math.max(neighborTop, -4.6 + field(r, lane) + 3.76);
    }
    for (const o of this.outgoing) {
      if (o.cell.lane === lane && Math.abs(o.cell.row - row) <= 5) {
        neighborTop = Math.max(neighborTop, o.group.position.y + 3.76);
      }
    }
    this.clearance = this.model.position.y - selectedVisualLift - neighborTop;
    const detailSettled = Boolean(this.targetDetail) && detail > 0.9 && this.pulseGain < 0.01;
    const wasInspectable = this.canInspect;
    this.canInspect = detailSettled && this.clearance > 0.3;
    // 入场过渡期间的指针样本同样会被跳过；可检视的那一刻补算一次。
    if (this.canInspect && !wasInspectable && this.targetDetail > 0) {
      this.detailHoverRefreshPending = true;
    }
    // 旋转收敛后补算一次悬停：手势结束到落定之间的指针样本不会再被吞掉。
    if (
      this.detailHoverRefreshPending &&
      this.canInspect &&
      !this.dragging &&
      Math.abs(this.rotation - this.targetRotation) <= 0.004
    ) {
      this.detailHoverRefreshPending = false;
      this.refreshDetailHover();
    }
    const fixedDetailRaised =
      detailSettled &&
      this.fixedDetailLiftTarget !== undefined &&
      this.lift.value >= this.fixedDetailLiftTarget - 0.04;
    const inspectionReady = fixedDetailRaised && this.canInspect;
    let inspectionState = 'preview';
    if (this.returnY !== null) inspectionState = 'aligning';
    else if (inspectionReady) inspectionState = 'ready';
    else if (fixedDetailRaised) inspectionState = 'raised';
    else if (this.targetDetail) inspectionState = 'lifting';
    if (inspectionState !== this.lastInspectionState) {
      this.lastInspectionState = inspectionState;
      this.container.dataset.inspection = inspectionState;
    }
    if (
      this.fixedDetailCameraHeld &&
      !this.targetDetail &&
      detail < 0.01 &&
      this.returnY === null &&
      this.detailCameraMove.value < 0.001 &&
      Math.abs(this.detailCameraMove.velocity) < 0.002 &&
      this.detailCameraAimMove.value < 0.001 &&
      Math.abs(this.detailCameraAimMove.velocity) < 0.002 &&
      Math.abs(this.lift.value - OVERVIEW_LIFT) < 0.02
    ) {
      this.fixedDetailCameraHeld = false;
      this.fixedDetailCameraPose = undefined;
      this.fixedDetailTargetPose = undefined;
      this.fixedDetailLiftTarget = undefined;
      this.fixedDetailCameraBasis = undefined;
      this.detailCameraMove.value = 0;
      this.detailCameraMove.velocity = 0;
      this.detailCameraAimMove.value = 0;
      this.detailCameraAimMove.velocity = 0;
    }
    const bokehUniforms = this.bokeh.uniforms as Record<
      string,
      {
        value: number;
      }
    >;
    if (fixedPose) {
      bokehUniforms.focus.value = THREE.MathUtils.lerp(
        fixedPose.focusDepth,
        this.fixedDetailTargetPose?.focusDepth ?? fixedPose.focusDepth,
        cameraMove,
      );
    } else {
      const focalPoint = this.focalPointScratch
        .copy(this.model.position)
        .setY(this.model.position.y + LIGHT_OVERVIEW_FOCUS_HEIGHT)
        .applyMatrix4(this.camera.matrixWorldInverse);
      bokehUniforms.focus.value = -focalPoint.z;
    }
    this.lastRenderedFocusDepth = bokehUniforms.focus.value;
    const nextBokehEnabled = this.shouldEnableBokeh();
    if (this.bokeh.enabled !== nextBokehEnabled) {
      this.bokeh.enabled = nextBokehEnabled;
      this.container.dataset.renderQuality = JSON.stringify({
        ...this.readRenderMetrics(),
        depthOfField: nextBokehEnabled ? this.quality.depthOfField : 0,
      });
      this.renderState.invalidate();
    }
    bokehUniforms.aperture.value =
      ((OVERVIEW_APERTURE - LIGHT_OVERVIEW_APERTURE_DELTA) * this.quality.depthOfField) / 100;
    const transmission = this.transmissionScale;
    if (this.renderer.transmissionResolutionScale !== transmission) {
      this.renderer.transmissionResolutionScale = transmission;
      this.container.dataset.renderQuality = JSON.stringify({
        ...this.readRenderMetrics(),
        transmission,
      });
      this.renderState.invalidate();
    }
    const nextBloomEnabled = !(this.detail >= 0.99 && this.targetDetail > 0);
    if (this.bloom.enabled !== nextBloomEnabled) {
      this.bloom.enabled = nextBloomEnabled;
      this.renderState.invalidate();
    }
    const renderResult = executeSceneRenderPass({
      scene: this.scene,
      camera: this.camera,
      renderer: this.renderer,
      composer: this.composer,
      superPerformance: this.superPerformance,
      fog,
      studioSkyLight: this.studioSkyLight,
      overviewTrackOffset: this.overviewTrackOffset,
      overviewSlotLightGain: this.overviewSlotLightGain,
      overviewSelectedSlotProximity: this.overviewSelectedSlotProximity,
      overviewAreaLight: this.overviewAreaLight,
      overviewSlotLightsUniform: this.overviewSlotLightsUniform,
      overviewBadgeUniform: this.overviewBadgeUniform,
      overviewBadgeHeightFraction: this.overviewBadgeHeightFraction,
      overviewBadgeHeadingEdge: this.overviewBadgeHeadingEdge,
      hoverBadgeInstance: this.hoverBadgeInstance,
      hoverBadgeUniform: this.hoverBadgeUniform,
      light: this.light,
      fillLight: this.fillLight,
      bokehEnabled: this.bokeh.enabled,
      bloomEnabled: this.bloom.enabled,
      bokehFocus: bokehUniforms.focus.value,
      bokehAperture: bokehUniforms.aperture.value,
      introElapsed: this.intro?.elapsed ?? -1,
      rearrangeElapsed: this.rearrange?.elapsed ?? -1,
      rearrangeReleaseAge: this.rearrangeRelease?.age ?? -1,
      slotLightAttribute: this.slotLightAttribute,
      neighborLightAttribute: this.neighborLightAttribute,
      lateralLightAttribute: this.lateralLightAttribute,
      topRailLightAttribute: this.topRailLightAttribute,
      renderState: this.renderState,
      shadowState: this.shadowState,
      shadowStale: this.shadowStale,
      shadowTick: this.shadowTick,
      matricesChanged,
      throttleShadow:
        idle || this.holdingArchive || this.archiveMomentum !== null || this.outgoing.length > 0,
    });
    this.shadowStale = renderResult.shadowStale;
    this.shadowTick = renderResult.shadowTick;
    if (!renderResult.rendered) {
      this.reusedFrames++;
      this.consecutiveReusedFrames++;
    } else {
      this.consecutiveReusedFrames = 0;
      this.renderedFrames++;
    }

    const projectionCallback = this.onDetailCardProjection;
    if (projectionCallback) {
      const progress = this.detailCoverDissolveProgress.value;
      const showDom =
        this.targetDetail > 0 &&
        !this.usePortraitDetailSheet() &&
        Boolean(this.detailCoverGroup?.visible) &&
        progress > 0.001;
      if (!showDom || !this.detailCoverGroup) {
        if (this.lastDetailProjectionKey !== '') {
          this.lastDetailProjectionKey = '';
          projectionCallback(null);
        }
      } else {
        this.camera.updateMatrixWorld();
        this.detailCoverGroup.updateMatrixWorld();
        const innerHalfW = COVER_W / 2 - (COVER_PAD / COVER_CANVAS_W) * COVER_W;
        const innerHalfH = COVER_H / 2 - (COVER_PAD / COVER_CANVAS_H) * COVER_H;
        const canvasRect = this.canvasRect();
        if (!this.cachedViewportRect || this.cachedViewportRect.width <= 0) {
          const viewportEl = this.container.parentElement?.parentElement;
          this.cachedViewportRect = viewportEl ? viewportEl.getBoundingClientRect() : canvasRect;
        }
        const viewportRect = this.cachedViewportRect;
        const offsetX = canvasRect.left - viewportRect.left;
        const offsetY = canvasRect.top - viewportRect.top;
        const mw = this.detailCoverGroup.matrixWorld;
        const projectCorner = (lx: number, ly: number, out: ProjectedCorner2D) => {
          _projCornerVec.set(lx, ly, 0).applyMatrix4(mw).project(this.camera);
          out.x = (_projCornerVec.x * 0.5 + 0.5) * canvasRect.width + offsetX;
          out.y = (-_projCornerVec.y * 0.5 + 0.5) * canvasRect.height + offsetY;
        };
        projectCorner(-innerHalfW, innerHalfH, _projTL);
        projectCorner(innerHalfW, innerHalfH, _projTR);
        projectCorner(-innerHalfW, -innerHalfH, _projBL);
        projectCorner(innerHalfW, -innerHalfH, _projBR);
        // 超采样：单应矩阵按放大后的局部尺寸求解，图层自己同步放大字号与内边距。
        // 浏览器于是按 2 倍光栅化再透视缩放，斜视角下的近端不再被位图插值糊掉。
        const renderScale = DETAIL_DOM_RENDER_SCALE;
        const matrix3d = computeQuadHomographyMatrix3d(
          DETAIL_DOM_WIDTH * renderScale,
          DETAIL_DOM_HEIGHT * renderScale,
          _projTL,
          _projTR,
          _projBL,
          _projBR,
        );
        if (!matrix3d) {
          if (this.lastDetailProjectionKey !== '') {
            this.lastDetailProjectionKey = '';
            projectionCallback(null);
          }
        } else {
          const opacity = clamp01(progress * 1.35);
          const interactive = this.detailDrawerOpen && progress >= 0.85 && !this.dragging;
          const key = `${matrix3d}|${progress.toFixed(4)}|${opacity.toFixed(3)}|${interactive ? 1 : 0}|${renderScale}`;
          if (key !== this.lastDetailProjectionKey) {
            this.lastDetailProjectionKey = key;
            projectionCallback({
              visible: progress > 0.001,
              matrix3d,
              opacity,
              dissolveProgress: progress,
              interactive,
              renderScale,
            });
          }
        }
      }
    }
  },
};

export type FrameRenderSceneMethods = typeof frameRenderSceneMethods;
