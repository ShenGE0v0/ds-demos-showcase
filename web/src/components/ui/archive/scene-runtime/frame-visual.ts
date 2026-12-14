import * as THREE from 'three';
import {
  COVER_LOCAL_X,
  COVER_LOCAL_Y,
  STICKER_LOCAL_X,
  STICKER_LOCAL_Y,
  STICKER_TILT_Z,
} from '../detail-card-surface';
import { COLUMN_SPACING, ROW_SPACING } from '../archive-loop';
import { damp } from '../motion';
import {
  DETAIL_CAMERA_AIM_OPEN_RATE,
  DETAIL_CAMERA_CLOSE_RATE,
  DETAIL_CAMERA_LEAD_END,
  DETAIL_CAMERA_LEAD_START,
  DETAIL_CAMERA_ORBIT_OPEN_RATE,
  LIGHT_OVERVIEW_FILL_COLOR,
  LIGHT_OVERVIEW_FILL_POSITION,
  LIGHT_OVERVIEW_HORIZONTAL_SCALE,
  LIGHT_OVERVIEW_KEY_COLOR,
  LIGHT_OVERVIEW_KEY_POSITION,
  LIGHT_OVERVIEW_KEY_TARGET,
  LIGHT_OVERVIEW_ROLL,
  LIGHT_OVERVIEW_VERTICAL_SCALE,
  OVERVIEW_LIFT,
  OVERVIEW_MIST,
  OVERVIEW_RECT_LIGHT_HEIGHT,
  OVERVIEW_RECT_LIGHT_INTENSITY,
  OVERVIEW_RECT_LIGHT_WIDTH,
  OVERVIEW_RECT_LIGHT_Y,
  OVERVIEW_RECT_LIGHT_Z_OFFSET,
  ease,
  snapSpring,
  type FixedDetailCameraBasis,
} from '../scene-fields';
import {
  COVER_LIT_COLOR,
  COVER_LIT_EMISSIVE,
  HOVER_STICKER_LIT_COLOR,
  HOVER_STICKER_LIT_EMISSIVE,
  HOVER_STICKER_SHADED_COLOR,
  HOVER_STICKER_SHADED_EMISSIVE,
  STICKER_PLATE_LIFT,
} from '../scene-detail-meshes';
import { contentDissolveShadowScale } from '../selected-content-dissolve';
import type { ArchiveSceneRuntime } from './runtime-types';
import type {
  ArchiveFrameField,
  ArchiveDetailFrame,
  ArchiveRigFrame,
  ArchiveSceneHoverLift,
} from './frame-types';

