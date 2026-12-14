import * as THREE from 'three';
import { damp, INSPECTION_LIFT } from './motion';
import {
  DETAIL_CAMERA_AIM_OPEN_RATE,
  DETAIL_CAMERA_ORBIT_OPEN_RATE,
  DETAIL_LIFT_OPEN_RATE,
  OVERVIEW_LIFT,
  OVERVIEW_AZIMUTH,
  OVERVIEW_ELEVATION,
  LIGHT_OVERVIEW_HORIZONTAL_SCALE,
  LIGHT_OVERVIEW_VERTICAL_SCALE,
  LIGHT_OVERVIEW_ROLL,
  type FixedDetailCameraPose,
} from './scene-fields';
import {
  applyFixedDetailCameraPoseMove,
  applyFixedDetailCameraProjection,
  solveFixedDetailCameraPose,
} from './scene-detail-camera';
import type { WallCameraPose } from './archive-wall';
import type { OverviewCamera } from './overview-camera';

/** 重型长焦云台三段运镜时间标尺（秒）：推近聚焦 → 居中托升跟随 → 长焦拉远成墙。 */
export const FOCUS_END = 0.96;
export const FOLLOW_END = FOCUS_END + 0.54;
export const PULLBACK_END = FOLLOW_END + 0.96;
/** 从 3D 详情特写直接切入档案墙时的交接起止点（秒）：跳过从总览重新推近的阶段，直接从详情位姿平滑托升拉远。 */
export const DETAIL_HANDOFF_START = 0.46;
export const DETAIL_HANDOFF_END = 1.18;
/** 从档案墙 3D 详情特写直接回切波浪阵列时的镜头/主卡接力收束点（秒）：跳过猛退回整面墙全景再重新推近的折返。 */
export const RETRACT_DETAIL_HANDOFF_END = 1.05;

export interface WallDetailHandoff {
  position: THREE.Vector3;
  aim: THREE.Vector3;
  fov: number;
  cardPosition: THREE.Vector3;
}

/**
 * 重型云台阻尼曲线（C² 连续）：
 * 起势稳重、前 40% 平顺提速，后 60% 留出绵长的油压阻尼减速率尾段，
 * 避免对称缓动或截断弹簧带来的“急冲急停”机械生硬感。
 */
export function heavyGlide(time: number, start: number, end: number): number {
  const u = THREE.MathUtils.clamp((time - start) / Math.max(1e-6, end - start), 0, 1);
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const warped = 1 - Math.pow(1 - u, 1.28);
  return warped * warped * warped * (warped * (warped * 6 - 15) + 10);
}

/** 反向回收专用重型阻尼曲线：在 time 从 end 回落到 start 时同样呈现“缓起 → 绵长油压缓停”。 */
function reverseHeavyGlide(time: number, start: number, end: number): number {
  return 1 - heavyGlide(end - time, 0, end - start);
}

// 直接采样选中镜头的临界阻尼曲线，用于正向推近聚焦。
function springAt(t: number, rate: number) {
  const spring = { value: 0, velocity: 0 };
  damp(spring, 1, rate, t);
  const end = { value: 0, velocity: 0 };
  damp(end, 1, rate, FOCUS_END);
  return spring.value / end.value;
}

export function climbProgress(time: number, retracting = false) {
  return retracting ? reverseHeavyGlide(time, 0.12, 1.96) : heavyGlide(time, 0.46, 1.56);
}

