import * as THREE from 'three';
import {
  COVER_LOCAL_X,
  COVER_LOCAL_Y,
  STICKER_LOCAL_X,
  STICKER_LOCAL_Y,
  STICKER_TILT_Z,
  TOGGLE_LOCAL_X,
  TOGGLE_LOCAL_Y,
} from '../detail-card-surface';
import {
  MIST_RETURN_DURATION_MS,
  clamp01,
  easeMistReveal,
  easeOutCubic,
  easeOutQuad,
} from '../mist-etch-dissolve';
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
import { snapSpring, type MistDissolveShaderUniforms } from '../scene-fields';
import type { ArchiveSceneRuntime } from './runtime-types';

/** 档案墙模式下同步主选中卡匣的贴纸、封面卡与详情切换按钮。 */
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
      if (scene.detailStickerDirty) scene.redrawDetailSticker();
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
      if (scene.detailStickerFrontMat) {
        scene.detailStickerFrontMat.color.copy(HOVER_STICKER_LIT_COLOR);
        scene.detailStickerFrontMat.emissive.copy(HOVER_STICKER_LIT_EMISSIVE);
        scene.detailStickerFrontMat.emissiveIntensity = 0.46;
        scene.detailStickerFrontMat.opacity = 1;
      }
      if (scene.detailStickerBackMat) {
        scene.detailStickerBackMat.emissiveIntensity = 0.48;
        scene.detailStickerBackMat.opacity = 1;
      }
      if (scene.detailStickerShadowMat) {
        scene.detailStickerShadowMat.opacity = 0.82;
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
      if (scene.detailCoverFrontMat) {
        // 墙面正视时主光与封面自发光叠加，给高亮区域留出余量。
        scene.detailCoverFrontMat.color.copy(COVER_LIT_COLOR).multiplyScalar(0.82);
        scene.detailCoverFrontMat.emissive.copy(COVER_LIT_EMISSIVE);
        scene.detailCoverFrontMat.emissiveIntensity = 0.38;
        scene.detailCoverFrontMat.opacity = 1;
      }
      if (scene.detailCoverBackMat) {
        scene.detailCoverBackMat.emissiveIntensity = 0.48;
        scene.detailCoverBackMat.opacity = 1;
      }
      if (scene.detailCoverShadowMat) {
        scene.detailCoverShadowMat.opacity = 0.84;
      }
    }
  }

  if (
    scene.detailToggleGroup &&
    scene.detailToggleInMesh &&
    scene.detailToggleOutMesh &&
    scene.detailToggleInUniforms &&
    scene.detailToggleOutUniforms
  ) {
    if (scene.loaded && scene.targetDetail > 0 && detail >= 0.45) {
      if (scene.detailToggleMode === 'hidden' || scene.detailToggleMode === 'hide') {
        scene.detailToggleLabelOpen = scene.detailDrawerOpen;
        scene.detailToggleSwitchActive = false;
        scene.detailToggleOutMesh.visible = false;
        scene.redrawDetailToggleCanvas(
          scene.detailToggleInCanvas,
          scene.detailToggleInTexture,
          scene.detailToggleLabelOpen,
          scene.detailHoveredHotspot === 'toggle-detail',
        );
        if (!scene.motion.surfaceTransitions) {
          scene.detailToggleMode = 'visible';
          scene.detailToggleVisibility = 1;
        } else {
          scene.detailToggleMode = 'reveal';
          scene.detailToggleDuration = MIST_RETURN_DURATION_MS / 1000;
          scene.detailToggleElapsed = scene.detailToggleVisibility * scene.detailToggleDuration;
        }
      }
    }
    if (scene.detailToggleMode === 'reveal') {
      scene.detailToggleElapsed += dt;
      const raw = clamp01(scene.detailToggleElapsed / scene.detailToggleDuration);
      scene.detailToggleVisibility = easeMistReveal(raw);
      if (raw >= 1) {
        scene.detailToggleMode = 'visible';
        scene.detailToggleVisibility = 1;
      }
    } else if (scene.detailToggleMode === 'hide') {
      scene.detailToggleElapsed += dt;
      const raw = clamp01(scene.detailToggleElapsed / scene.detailToggleDuration);
      scene.detailToggleVisibility = 1 - easeOutQuad(raw);
      if (raw >= 1) {
        scene.detailToggleMode = 'hidden';
        scene.detailToggleVisibility = 0;
      }
    }
    const showToggle = selVisible && scene.detailToggleMode !== 'hidden';
    if (!showToggle) {
      scene.detailToggleGroup.visible = false;
      scene.detailToggleInMesh.visible = false;
      scene.detailToggleOutMesh.visible = false;
    } else {
      scene.detailToggleGroup.visible = true;
      scene.detailToggleGroup.position
        .set(TOGGLE_LOCAL_X, TOGGLE_LOCAL_Y, scene.glassFrontZ + 0.0025)
        .applyMatrix4(scene.model.matrixWorld);
      scene.detailToggleGroup.quaternion.copy(scene.model.quaternion);
      const worldPerBadgePx = 3.426 / 1485;
      const applyMotion = (
        mesh: THREE.Mesh,
        uniforms: MistDissolveShaderUniforms,
        localT: number,
        hiding: boolean,
      ) => {
        const motionT = hiding ? easeOutQuad(localT) : easeOutCubic(localT);
        const dyPx = hiding ? -motionT * 11 : (1 - motionT) * 12;
        const scale = hiding ? 1 - 0.045 * motionT : 0.955 + 0.045 * motionT;
        mesh.visible = true;
        mesh.position.set(0, -dyPx * worldPerBadgePx, 0);
        mesh.scale.set(scale, scale, 1);
        uniforms.uActive.value = 1;
        uniforms.uHiding.value = hiding ? 1 : 0;
        uniforms.uModeSwitch.value = 0;
        uniforms.uProgress.value = localT;
      };
      scene.detailToggleOutMesh.visible = false;
      scene.detailToggleOutUniforms.uActive.value = 0;
      if (scene.detailToggleMode === 'visible') {
        scene.detailToggleInMesh.visible = true;
        scene.detailToggleInMesh.position.set(0, 0, 0);
        scene.detailToggleInMesh.scale.set(1, 1, 1);
        scene.detailToggleInUniforms.uActive.value = 0;
        scene.detailToggleInUniforms.uProgress.value = 1;
      } else if (scene.detailToggleMode === 'reveal') {
        const raw = clamp01(scene.detailToggleElapsed / scene.detailToggleDuration);
        applyMotion(
          scene.detailToggleInMesh,
          scene.detailToggleInUniforms,
          easeMistReveal(raw),
          false,
        );
      } else if (scene.detailToggleMode === 'hide') {
        const raw = clamp01(scene.detailToggleElapsed / scene.detailToggleDuration);
        applyMotion(scene.detailToggleInMesh, scene.detailToggleInUniforms, easeOutQuad(raw), true);
      }
    }
  }
}