export const frameVisualSceneMethods = {
  updateVisualRig(
    this: ArchiveSceneRuntime,
    dt: number,
    trackX: number,
    hoverLift: ArchiveSceneHoverLift,
    frame: ArchiveFrameField,
    detailFrame: ArchiveDetailFrame,
  ): ArchiveRigFrame {
    const { selectedRow, selectedLane, field } = frame;
    const { detail, selectedDirectLight, selectedVisualLift, entryZ } = detailFrame;
    // Extraction only changes elevation. Reframing belongs to the camera.
    this.model.rotation.set(
      (field(selectedRow + 0.5, selectedLane) - field(selectedRow - 0.5, selectedLane)) *
        0.024 *
        (1 - ease(this.lift.value / OVERVIEW_LIFT)),
      this.rotation,
      0,
    );
    this.updateCoverDissolve(dt, !this.motion.surfaceTransitions || document.hidden);
    const dissolveShadow = contentDissolveShadowScale(this.selectedContentDissolveProgress.value);
    if (this.detailStickerGroup) {
      const showSticker =
        this.loaded && this.reveal > 0.5 && (this.targetDetail > 0 || this.lift.value > 0.12);
      if (!showSticker) {
        this.detailStickerGroup.visible = false;
      } else {
        if (this.detailStickerDirty && !this.isContentDissolveHoldingOld()) {
          this.redrawDetailSticker();
        }
        this.model.updateMatrixWorld();
        this.detailStickerGroup.visible = true;
        this.detailStickerGroup.position
          .set(STICKER_LOCAL_X, STICKER_LOCAL_Y, this.glassFrontZ + STICKER_PLATE_LIFT)
          .applyMatrix4(this.model.matrixWorld);
        this.detailStickerGroup.quaternion.copy(this.model.quaternion);
        this.detailStickerGroup.rotateZ(STICKER_TILT_Z);
        this.applyStickerPeel(this.detailStickerPeelScratch);
        this.detailStickerShadowPeel.value.set(
          this.detailStickerPeelScratch[0],
          this.detailStickerPeelScratch[1],
          this.detailStickerPeelScratch[2],
          this.detailStickerPeelScratch[3],
        );
        const slotLight = THREE.MathUtils.clamp(
          selectedDirectLight * this.overviewSlotLightGain.value,
          0,
          1,
        );
        const stickerLight = THREE.MathUtils.clamp(Math.max(detail, slotLight), 0, 1);
        const liftAlpha =
          this.targetDetail > 0 || detail > 0.05
            ? 1
            : THREE.MathUtils.smoothstep(this.lift.value, 0.12, OVERVIEW_LIFT * 0.72);
        if (this.detailStickerFrontMat) {
          this.detailStickerFrontMat.color
            .copy(HOVER_STICKER_SHADED_COLOR)
            .lerp(HOVER_STICKER_LIT_COLOR, stickerLight);
          this.detailStickerFrontMat.emissive
            .copy(HOVER_STICKER_SHADED_EMISSIVE)
            .lerp(HOVER_STICKER_LIT_EMISSIVE, stickerLight);
          this.detailStickerFrontMat.emissiveIntensity = THREE.MathUtils.lerp(
            0.1,
            0.46,
            stickerLight,
          );
          this.detailStickerFrontMat.opacity = liftAlpha;
        }
        if (this.detailStickerBackMat) {
          this.detailStickerBackMat.emissiveIntensity = THREE.MathUtils.lerp(
            0.1,
            0.48,
            stickerLight,
          );
          this.detailStickerBackMat.opacity = liftAlpha * dissolveShadow;
        }
        if (this.detailStickerShadowMat) {
          let peelMax = 0;
          for (let corner = 0; corner < this.detailStickerPeelScratch.length; corner++) {
            peelMax = Math.max(peelMax, this.detailStickerPeelScratch[corner]);
          }
          const shadowOpacity = THREE.MathUtils.lerp(
            0.82,
            1.0,
            THREE.MathUtils.clamp((peelMax - 0.1) / 0.68, 0, 1),
          );
          this.detailStickerShadowMat.opacity =
            shadowOpacity *
            liftAlpha *
            dissolveShadow *
            THREE.MathUtils.lerp(0.55, 1, stickerLight);
        }
      }
    }
    if (this.detailCoverGroup) {
      const coverMatchesSlot =
        this.rearrange && !this.rearrange.swapped
          ? !this.rearrange.badgeCleared && this.detailCoverBoundIndex >= 0
          : this.detailCoverBoundIndex === this.selectedIndex;
      const showCover =
        this.loaded &&
        this.reveal > 0.5 &&
        (this.targetDetail > 0 || this.lift.value > 0.12) &&
        coverMatchesSlot;
      if (!showCover) {
        this.detailCoverGroup.visible = false;
      } else {
        this.model.updateMatrixWorld();
        this.detailCoverGroup.visible = true;
        this.detailCoverGroup.position
          .set(COVER_LOCAL_X, COVER_LOCAL_Y, this.glassFrontZ + STICKER_PLATE_LIFT)
          .applyMatrix4(this.model.matrixWorld);
        this.detailCoverGroup.quaternion.copy(this.model.quaternion);
        if (
          this.targetDetail > 0 &&
          !this.usePortraitDetailSheet() &&
          (this.detailDrawerOpen || this.detailCoverDissolveMode !== 'visible') &&
          !this.detailPulloutLayout
        ) {
          this.redrawDetailUnderlayCard();
        }
        const slotLight = THREE.MathUtils.clamp(
          selectedDirectLight * this.overviewSlotLightGain.value,
          0,
          1,
        );
        const coverLight = THREE.MathUtils.clamp(Math.max(detail, slotLight), 0, 1);
        const liftAlpha =
          this.targetDetail > 0 || detail > 0.05
            ? 1
            : THREE.MathUtils.smoothstep(this.lift.value, 0.12, OVERVIEW_LIFT * 0.72);
        if (this.detailCoverFrontMat) {
          this.detailCoverFrontMat.color
            .copy(HOVER_STICKER_SHADED_COLOR)
            .lerp(COVER_LIT_COLOR, coverLight);
          this.detailCoverFrontMat.emissive
            .copy(HOVER_STICKER_SHADED_EMISSIVE)
            .lerp(COVER_LIT_EMISSIVE, coverLight);
          this.detailCoverFrontMat.emissiveIntensity = THREE.MathUtils.lerp(0.1, 0.48, coverLight);
          this.detailCoverFrontMat.opacity = liftAlpha;
        }
        if (this.detailCoverBackMat) {
          this.detailCoverBackMat.emissiveIntensity = THREE.MathUtils.lerp(0.1, 0.48, coverLight);
          this.detailCoverBackMat.opacity = liftAlpha * dissolveShadow;
        }
        if (this.detailCoverShadowMat) {
          this.detailCoverShadowMat.opacity =
            0.84 * liftAlpha * dissolveShadow * THREE.MathUtils.lerp(0.55, 1, coverLight);
        }
      }
    }
    // 横屏详情由右侧平行暖棉纸面板直接承载，隐藏旧卡匣上的 3D「查看详情 →」贴片。
    if (this.detailToggleGroup) {
      this.detailToggleGroup.visible = false;
      this.detailToggleMode = 'hidden';
      this.detailToggleVisibility = 0;
      this.detailToggleSwitchActive = false;
      if (this.detailToggleInMesh) this.detailToggleInMesh.visible = false;
      if (this.detailToggleOutMesh) this.detailToggleOutMesh.visible = false;
    }
    const fixedDetailBasis: FixedDetailCameraBasis | undefined = this.fixedDetailCameraHeld
      ? {
          index: this.selectedIndex,
          x: this.model.position.x,
          // Measure from the rendered pose with only this frame's extraction
          // and transient lifts removed. The slot field, shoulder wave, rail
          // and reveal offset are already represented in this baseline.
          y:
            this.model.position.y -
            this.lift.value -
            selectedVisualLift -
            hoverLift(this.selectedCell),
          z: this.model.position.z,
          aspect: this.container.clientWidth / this.container.clientHeight,
          height: this.container.clientHeight,
          drawer: this.usePortraitDetailSheet()
            ? Math.round(this.detailDrawer.value * 1000) / 1000
            : 0,
          portraitSheet: this.usePortraitDetailSheet(),
        }
      : undefined;
    if (
      this.fixedDetailCameraHeld &&
      this.fixedDetailCameraPose &&
      fixedDetailBasis &&
      (this.fixedDetailTargetPose === undefined ||
        this.fixedDetailCameraBasisChanged(fixedDetailBasis))
    ) {
      const nextTarget = this.solveFixedDetailCameraPose(fixedDetailBasis);
      if (nextTarget) {
        this.fixedDetailTargetPose = nextTarget;
        this.fixedDetailCameraBasis = { ...fixedDetailBasis };
      }
    }
    // The long lens keeps the case edges parallel as the selected file rises.
    const fixedPose = this.fixedDetailCameraHeld ? this.fixedDetailCameraPose : undefined;
    if (fixedPose) {
      if (!this.motion.detailTransition) {
        this.detailCameraMove.value = this.targetDetail;
        this.detailCameraMove.velocity = 0;
        this.detailCameraAimMove.value = this.targetDetail;
        this.detailCameraAimMove.velocity = 0;
      } else if (this.targetDetail) {
        const lead = THREE.MathUtils.smoothstep(
          this.lift.value,
          DETAIL_CAMERA_LEAD_START,
          DETAIL_CAMERA_LEAD_END,
        );
        damp(this.detailCameraAimMove, 1, DETAIL_CAMERA_AIM_OPEN_RATE, dt);
        snapSpring(this.detailCameraAimMove, 1);
        damp(this.detailCameraMove, lead, DETAIL_CAMERA_ORBIT_OPEN_RATE, dt);
        snapSpring(this.detailCameraMove, lead);
      } else if (this.returnY === null) {
        damp(this.detailCameraAimMove, 0, DETAIL_CAMERA_CLOSE_RATE, dt);
        snapSpring(this.detailCameraAimMove, 0);
        damp(this.detailCameraMove, 0, DETAIL_CAMERA_CLOSE_RATE, dt);
        snapSpring(this.detailCameraMove, 0);
      }
    }
    const cameraMove = fixedPose ? THREE.MathUtils.clamp(this.detailCameraMove.value, 0, 1) : 0;
    const cameraAimMove = fixedPose
      ? THREE.MathUtils.clamp(this.detailCameraAimMove.value, 0, 1)
      : 0;
    const shotTime = this.wall.isWaveTransition ? this.wall.layoutTime : null;
    if (shotTime !== null) {
      const width = Math.max(1, this.container.clientWidth);
      const height = Math.max(1, this.container.clientHeight);
      this.wall.shot.apply(
        this.camera,
        this.cameraAim,
        this.overviewCamera,
        this.model,
        this.modelBounds,
        width,
        height,
        this.wall.syncBounds(width, height, this.data.records.length),
        shotTime,
        this.wall.retractCurve,
      );
      this.cameraInitialized = true;
      this.overviewCameraReady = true;
    } else if (fixedPose) {
      this.applyFixedDetailCameraMove(cameraMove, cameraAimMove);
      this.cameraInitialized = true;
    } else {
      // A direct detail URL has no overview frame yet. Seed and capture the
      // ordinary overview pose here rather than duplicating its construction.
      const {
        aim: cameraAim,
        cameraPosition,
        fov: targetFov,
      } = this.overviewCamera.target(this.container.clientWidth, this.container.clientHeight);
      if (this.motion.pointerParallax && !this.wall.isWaveTransition) {
        cameraPosition.x += this.pointer.x * 0.12;
        cameraPosition.y -= this.pointer.y * 0.12;
      }
      const cameraTransition =
        this.targetDetail || this.detail > 0.01
          ? this.motion.detailTransition
          : this.motion.selectionTransition;
      const cameraBlend =
        !this.cameraInitialized || this.fixedDetailCameraHeld
          ? 1
          : cameraTransition
            ? 1 - Math.exp(-dt * 5)
            : 1;
      this.camera.position.lerp(cameraPosition, cameraBlend);
      if (this.camera.position.distanceToSquared(cameraPosition) < 1e-6) {
        this.camera.position.copy(cameraPosition);
      }
      this.cameraAim.lerp(cameraAim, cameraBlend);
      if (this.cameraAim.distanceToSquared(cameraAim) < 1e-6) {
        this.cameraAim.copy(cameraAim);
      }
      this.camera.lookAt(this.cameraAim);
      this.camera.rotateZ(LIGHT_OVERVIEW_ROLL);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, cameraBlend);
      if (Math.abs(this.camera.fov - targetFov) < 1e-4) {
        this.camera.fov = targetFov;
      }
      this.cameraInitialized = true;
    }
    const fog = this.scene.fog as THREE.Fog;
    // The camera position is damped after its target distance changes. Anchor
    // fog to the rendered camera, or entry puts the array behind the far plane
    // until the camera catches up (a brief white wash that exit never showed).
    const renderedDistance = this.camera.position.distanceTo(this.cameraAim);
    const wallLight = this.wall.cameraWallBlend;
    fog.near = renderedDistance + 3 + 9 * wallLight;
    fog.far = renderedDistance + 25 + 40 * wallLight;
    fog.color.copy(OVERVIEW_MIST);
    (this.scene.background as THREE.Color).copy(OVERVIEW_MIST);
    // Unified studio rig across overview and detail: soft warm key (with real
    // soft shadows) + sky/bounce hemisphere + front-right fill + warm slot strip.
    this.scene.environmentIntensity = 0.18 + 0.04 * wallLight;
    this.studioSkyLight.intensity = 0.22 + 0.06 * wallLight;
    this.fillLight.color.copy(LIGHT_OVERVIEW_FILL_COLOR);
    this.fillLight.intensity = 0.07 + 0.07 * wallLight;
    this.fillLight.position.copy(LIGHT_OVERVIEW_FILL_POSITION);
    this.overviewTrackOffset.value.set(trackX, this.rail.value + entryZ);
    const bar = this.slotUnderlights.barPosition;
    const stripX = (bar.lane - 2) * COLUMN_SPACING - trackX;
    const stripZ =
      (bar.row - 15.5) * ROW_SPACING + entryZ + this.rail.value + OVERVIEW_RECT_LIGHT_Z_OFFSET;
    const stripGain =
      this.slotUnderlights.barIntensity *
      this.overviewSlotLightGain.value *
      this.wall.waveTerraceScale;
    this.overviewAreaLight.width = OVERVIEW_RECT_LIGHT_WIDTH;
    this.overviewAreaLight.height = OVERVIEW_RECT_LIGHT_HEIGHT;
    this.overviewAreaLight.rotation.set(Math.PI / 2, 0, 0);
    this.overviewAreaLight.position.set(stripX, OVERVIEW_RECT_LIGHT_Y, stripZ);
    this.overviewAreaLight.intensity = OVERVIEW_RECT_LIGHT_INTENSITY * stripGain * (1 - detail);
    const extractedFromSlot = THREE.MathUtils.smoothstep(
      this.lift.value,
      OVERVIEW_LIFT + 0.15,
      OVERVIEW_LIFT + 1.85,
    );
    this.overviewSelectedSlotProximity.value = 1 - Math.max(extractedFromSlot, detail);
    this.overviewLightStrip.position.set(stripX, -4.52, stripZ);
    this.overviewLightStripMaterial.opacity = Math.min(1, 0.95 * stripGain);
    this.overviewLightStrip.visible = stripGain > 0.005;
    this.light.color.copy(LIGHT_OVERVIEW_KEY_COLOR);
    this.light.castShadow = true;
    this.light.shadow.radius = 4;
    this.light.angle = 0.56;
    this.light.penumbra = 0.96;
    this.light.decay = 1.62;
    this.light.position.copy(LIGHT_OVERVIEW_KEY_POSITION);
    this.light.target.position.copy(LIGHT_OVERVIEW_KEY_TARGET);
    this.light.intensity = 205;
    this.overviewBottomLight.value = 1;
    if (shotTime === null) {
      if (this.fixedDetailCameraHeld && this.fixedDetailCameraPose) {
        this.applyFixedDetailProjection(cameraMove);
      } else {
        this.camera.updateProjectionMatrix();
        // Keep the light-overview calibration in the projection matrix so camera
        // picking, coverage and WebGL rendering share one optical transform.
        const projBlend = 1 - this.wall.cameraWallBlend;
        this.camera.projectionMatrix.elements[0] *= THREE.MathUtils.lerp(
          1,
          LIGHT_OVERVIEW_HORIZONTAL_SCALE,
          projBlend,
        );
        this.camera.projectionMatrix.elements[5] *= THREE.MathUtils.lerp(
          1,
          LIGHT_OVERVIEW_VERTICAL_SCALE,
          projBlend,
        );
        this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
        this.camera.updateMatrixWorld();
        this.overviewCameraReady = true;
        if (this.fixedDetailCameraHeld && !this.fixedDetailCameraPose) {
          this.captureFixedDetailCameraEntry();
        }
      }
    }
    return { cameraMove, fixedPose, fog, entryZ };
  },
};

export type FrameVisualSceneMethods = typeof frameVisualSceneMethods;