export function wallShotAt(time: number, retracting = false) {
  const climb = climbProgress(time, retracting);
  if (retracting) {
    // 回收采用一气呵成的单弧线摇臂运镜：推近、回位、绕转与降落深度交叠，
    // 消除三段式“停—推—停—落”的机械步进感，末段 1.56 s 呈绵长油压缓停落槽。
    const land = reverseHeavyGlide(time, 0, 1.56);
    const landAim = reverseHeavyGlide(time, 0, 1.48);
    return {
      orbit: land,
      aim: landAim,
      lift: (INSPECTION_LIFT - OVERVIEW_LIFT) * land + climb * 4.18,
      follow: reverseHeavyGlide(time, 0.22, 2.18),
      zoom: reverseHeavyGlide(time, 0.72, PULLBACK_END),
      pull: reverseHeavyGlide(time, 0.82, PULLBACK_END),
    };
  }
  // 正向展开：交接时上一段油压缓停，下一段已柔和起势；取景中心保持锁在主卡上直到跟随结束。
  const u = THREE.MathUtils.clamp(time / FOCUS_END, 0, 1);
  const t = FOCUS_END * (u + 0.5 * u ** 3 * (1 - u * u));
  const aimSpring = springAt(t, DETAIL_CAMERA_AIM_OPEN_RATE);
  return {
    orbit: springAt(t, DETAIL_CAMERA_ORBIT_OPEN_RATE),
    aim: aimSpring * (1.22 - 0.22 * aimSpring),
    lift: (INSPECTION_LIFT - OVERVIEW_LIFT) * springAt(t, DETAIL_LIFT_OPEN_RATE) + climb * 4.18,
    follow: heavyGlide(time, 0.5, 1.78),
    zoom: heavyGlide(time, 1.18, PULLBACK_END),
    pull: heavyGlide(time, FOLLOW_END, PULLBACK_END),
  };
}

export class WallCameraShot {
  private close?: FixedDetailCameraPose;
  private width = 0;
  private height = 0;
  private entry?: FixedDetailCameraPose;
  private detailHandoff: WallDetailHandoff | null = null;
  private retractDetailHandoff: WallDetailHandoff | null = null;
  readonly landing = new THREE.Vector3();
  private readonly center = new THREE.Vector3();

  setDetailHandoff(handoff: WallDetailHandoff) {
    this.retractDetailHandoff = null;
    this.detailHandoff = {
      position: handoff.position.clone(),
      aim: handoff.aim.clone(),
      fov: handoff.fov,
      cardPosition: handoff.cardPosition.clone(),
    };
  }

  setRetractDetailHandoff(handoff: WallDetailHandoff) {
    this.detailHandoff = null;
    this.retractDetailHandoff = {
      position: handoff.position.clone(),
      aim: handoff.aim.clone(),
      fov: handoff.fov,
      cardPosition: handoff.cardPosition.clone(),
    };
  }

  clearDetailHandoff() {
    this.detailHandoff = null;
    this.retractDetailHandoff = null;
  }

  get hasDetailHandoff() {
    return this.detailHandoff !== null;
  }

  get hasRetractDetailHandoff() {
    return this.retractDetailHandoff !== null;
  }

  get activeRetractDetailHandoff(): WallDetailHandoff | null {
    return this.retractDetailHandoff;
  }

  /** 从波浪 3D 详情直接切入档案墙时，在交接段把主卡高度从详情实时高度 C² 连续并入正常托升曲线。 */
  blendCardY(time: number, curveY: number): number {
    const handoff = this.detailHandoff;
    if (!handoff) return curveY;
    const blend = heavyGlide(time, DETAIL_HANDOFF_START, DETAIL_HANDOFF_END);
    return THREE.MathUtils.lerp(handoff.cardPosition.y, curveY, blend);
  }

  /** 从档案墙 3D 详情直接回切波浪阵列时，把主卡三维位置从墙内特写位姿 C² 连续并入波浪落槽轨迹。 */
  blendRetractCardPosition(time: number, curvePosition: THREE.Vector3): THREE.Vector3 {
    const handoff = this.retractDetailHandoff;
    if (!handoff) return curvePosition;
    const blend = heavyGlide(PULLBACK_END - time, 0, PULLBACK_END - RETRACT_DETAIL_HANDOFF_END);
    return curvePosition.lerpVectors(handoff.cardPosition, curvePosition, blend);
  }

