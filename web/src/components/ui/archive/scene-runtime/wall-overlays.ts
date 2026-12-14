import * as THREE from 'three';
import {
  COVER_LOCAL_X,
  COVER_LOCAL_Y,
  STICKER_LOCAL_X,
  STICKER_LOCAL_Y,
  STICKER_TILT_Z,
} from '../detail-card-surface';
import { damp } from '../motion';
import {
  COVER_LIT_COLOR,
  COVER_LIT_EMISSIVE,
  HOVER_STICKER_LIT_COLOR,
  HOVER_STICKER_LIT_EMISSIVE,
  STICKER_HOVER_PEEL,
  STICKER_PLATE_LIFT,
  STICKER_REST_CORNER,
  stickerPeelLift,
} from '../scene-detail-meshes';
import { snapSpring } from '../scene-fields';
import { contentDissolveShadowScale } from '../selected-content-dissolve';
import type { ArchiveSceneRuntime } from './runtime-types';

/** 档案墙模式下同步主选中卡匣的贴纸与封面卡。 */
export function syncWallDetailOverlays(
  scene: ArchiveSceneRuntime,
  dt: number,
  detail: number,
  selVisible: boolean,
) {
  scene.updateCoverDissolve(dt, !scene.motion.surfaceTransitions || document.hidden);
  const stickerHovering =
    scene.isDetailBadgeActive() &&
    (scene.detailHoveredHotspot === 'note' || scene.detailHoveredHotspot === 'copy-prompt');
  const restPeel = detail > 0.5 ? 0.24 : 0.1;
  const hoveredCorner =
    stickerHovering && scene.detailStickerHoverCorner >= 0 ? scene.detailStickerHoverCorner : -1;
  let otherLift = 0;
  for (let corner = 0; corner < scene.detailStickerCornerPeel.length; corner++) {
    if (corner === hoveredCorner) continue;
    const rest = corner === STICKER_REST_CORNER ? restPeel : 0;
    otherLift = Math.max(
      otherLift,
      stickerPeelLift(scene.detailStickerCornerPeel[corner].value) - stickerPeelLift(rest),
    );
  }
  const handover = 1 - THREE.MathUtils.smoothstep(otherLift, 0.004, 0.012);
  for (let corner = 0; corner < scene.detailStickerCornerPeel.length; corner++) {
    const spring = scene.detailStickerCornerPeel[corner];
    const base = corner === STICKER_REST_CORNER ? restPeel : 0;
    const target = corner === hoveredCorner ? base + (STICKER_HOVER_PEEL - base) * handover : base;
    if (!scene.motion.detailTransition) {
      spring.value = target;
      spring.velocity = 0;
    } else {
      damp(spring, target, 10, dt);
      snapSpring(spring, target);
    }
    scene.detailStickerPeelScratch[corner] = spring.value;
  }

  if (scene.detailStickerGroup) {
    if (!selVisible) {
      scene.detailStickerGroup.visible = false;
    } else {
      if (scene.detailStickerDirty && !scene.isContentDissolveHoldingOld()) {
        scene.redrawDetailSticker();
      }
      scene.detailStickerGroup.visible = true;
      scene.detailStickerGroup.position
        .set(STICKER_LOCAL_X, STICKER_LOCAL_Y, scene.glassFrontZ + STICKER_PLATE_LIFT)
        .applyMatrix4(scene.model.matrixWorld);
      scene.detailStickerGroup.quaternion.copy(scene.model.quaternion);
      scene.detailStickerGroup.rotateZ(STICKER_TILT_Z);
      scene.applyStickerPeel(scene.detailStickerPeelScratch);
      scene.detailStickerShadowPeel.value.set(
        scene.detailStickerPeelScratch[0],
        scene.detailStickerPeelScratch[1],
        scene.detailStickerPeelScratch[2],
        scene.detailStickerPeelScratch[3],
      );
      const dissolveShadow = contentDissolveShadowScale(scene.selectedContentDissolveProgress.value);
      if (scene.detailStickerFrontMat) {
        scene.detailStickerFrontMat.color.copy(HOVER_STICKER_LIT_COLOR);
        scene.detailStickerFrontMat.emissive.copy(HOVER_STICKER_LIT_EMISSIVE);
        scene.detailStickerFrontMat.emissiveIntensity = 0.46;
        scene.detailStickerFrontMat.opacity = 1;
      }
      if (scene.detailStickerBackMat) {
        scene.detailStickerBackMat.emissiveIntensity = 0.48;
        scene.detailStickerBackMat.opacity = dissolveShadow;
      }
      if (scene.detailStickerShadowMat) {
        scene.detailStickerShadowMat.opacity = 0.82 * dissolveShadow;
      }
    }
  }

  if (scene.detailCoverGroup) {
    const showCover = selVisible && scene.detailCoverBoundIndex === scene.selectedIndex;
    if (!showCover) {
      scene.detailCoverGroup.visible = false;
    } else {
      scene.detailCoverGroup.visible = true;
      scene.detailCoverGroup.position
        .set(COVER_LOCAL_X, COVER_LOCAL_Y, scene.glassFrontZ + STICKER_PLATE_LIFT)
        .applyMatrix4(scene.model.matrixWorld);
      scene.detailCoverGroup.quaternion.copy(scene.model.quaternion);
      if (
        scene.targetDetail > 0 &&
        !scene.usePortraitDetailSheet() &&
        (scene.detailDrawerOpen || scene.detailCoverDissolveMode !== 'visible') &&
        !scene.detailPulloutLayout
      ) {
        scene.redrawDetailUnderlayCard();
      }
      const dissolveShadow = contentDissolveShadowScale(scene.selectedContentDissolveProgress.value);
      if (scene.detailCoverFrontMat) {
        // 墙面正视时主光与封面自发光叠加，给高亮区域留出余量。
        scene.detailCoverFrontMat.color.copy(COVER_LIT_COLOR).multiplyScalar(0.82);
        scene.detailCoverFrontMat.emissive.copy(COVER_LIT_EMISSIVE);
        scene.detailCoverFrontMat.emissiveIntensity = 0.38;
        scene.detailCoverFrontMat.opacity = 1;
      }
      if (scene.detailCoverBackMat) {
        scene.detailCoverBackMat.emissiveIntensity = 0.48;
        scene.detailCoverBackMat.opacity = dissolveShadow;
      }
      if (scene.detailCoverShadowMat) {
        scene.detailCoverShadowMat.opacity = 0.84 * dissolveShadow;
      }
    }
  }

  // 横屏详情由右侧平行暖棉纸面板直接承载，隐藏旧卡匣上的 3D「查看详情 →」贴片。
  if (scene.detailToggleGroup) {
    scene.detailToggleGroup.visible = false;
    scene.detailToggleMode = 'hidden';
    scene.detailToggleVisibility = 0;
    scene.detailToggleSwitchActive = false;
    if (scene.detailToggleInMesh) scene.detailToggleInMesh.visible = false;
    if (scene.detailToggleOutMesh) scene.detailToggleOutMesh.visible = false;
  }
}
