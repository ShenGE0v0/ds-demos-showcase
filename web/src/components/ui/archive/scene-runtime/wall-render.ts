import * as THREE from 'three';
import {
  LAYOUT_DURATION,
  WALL_COL_SPACING,
  WALL_ROW_SPACING,
  WALL_SELECTED_LIFT_Y,
  WALL_SELECTED_PULL_Z,
  WAVE_RETRACT_DURATION,
  type WallCameraPose,
} from '../archive-wall';
import {
  WALL_LIGHT_AREA_HEIGHT,
  syncArchiveBloom,
  WALL_LIGHT_AREA_INTENSITY,
  WALL_LIGHT_AREA_WIDTH,
  WALL_LIGHT_CARD_CENTER_Y,
} from '../archive-wall-light';
import { writeWallInstances } from './wall-instances';
import { damp, INSPECTION_LIFT, returnStep } from '../motion';
import {
  DETAIL_CAMERA_AIM_OPEN_RATE,
  DETAIL_CAMERA_CLOSE_RATE,
  DETAIL_CAMERA_LEAD_END,
  DETAIL_CAMERA_LEAD_START,
  DETAIL_CAMERA_ORBIT_OPEN_RATE,
  LIGHT_OVERVIEW_FILL_COLOR,
  LIGHT_OVERVIEW_APERTURE_DELTA,
  OVERVIEW_APERTURE,
  LIGHT_OVERVIEW_FILL_POSITION,
  LIGHT_OVERVIEW_KEY_COLOR,
  LIGHT_OVERVIEW_KEY_POSITION,
  LIGHT_OVERVIEW_KEY_TARGET,
  OVERVIEW_MIST,
  OVERVIEW_VISUAL_LIFT,
  SELECTED_ROW_ANCHOR_Z,
  snapSpring,
  type FixedDetailCameraBasis,
} from '../scene-fields';
import { executeSceneRenderPass } from '../scene-render';
import type { ArchiveSceneRuntime } from './runtime-types';
import { syncWallDetailOverlays } from './wall-overlays';

/** 双击墙卡进入 3D 详情特写时向前推近的距离，脱离背景墙平面以免旋转穿模。 */
const WALL_DETAIL_PULL_Z = 1.85;