  apply(
    camera: THREE.PerspectiveCamera,
    aim: THREE.Vector3,
    overview: OverviewCamera,
    model: THREE.Group,
    bounds: THREE.Box3,
    width: number,
    height: number,
    wall: WallCameraPose,
    time: number,
    retracting = false,
  ) {
    const aspect = width / height;
    if (!this.entry || !this.close || this.width !== width || this.height !== height) {
      const base = overview.target(width, height);
      const distance = base.cameraPosition.distanceTo(base.aim);
      this.entry = {
        aim: base.aim.clone(),
        distance,
        focusDepth: distance,
        fov: base.fov,
        azimuth: OVERVIEW_AZIMUTH,
        elevation: OVERVIEW_ELEVATION,
        roll: LIGHT_OVERVIEW_ROLL,
        projectionScaleX: LIGHT_OVERVIEW_HORIZONTAL_SCALE,
        projectionScaleY: LIGHT_OVERVIEW_VERTICAL_SCALE,
      };
      // 只复用详情取景距离和角度，瞄准点由移动中的卡匣决定。
      this.close = solveFixedDetailCameraPose(
        { x: 0, y: 0, z: 0, index: 0, aspect, height, drawer: 0, portraitSheet: false },
        this.entry,
        bounds,
        model.scale,
        camera.near,
      ) ?? { ...this.entry, aim: new THREE.Vector3() };
      // 超宽屏的墙面相机更近，保持特写取景大小并为真实后移预留距离。
      const closeDistance = Math.min(
        this.close.distance,
        distance * 0.9,
        wall.position.distanceTo(wall.aim) * 0.86,
      );
      const halfHeight =
        this.close.distance * Math.tan(THREE.MathUtils.degToRad(this.close.fov / 2));
      this.close.distance = closeDistance;
      this.close.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfHeight / closeDistance));
      this.width = width;
      this.height = height;
    }
    const rawShot = wallShotAt(time, retracting);
    const retractHandoff = retracting ? this.retractDetailHandoff : null;
    const orbit = rawShot.orbit;
    const aimMove = rawShot.aim;
    const follow = rawShot.follow;
    // 从档案墙 3D 详情直接回切波浪阵列时已处于单卡特写，跳过全景缩放与拉远折返。
    const zoom = retractHandoff ? 0 : rawShot.zoom;
    const pull = retractHandoff ? 0 : rawShot.pull;
    const center = bounds
      .getCenter(this.center)
      .multiply(model.scale)
      .applyQuaternion(model.quaternion)
      .add(model.position);
    const close = this.close;
    // 采用同一条球面轨迹，绕转、仰角和镜头后移分别收束。
    const distance = wall.position.distanceTo(wall.aim);
    const elevation = Math.asin((wall.position.y - wall.aim.y) / distance);
    const target = {
      ...close,
      azimuth: close.azimuth * (1 - follow),
      elevation: THREE.MathUtils.lerp(close.elevation, elevation, pull),
      distance: THREE.MathUtils.lerp(close.distance, distance, zoom),
      aim: center.clone(),
    };
    if (zoom > 0) {
      // 按比例而非等距离缩小卡面，避免拉远开始时尺寸突变。
      const nearSpan = close.distance * Math.tan(THREE.MathUtils.degToRad(close.fov / 2));
      const farSpan = distance * Math.tan(THREE.MathUtils.degToRad(wall.fov / 2));
      const span = nearSpan * Math.pow(farSpan / nearSpan, zoom);
      const offset = wall.aim
        .clone()
        .sub(this.landing)
        .sub(this.center.clone().sub(model.position));
      target.aim.addScaledVector(offset, (pull * span) / farSpan);
      target.fov = THREE.MathUtils.radToDeg(2 * Math.atan(span / target.distance));
    }
    applyFixedDetailCameraPoseMove(camera, aim, this.entry, target, orbit, aimMove, aspect);
    const handoff = retracting ? this.retractDetailHandoff : this.detailHandoff;
    if (handoff) {
      const blend = retracting
        ? heavyGlide(PULLBACK_END - time, 0, PULLBACK_END - RETRACT_DETAIL_HANDOFF_END)
        : heavyGlide(time, DETAIL_HANDOFF_START, DETAIL_HANDOFF_END);
      if (blend < 1) {
        camera.position.lerpVectors(handoff.position, camera.position, blend);
        aim.lerpVectors(handoff.aim, aim, blend);
        camera.fov = THREE.MathUtils.lerp(handoff.fov, camera.fov, blend);
        camera.aspect = aspect;
        camera.lookAt(aim);
        const shotRoll = THREE.MathUtils.lerp(this.entry.roll, close.roll, orbit);
        camera.rotateZ(THREE.MathUtils.lerp(0, shotRoll, blend));
        // 详情模式本身无总览缩放畸变（1.0×1.0），按 blend 从 1 过渡到 orbit 避免切入首帧比例跳变。
        applyFixedDetailCameraProjection(
          camera,
          this.entry,
          close,
          THREE.MathUtils.lerp(1, orbit, blend),
        );
        return;
      }
    }
    applyFixedDetailCameraProjection(camera, this.entry, close, orbit);
  }
}