/** 档案墙单帧更新与渲染主流程。 */
export function renderWallFrame(
  scene: ArchiveSceneRuntime,
  dt: number,
  detailBlend: number,
  pose: WallCameraPose,
  wasMoving: boolean,
) {
  const w = Math.max(1, scene.container.clientWidth);
  const h = Math.max(1, scene.container.clientHeight);
  const animated = scene.motion.selectionTransition;
  // 墙面模式时隐藏底板与阵列长灯条，由十字背光与聚焦矩形光接管打光
  const floor = scene.scene.getObjectByName('archive-floor');
  if (floor) floor.visible = false;
  scene.overviewLightStrip.visible = false;
  if (scene.hoverStickerGroup) scene.hoverStickerGroup.visible = false;

  const cameraTarget = scene.targetDetail;
  scene.detail = !scene.motion.detailTransition
    ? cameraTarget
    : THREE.MathUtils.lerp(scene.detail, cameraTarget, detailBlend);
  if (Math.abs(scene.detail - cameraTarget) < 0.001) {
    scene.detail = cameraTarget;
  }
  const drawerTarget = scene.targetDetail && scene.detailDrawerOpen ? 1 : 0;
  if (!scene.motion.detailTransition) {
    scene.detailDrawer = { value: drawerTarget, velocity: 0 };
  } else {
    damp(scene.detailDrawer, drawerTarget, 6.5, dt);
    snapSpring(scene.detailDrawer, drawerTarget);
  }

  // 详情模式下支持鼠标/触摸拖拽旋转主卡匣，退出时平滑回正
  if (scene.targetDetail > 0) {
    const rotBlend = 1 - Math.exp(-dt * (scene.motion.detailTransition ? 11 : 35));
    scene.rotation = THREE.MathUtils.lerp(scene.rotation, scene.targetRotation, rotBlend);
    if (Math.abs(scene.rotation - scene.targetRotation) < 0.0005) {
      scene.rotation = scene.targetRotation;
    }
  } else {
    scene.rotation = returnStep(scene.rotation, dt, !scene.motion.detailTransition);
    if (scene.rotation === 0) scene.returnY = null;
  }

  const detail = scene.detail;
  const detailLiftTarget = scene.targetDetail
    ? (scene.fixedDetailLiftTarget ?? INSPECTION_LIFT)
    : 0;
  if (!scene.motion.detailTransition) {
    scene.lift = { value: detailLiftTarget, velocity: 0 };
  } else {
    damp(scene.lift, detailLiftTarget, scene.targetDetail ? 4.2 : 6.0, dt);
    snapSpring(scene.lift, detailLiftTarget);
  }

  // 计算当前视口及缓冲行内全部砖格的 3D 位姿
  for (const inst of scene.instances) inst.count = 0;

  scene.drawnCells.length = 0;

  scene.hoverBadgeInstance.value = -1;
  scene.shadowCoverage?.begin();

  const placements = scene.wall.computePlacements(scene.data.records.length, scene.selectedIndex);
  const selectedPlacement = placements.find((p) => p.index === scene.selectedIndex);

  // 放置主选中卡匣（单击高亮前凸，双击向前推近进入 3D 详情特写）
  const cols = Math.max(1, scene.wall.cols);
  const selRow = Math.floor(scene.selectedIndex / cols);
  const selCol = scene.selectedIndex % cols;
  const selBaseX = (selCol - (cols - 1) / 2) * WALL_COL_SPACING;
  const selBaseY =
    -selRow * WALL_ROW_SPACING +
    scene.wall.scrollY +
    WALL_SELECTED_LIFT_Y * scene.wall.selectedPull;
  const selAnchorX = selectedPlacement ? selectedPlacement.x : selBaseX;
  const selAnchorY = selectedPlacement ? selectedPlacement.y : selBaseY;
  const selAnchorZ = selectedPlacement
    ? selectedPlacement.z
    : WALL_SELECTED_PULL_Z * scene.wall.selectedPull;
  const retractHandoff = scene.wall.retractCurve
    ? scene.wall.shot.activeRetractDetailHandoff
    : null;
  const selX = retractHandoff ? retractHandoff.cardPosition.x : selAnchorX;
  const selY = retractHandoff ? retractHandoff.cardPosition.y : selAnchorY;
  const selZ = retractHandoff
    ? retractHandoff.cardPosition.z
    : selAnchorZ + detail * WALL_DETAIL_PULL_Z;
  const selVisible = selectedPlacement
    ? selectedPlacement.visible
    : scene.targetDetail > 0 || retractHandoff !== null;

  // 墙面落位时点亮十字背光，进入详情或开始回收时柔顺淡出。
  const wallPresence =
    scene.wall.layoutTime !== null
      ? THREE.MathUtils.smoothstep(
          scene.wall.layoutTime,
          WAVE_RETRACT_DURATION + 0.08,
          LAYOUT_DURATION - 0.06,
        )
      : scene.wall.selectedPull;
  const detailFade = 1 - THREE.MathUtils.smoothstep(detail, 0, 0.35);
  const wallLightTargetGain = wallPresence * detailFade * scene.overviewSlotLightGain.value;
  const wallLightMoving = scene.wallLight.update(
    selAnchorX,
    selAnchorY,
    selAnchorZ,
    scene.wall.scrollY,
    wallLightTargetGain,
    dt,
    !animated || document.hidden,
    cols,
    scene.data.records.length,
  );
  const wallLightGain = scene.wallLight.currentGain;
  scene.overviewAreaLight.width = WALL_LIGHT_AREA_WIDTH;
  scene.overviewAreaLight.height = WALL_LIGHT_AREA_HEIGHT;
  scene.overviewAreaLight.rotation.set(0, Math.PI, 0);
  scene.overviewAreaLight.position.set(
    scene.wallLight.worldX,
    scene.wallLight.worldY + WALL_LIGHT_CARD_CENTER_Y,
    -0.06,
  );
  scene.overviewAreaLight.intensity = WALL_LIGHT_AREA_INTENSITY * wallLightGain;

  // 交接镜头、内容微溶解和可旋转详情才需要独立变换。墙内单击保持原来的模型、贴图和材质。
  const separateSelected =
    scene.wall.isWaveTransition ||
    scene.targetDetail > 0 ||
    detail > 0 ||
    scene.rotation !== 0 ||
    scene.wall.layoutTime !== null ||
    scene.contentDissolve !== null;
  writeWallInstances(scene, pose.aim.y, placements, separateSelected);

  const selectedFocus = scene.wallLight.focusFor(selAnchorX, selAnchorY);
  const selectedGlow = THREE.MathUtils.clamp(selectedFocus * Math.min(1, wallLightGain), 0, 1);
  scene.model.visible = selVisible && separateSelected;
  scene.model.position.set(selX, selY, selZ);
  scene.model.rotation.set(0, scene.rotation, 0);
  scene.appearance.apply(scene.model, 1);
  scene.appearance.setClarity(scene.model, 0);
  // 与波浪阵列选中卡保持同一通道口径：direct 恒为 1 以保住 activeCardProtection（避免详情/切档发褐），
  // topRail/reflection/lateral 恒为 0（避免触发邻卡橙褐玻璃溢光），槽光强度仅由 overviewSelectedSlotProximity 控制。
  scene.setGroupSlotLight(scene.model, 1, 0, 0, 0);
  scene.model.updateMatrixWorld();

  syncWallDetailOverlays(scene, dt, detail, scene.model.visible);
  const matricesChanged = scene.shadowCoverage?.commit() ?? false;

  // 相机控制：详情特写用固定终态坐标反推 basis，保证居中且动画期不反复重算
  const fixedDetailBasis: FixedDetailCameraBasis | undefined = scene.fixedDetailCameraHeld
    ? {
        index: scene.selectedIndex,
        x: selAnchorX,
        y: selAnchorY - INSPECTION_LIFT - OVERVIEW_VISUAL_LIFT,
        z: selAnchorZ + WALL_DETAIL_PULL_Z,
        aspect: w / h,
        height: h,
        drawer: scene.usePortraitDetailSheet()
          ? Math.round(scene.detailDrawer.value * 1000) / 1000
          : 0,
        portraitSheet: scene.usePortraitDetailSheet(),
      }
    : undefined;

  if (
    scene.fixedDetailCameraHeld &&
    scene.fixedDetailCameraPose &&
    fixedDetailBasis &&
    (scene.fixedDetailTargetPose === undefined ||
      scene.fixedDetailCameraBasisChanged(fixedDetailBasis))
  ) {
    const nextTarget = scene.solveFixedDetailCameraPose(fixedDetailBasis);
    if (nextTarget) {
      scene.fixedDetailTargetPose = nextTarget;
      scene.fixedDetailCameraBasis = { ...fixedDetailBasis };
    }
  }

  const fixedPose = scene.fixedDetailCameraHeld ? scene.fixedDetailCameraPose : undefined;
  if (fixedPose) {
    if (!scene.motion.detailTransition) {
      scene.detailCameraMove = { value: scene.targetDetail, velocity: 0 };
      scene.detailCameraAimMove = { value: scene.targetDetail, velocity: 0 };
    } else if (scene.targetDetail) {
      const lead = THREE.MathUtils.smoothstep(
        scene.lift.value,
        DETAIL_CAMERA_LEAD_START,
        DETAIL_CAMERA_LEAD_END,
      );
      damp(scene.detailCameraAimMove, 1, DETAIL_CAMERA_AIM_OPEN_RATE, dt);
      snapSpring(scene.detailCameraAimMove, 1);
      damp(scene.detailCameraMove, Math.max(lead, detail), DETAIL_CAMERA_ORBIT_OPEN_RATE, dt);
      snapSpring(scene.detailCameraMove, Math.max(lead, detail));
    } else if (scene.returnY === null) {
      damp(scene.detailCameraAimMove, 0, DETAIL_CAMERA_CLOSE_RATE, dt);
      snapSpring(scene.detailCameraAimMove, 0);
      damp(scene.detailCameraMove, 0, DETAIL_CAMERA_CLOSE_RATE, dt);
      snapSpring(scene.detailCameraMove, 0);
    }
  }

  const cameraMove = fixedPose ? THREE.MathUtils.clamp(scene.detailCameraMove.value, 0, 1) : 0;
  const cameraAimMove = fixedPose
    ? THREE.MathUtils.clamp(scene.detailCameraAimMove.value, 0, 1)
    : 0;
  if (fixedPose) {
    scene.applyFixedDetailCameraMove(cameraMove, cameraAimMove);
    scene.applyFixedDetailProjection(cameraMove);
  } else if (retractHandoff) {
    // 从档案墙 3D 详情直接回切波浪阵列时，背景砖块先顺重力落屏，相机保持当前特写机位，
    // 绝不先猛退回整墙全景再重新推近，待进入 rising-wave 后由 WallCameraShot 零像素误差接力。
    scene.camera.position.copy(retractHandoff.position);
    scene.cameraAim.copy(retractHandoff.aim);
    scene.camera.fov = retractHandoff.fov;
    scene.camera.aspect = w / h;
    scene.camera.lookAt(scene.cameraAim);
    scene.camera.updateProjectionMatrix();
    scene.camera.projectionMatrixInverse.copy(scene.camera.projectionMatrix).invert();
    scene.camera.updateMatrixWorld();
    scene.overviewCameraReady = true;
  } else {
    const camBlend = animated ? 1 - Math.exp(-dt * (scene.wall.layoutTime !== null ? 18 : 8)) : 1;
    const targetPos = pose.position.clone();
    if (scene.motion.pointerParallax && !scene.wall.dragging && scene.wall.layoutTime === null) {
      targetPos.x += scene.pointer.x * 0.22;
      targetPos.y -= scene.pointer.y * 0.16;
    }
    scene.camera.position.lerp(targetPos, camBlend);
    if (scene.camera.position.distanceToSquared(targetPos) < 1e-5) {
      scene.camera.position.copy(targetPos);
    }
    scene.cameraAim.lerp(pose.aim, camBlend);
    if (scene.cameraAim.distanceToSquared(pose.aim) < 1e-5) {
      scene.cameraAim.copy(pose.aim);
    }
    scene.camera.fov = THREE.MathUtils.lerp(scene.camera.fov, pose.fov, camBlend);
    if (Math.abs(scene.camera.fov - pose.fov) < 1e-3) {
      scene.camera.fov = pose.fov;
    }
    scene.camera.aspect = w / h;
    scene.camera.lookAt(scene.cameraAim);
    scene.camera.updateProjectionMatrix();
    scene.camera.projectionMatrixInverse.copy(scene.camera.projectionMatrix).invert();
    scene.camera.updateMatrixWorld();
    scene.overviewCameraReady = true;
    if (scene.fixedDetailCameraHeld && !scene.fixedDetailCameraPose) {
      scene.captureFixedDetailCameraEntry();
    }
  }

  scene.clearance = scene.targetDetail > 0 ? 1.5 : 0;
  const detailSettled = Boolean(scene.targetDetail) && detail > 0.85;
  const wasInspectable = scene.canInspect;
  scene.canInspect = detailSettled;
  const detailParked =
    detailSettled &&
    detail >= 0.93 &&
    (!scene.motion.detailTransition || (cameraMove >= 0.97 && cameraAimMove >= 0.97));
  const nextDetailSettled = detailParked ? 'true' : 'false';
  if (scene.container.dataset.detailSettled !== nextDetailSettled) {
    scene.container.dataset.detailSettled = nextDetailSettled;
  }
  if (scene.canInspect && !wasInspectable && scene.targetDetail > 0) {
    scene.detailHoverRefreshPending = true;
  }
  if (
    scene.detailHoverRefreshPending &&
    scene.canInspect &&
    !scene.dragging &&
    Math.abs(scene.rotation - scene.targetRotation) <= 0.004
  ) {
    scene.detailHoverRefreshPending = false;
    scene.refreshDetailHover();
  }
  if (
    scene.fixedDetailCameraHeld &&
    !scene.targetDetail &&
    detail < 0.01 &&
    scene.detailCameraMove.value < 0.001 &&
    Math.abs(scene.detailCameraMove.velocity) < 0.002 &&
    scene.detailCameraAimMove.value < 0.001 &&
    Math.abs(scene.detailCameraAimMove.velocity) < 0.002
  ) {
    scene.fixedDetailCameraHeld = false;
    scene.fixedDetailCameraPose = undefined;
    scene.fixedDetailTargetPose = undefined;
    scene.fixedDetailLiftTarget = undefined;
    scene.fixedDetailCameraBasis = undefined;
    scene.detailCameraMove = { value: 0, velocity: 0 };
    scene.detailCameraAimMove = { value: 0, velocity: 0 };
  }

  // 灯光与雾效（墙面正视拉宽雾距，保证整墙通透清晰）
  const fog = scene.scene.fog as THREE.Fog;
  const renderedDistance = scene.camera.position.distanceTo(scene.cameraAim);
  fog.near = renderedDistance + 12;
  fog.far = renderedDistance + 65;
  fog.color.copy(OVERVIEW_MIST);
  (scene.scene.background as THREE.Color).copy(OVERVIEW_MIST);
  scene.scene.environmentIntensity = 0.22;
  scene.studioSkyLight.intensity = 0.28;
  scene.fillLight.color.copy(LIGHT_OVERVIEW_FILL_COLOR);
  scene.fillLight.intensity = 0.14;
  scene.fillLight.position.copy(LIGHT_OVERVIEW_FILL_POSITION);
  scene.light.color.copy(LIGHT_OVERVIEW_KEY_COLOR);
  scene.light.castShadow = true;
  // 墙面卡匣位于 z≈0、详情特写推前至 z≈2.47（比波浪选中槽 z=-2.17 靠前），
  // 按相对位移同步偏移主聚光灯与目标点，保证墙面与任意位置卡片进入详情时都保持与阵列一致的暖象牙主光入射角。
  const keyDetailWeight = retractHandoff ? 1 : detail;
  const keyShiftX = selX * keyDetailWeight;
  const keyShiftY = selY * keyDetailWeight;
  const keyShiftZ = -SELECTED_ROW_ANCHOR_Z + selZ * keyDetailWeight;
  scene.light.position.set(
    LIGHT_OVERVIEW_KEY_POSITION.x + keyShiftX,
    LIGHT_OVERVIEW_KEY_POSITION.y + keyShiftY,
    LIGHT_OVERVIEW_KEY_POSITION.z + keyShiftZ,
  );
  scene.light.target.position.set(
    LIGHT_OVERVIEW_KEY_TARGET.x + keyShiftX,
    LIGHT_OVERVIEW_KEY_TARGET.y + keyShiftY,
    LIGHT_OVERVIEW_KEY_TARGET.z + keyShiftZ,
  );
  scene.light.intensity = 205;
  scene.overviewBottomLight.value = 1;
  scene.overviewSelectedSlotProximity.value = selectedGlow;

  if (
    scene.slide.update(
      null,
      scene.model,
      0,
      1,
      0,
      scene.clock * 1000,
      scene.selectedIndex,
      !scene.motion.surfaceTransitions || document.hidden,
    )
  ) {
    scene.renderState.invalidate();
  }

  const bokehUniforms = scene.bokeh.uniforms as Record<string, { value: number }>;
  // 直接打开档案墙时没有经过阵列帧，不能沿用景深通道的初始大光圈。
  bokehUniforms.aperture.value =
    ((OVERVIEW_APERTURE - LIGHT_OVERVIEW_APERTURE_DELTA) * scene.quality.depthOfField) / 100;
  bokehUniforms.focus.value = fixedPose
    ? THREE.MathUtils.lerp(
        fixedPose.focusDepth,
        scene.fixedDetailTargetPose?.focusDepth ?? fixedPose.focusDepth,
        cameraMove,
      )
    : renderedDistance;
  scene.lastRenderedFocusDepth = bokehUniforms.focus.value;
  syncArchiveBloom(scene);
  const nextBokehEnabled = scene.shouldEnableBokeh();
  if (scene.bokeh.enabled !== nextBokehEnabled) {
    scene.bokeh.enabled = nextBokehEnabled;
    scene.renderState.invalidate();
  }

  if (wasMoving || wallLightMoving) scene.renderState.invalidate();

  const renderResult = executeSceneRenderPass({
    scene: scene.scene,
    camera: scene.camera,
    renderer: scene.renderer,
    composer: scene.composer,
    superPerformance: scene.superPerformance,
    fog,
    studioSkyLight: scene.studioSkyLight,
    overviewTrackOffset: scene.overviewTrackOffset,
    overviewSlotLightGain: scene.overviewSlotLightGain,
    overviewSelectedSlotProximity: scene.overviewSelectedSlotProximity,
    overviewAreaLight: scene.overviewAreaLight,
    overviewSlotLightsUniform: scene.overviewSlotLightsUniform,
    overviewBadgeUniform: scene.overviewBadgeUniform,
    overviewBadgeHeightFraction: scene.overviewBadgeHeightFraction,
    overviewBadgeHeadingEdge: scene.overviewBadgeHeadingEdge,
    hoverBadgeInstance: scene.hoverBadgeInstance,
    hoverBadgeUniform: scene.hoverBadgeUniform,
    light: scene.light,
    fillLight: scene.fillLight,
    bokehEnabled: scene.bokeh.enabled,
    bokehFocus: bokehUniforms.focus.value,
    bokehAperture: bokehUniforms.aperture.value,
    introElapsed: -1,
    rearrangeElapsed: -1,
    rearrangeReleaseAge: -1,
    slotLightAttribute: scene.slotLightAttribute,
    neighborLightAttribute: scene.neighborLightAttribute,
    lateralLightAttribute: scene.lateralLightAttribute,
    topRailLightAttribute: scene.topRailLightAttribute,
    renderState: scene.renderState,
    shadowState: scene.shadowState,
    shadowStale: scene.shadowStale,
    shadowTick: scene.shadowTick,
    matricesChanged,
    throttleShadow:
      (detail < 0.01 && scene.targetDetail === 0) || scene.wall.dragging || wasMoving,
  });
  scene.shadowStale = renderResult.shadowStale;
  scene.shadowTick = renderResult.shadowTick;
  if (!renderResult.rendered) {
    scene.reusedFrames++;
    scene.consecutiveReusedFrames++;
    return;
  }
  scene.consecutiveReusedFrames = 0;
  scene.renderedFrames++;
}
