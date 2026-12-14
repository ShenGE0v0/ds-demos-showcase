import {
  WallCameraShot,
  DETAIL_HANDOFF_START,
  PULLBACK_END,
  climbProgress,
  FOLLOW_END,
  type WallDetailHandoff,
} from './archive-wall-camera';
import * as THREE from 'three';

export type ArchiveLayoutMode = 'wave' | 'wall';

export type WallTransitionPhase =
  'wave' | 'retracting-wave' | 'rising-wall' | 'wall' | 'retracting-wall' | 'rising-wave';

/** 档案墙单卡间距（卡匣外宽约 5.004、高约 3.7066）。 */
export const WALL_COL_SPACING = 5.42;
export const WALL_ROW_SPACING = 4.18;
export const WALL_Z = 0;
export const WALL_SELECTED_PULL_Z = 0.62;
export const WALL_HOVER_PULL_Z = 0.2;
export const WALL_SELECTED_LIFT_Y = 0.08;
export const WALL_HOVER_LIFT_Y = 0.06;

/** 转场与砌墙逐格升起节奏（秒）：对齐总览 3.20s 沉稳机械重量感。 */
export const WAVE_RETRACT_DURATION = PULLBACK_END;
export const WAVE_RISE_DURATION = WAVE_RETRACT_DURATION;
export const WALL_RETRACT_DURATION = 0.56;
export const PAGE_RETRACT_DURATION = 0.72;
export const LAYOUT_DURATION = WAVE_RETRACT_DURATION + WALL_RETRACT_DURATION;
export const BUILD_START = PULLBACK_END - 0.72;
const BUILD_SPREAD = 0.48;
export const WALL_BRICK_RISE_DURATION = 0.8;
export const WALL_BRICK_DROP_DURATION = 0.46;
export const WALL_BRICK_STAGGER_MAX = 0.064;
export const WALL_BRICK_STAGGER_BUDGET = 1.12;
export const WALL_BRICK_DROP_DEPTH = 6.2;
export const WAVE_SINK_DEPTH = 6.8;

/** 档案墙平视长焦视场角（度），保留立体边缘厚度同时避免广角畸变。 */
export const WALL_CAMERA_FOV = 16;

export interface WallCameraPose {
  position: THREE.Vector3;
  aim: THREE.Vector3;
  fov: number;
  visibleHeight: number;
}

export interface WallSlotPlacement {
  index: number;
  col: number;
  row: number;
  x: number;
  y: number;
  z: number;
  rise: number;
  pitch: number;
  opacity: number;
  arrivalGlow: number;
  visible: boolean;
}

/** 根据画布尺寸自适应档案墙列数：竖屏 2 列，横屏 4 列，超宽屏 5 列。 */
export function wallColumnsForViewport(width: number, height: number): number {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = safeW / safeH;
  if (aspect < 0.95) return 2;
  if (aspect >= 1.72 && safeW >= 1500) return 5;
  return 4;
}

/** 轻微过冲回弹阻尼曲线：重物缓起，越过目标位约 4.5% 后欠阻尼柔顺落锁。 */
export function dampedBounceRise(t: number): number {
  const u = THREE.MathUtils.clamp(t, 0, 1);
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  // 先慢起后加速爬升，避免起步瞬间弹射感；尾段叠加欠阻尼过冲回弹。
  const launch = THREE.MathUtils.smootherstep(u, 0, 0.22);
  const envelope = Math.exp(-3.9 * u) * (1 - u * u * u * u);
  const spring = 1 - envelope * Math.cos(Math.PI * 1.48 * u);
  return THREE.MathUtils.lerp(u * u * 3.1, spring, launch);
}

/** 实体卡匣爬升运动学：返回归一抬升、世界过冲余振、惯性俯仰角与入雾不透明度。 */
function physicalBrickKinematics(u: number) {
  const clamped = THREE.MathUtils.clamp(u, 0, 1);
  if (clamped <= 0) {
    return { rise: 0, settleY: 0, pitch: 0, zOffset: -2.4, opacity: 0, arrivalGlow: 0 };
  }
  if (clamped >= 1) {
    return { rise: 1, settleY: 0, pitch: 0, zOffset: 0, opacity: 1, arrivalGlow: 0 };
  }
  // 前 86% 行程为重物缓起与稳健爬升（C² 连续），兼顾正向落锁回弹与反向即刻响应。
  const climbU = Math.min(1, clamped / 0.86);
  const warped = 1 - Math.pow(1 - climbU, 1.32);
  const rise = warped * warped * warped * (warped * (warped * 6 - 15) + 10);
  // 越过槽位后的实体机械回弹：在 u≈0.82 处可见过冲约 +0.16 单位，随后轻柔卡锁归零。
  const q = THREE.MathUtils.clamp((clamped - 0.62) / 0.38, 0, 1);
  const qEnv = Math.sin(Math.PI * q);
  const settleY = qEnv * qEnv * Math.cos(Math.PI * 1.1 * (q - 0.36)) * Math.exp(-1.1 * q) * 0.28;
  // 惯性俯仰耦合：加速爬升时重心滞后略微后仰（-8°），末段卡锁时轻点头回正（+1.5° → 0°）。
  const climbPitch = -0.145 * Math.sin(Math.PI * Math.min(1, clamped / 0.78)) * (1 - rise * 0.25);
  const lockQ = THREE.MathUtils.clamp((clamped - 0.76) / 0.24, 0, 1);
  const lockNod = 0.026 * Math.sin(Math.PI * lockQ) * Math.sin(Math.PI * lockQ);
  const pitch = climbPitch + lockNod;
  // 实体卡匣外框不可半透明，卡面随卡匣出现即保持不透明，避免起升初段露出空白壳体。
  const zOffset = -2.35 * (1 - rise);
  const opacity = 1;
  const arrivalGlow = Math.sin(Math.PI * clamped) * 0.32;
  return { rise, settleY, pitch, zOffset, opacity, arrivalGlow };
}

/**
 * 档案墙收起专用重力释放运动学（u: 1 → 0）：
 * 零反向停顿、绝不先上弹；从槽位零初速柔和脱轨，顺重力平滑加速滑入下方视口外，
 * 同时向后退入档案柜深处并随落势轻仰。
 */
function retractBrickKinematics(u: number) {
  const clamped = THREE.MathUtils.clamp(u, 0, 1);
  if (clamped <= 0) {
    return { rise: 0, settleY: 0, pitch: 0, zOffset: -2.2, opacity: 0, arrivalGlow: 0 };
  }
  if (clamped >= 1) {
    return { rise: 1, settleY: 0, pitch: 0, zOffset: 0, opacity: 1, arrivalGlow: 0 };
  }
  const d = 1 - clamped;
  // 重力释放曲线：初速度为 0，前段从容脱槽，后段顺重力自然加速清屏，无半空急刹。
  const drop = Math.pow(d, 2.15);
  const rise = 1 - drop;
  const pitch = -0.095 * Math.sin(Math.PI * Math.min(1, d * 1.15));
  const zOffset = -2.2 * Math.pow(d, 1.35);
  return { rise, settleY: 0, pitch, zOffset, opacity: 1, arrivalGlow: 0 };
}

/** 档案墙逐格回落曲线（快收不拖泥带水）。 */
export function brickDropEase(t: number): number {
  const u = THREE.MathUtils.clamp(t, 0, 1);
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  return u * u * (2.2 - 1.2 * u);
}

/** 计算给定视口与列数下的档案墙正面相机位置与可见世界高度。 */
export function solveWallCameraPose(width: number, height: number, cols: number): WallCameraPose {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = safeW / safeH;
  const portrait = aspect < 0.95;
  const wallSpanW = (cols - 1) * WALL_COL_SPACING + 5.004;
  // 横屏留左右呼吸边；竖屏 2 列尽量铺满宽度以便阅读封面与标题。
  const horizontalFill = portrait ? 0.9 : 0.84;
  const desiredWorldWidth = wallSpanW / horizontalFill;
  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(WALL_CAMERA_FOV) / 2);
  const distForWidth = desiredWorldWidth / (2 * tanHalfFov * aspect);
  // 保证纵向至少完整展示 2.35 行（横屏）或 3.1 行（竖屏），避免过近裁切。
  const minVisibleHeight = (portrait ? 3.2 : 2.55) * WALL_ROW_SPACING;
  const distForHeight = minVisibleHeight / (2 * tanHalfFov);
  const distance = Math.max(distForWidth, distForHeight);
  const visibleHeight = 2 * distance * tanHalfFov;
  // 顶部留出顶栏下方的轻切换栏空间，让第 0 行完整位于舒适视区顶部且不被遮挡。
  const topPadding = portrait ? 1.85 : 1.55;
  const aimY = 3.7066 + topPadding - visibleHeight / 2;
  return {
    position: new THREE.Vector3(0, aimY + 0.15, distance),
    aim: new THREE.Vector3(0, aimY, WALL_Z),
    fov: WALL_CAMERA_FOV,
    visibleHeight,
  };
}

/** 二维档案墙方向键步进。 */
export function stepWallGridIndex(
  currentIndex: number,
  total: number,
  cols: number,
  axis: 'row' | 'lane',
  direction: number,
): number {
  if (total <= 0) return 0;
  const safeCols = Math.max(1, cols);
  const step = axis === 'row' ? direction * safeCols : direction;
  const next = currentIndex + step;
  if (next < 0) return 0;
  if (next >= total) return total - 1;
  return next;
}

/**
 * 档案墙布局与转场状态机。
 * 负责波浪阵列 ↔ 档案墙双向可中断切换、砌墙式逐格升起/回落进度、
 * 纵向滚动惯性与选中/悬停前凸弹簧。
 */
export class ArchiveWallController {
  mode: ArchiveLayoutMode = 'wave';
  phase: WallTransitionPhase = 'wave';
  phaseElapsed = 0;
  cols = 4;
  scrollY = 0;
  targetScrollY = 0;
  scrollVelocity = 0;
  maxScrollY = 0;
  dragging = false;
  hoveredIndex: number | null = null;
  selectedPull = 0;
  hoverPulls = new Map<number, number>();
  /** 当前墙面可见范围（用于砌墙顺序与拾取）。 */
  visibleRowStart = 0;
  visibleRowEnd = 0;
  /** 翻页换数据后触发重新砌墙的标记。 */
  pendingPageSwap: (() => void) | null = null;

  /** 记录转场起始相机，支持中途随时打断反向切换。 */
  transitionCamPos = new THREE.Vector3();
  transitionCamAim = new THREE.Vector3();
  transitionCamFov = 6.15;
  hasTransitionCam = false;

  get isWallActive(): boolean {
    return this.phase !== 'wave';
  }

  get isWallLayout(): boolean {
    return (
      this.phase === 'rising-wall' || this.phase === 'wall' || this.phase === 'retracting-wall'
    );
  }

  get isWaveTransition(): boolean {
    return this.phase === 'retracting-wave' || this.phase === 'rising-wave';
  }

  get isWallInteractive(): boolean {
    return this.phase === 'wall' || this.phase === 'rising-wall';
  }

  // 两个渲染路径共享同一时间轴；从完整档案墙启动回收时启用重力释放与缓停落槽曲线，中途打断则沿当前轨迹原路返回。
  readonly shot = new WallCameraShot();
  layoutTime: number | null = null;
  retractCurve = false;
  private viewBottom = 0;
  private viewTop = 0;

  get waveTerraceScale(): number {
    return 1 - this.cameraWallBlend;
  }

  get waveSinkOffset(): number {
    const depth = Math.max(WAVE_SINK_DEPTH, 4 - this.viewBottom);
    return -depth * THREE.MathUtils.smoothstep(this.cameraWallBlend, 0.26, 0.96);
  }

  /**
   * 计算波浪阵列单格在转场中的空间波动状态：
   * 取代整块平板同步升降，使回收时以选中格为中心先涌起承接主卡、四周如水波逐圈荡开，
   * 展开时外围先轻盈退潮、中心列最后收走，并自然驱动行间斜率倾角。
   */
  waveCellState(
    row: number,
    lane: number,
    selectedRow: number,
    selectedLane: number,
  ): { terrace: number; sink: number; crest: number } {
    const blend = this.cameraWallBlend;
    if (blend <= 0) return { terrace: 1, sink: 0, crest: 0 };
    const depth = Math.max(WAVE_SINK_DEPTH, 4 - this.viewBottom);
    if (blend >= 1) return { terrace: 0, sink: -depth, crest: 0 };

    const dRow = (row - selectedRow) * 0.11;
    const dLane = (lane - selectedLane) * 0.42;
    const radial = Math.min(1, Math.hypot(dRow, dLane) / 2.6);
    const sweep = THREE.MathUtils.clamp((lane - selectedLane) * 0.08 + 0.24, 0, 0.48);
    const phaseLag = radial * 0.26 + sweep * 0.12;
    // 中心格 phaseLag 最小：回收时最早升起承接主卡，展开时最后收走；双向严格共用同式、可中途倒放。
    const local = THREE.MathUtils.clamp((blend - (0.32 - phaseLag) * 0.85) / 0.68, 0, 1);
    const smoothLocal = local * local * local * (local * (local * 6 - 15) + 10);
    const sink = -depth * THREE.MathUtils.smoothstep(smoothLocal, 0.14, 1);
    const terrace = 1 - smoothLocal;
    const crest = Math.sin(Math.PI * smoothLocal) * (1 - radial * 0.42) * 0.68;
    return { terrace, sink, crest };
  }

  get cameraWallBlend(): number {
    if (this.layoutTime === null) return this.isWallLayout ? 1 : 0;
    return climbProgress(this.layoutTime, this.retractCurve);
  }

  private seekLayout(time: number) {
    this.layoutTime = time;
    const forward = this.mode === 'wall';
    if (time < WAVE_RETRACT_DURATION) {
      this.phase = forward ? 'retracting-wave' : 'rising-wave';
      this.phaseElapsed = forward ? time : WAVE_RETRACT_DURATION - time;
    } else {
      this.phase = forward ? 'rising-wall' : 'retracting-wall';
      this.phaseElapsed = forward ? time - WAVE_RETRACT_DURATION : LAYOUT_DURATION - time;
    }
    this.selectedPull = THREE.MathUtils.smoothstep(time, FOLLOW_END, WAVE_RETRACT_DURATION);
  }

  // 镜头拉远后半程，墙面从可见底行向上、行内从左到右按物理波浪依次升起。
  private brickRawProgress(time: number, row: number, col: number) {
    const first = Math.max(
      0,
      Math.floor((this.scrollY - this.viewTop + 3.7066) / WALL_ROW_SPACING),
    );
    const last = Math.min(
      this.visibleRowEnd,
      Math.max(first, Math.floor((this.scrollY - this.viewBottom + 3.7066) / WALL_ROW_SPACING)),
    );
    // 兼顾逐行砌墙感与横向斜波传播，让每一排的起落层次分明。
    const rowPhase = THREE.MathUtils.clamp(last - row, 0, last - first) / Math.max(1, last - first);
    const colPhase = col / Math.max(1, this.cols - 1);
    const delay = BUILD_SPREAD * (0.54 * rowPhase + 0.46 * colPhase);
    return THREE.MathUtils.clamp(
      (time - BUILD_START - delay) / (LAYOUT_DURATION - BUILD_SPREAD - BUILD_START),
      0,
      1,
    );
  }

  setMode(
    next: ArchiveLayoutMode,
    animated: boolean,
    camera?: { position: THREE.Vector3; aim: THREE.Vector3; fov: number },
    detailHandoff?: WallDetailHandoff | null,
  ): boolean {
    if (next === this.mode && !this.pendingPageSwap) {
      if (next === 'wall' && (this.phase === 'wall' || this.phase === 'rising-wall')) return false;
      if (next === 'wave' && (this.phase === 'wave' || this.phase === 'rising-wave')) return false;
    }
    this.mode = next;
    this.pendingPageSwap = null;
    this.scrollVelocity = 0;
    this.dragging = false;
    this.hoveredIndex = null;
    if (camera) {
      this.transitionCamPos.copy(camera.position);
      this.transitionCamAim.copy(camera.aim);
      this.transitionCamFov = camera.fov;
      this.hasTransitionCam = true;
    }
    if (!animated) {
      this.layoutTime = null;
      this.retractCurve = false;
      this.shot.clearDetailHandoff();
      this.phase = next === 'wall' ? 'wall' : 'wave';
      this.phaseElapsed = 0;
      this.selectedPull = next === 'wall' ? 1 : 0;
      this.hasTransitionCam = false;
      return true;
    }
    if (this.layoutTime === null) {
      this.retractCurve = next === 'wave' && this.isWallLayout;
    }
    if (next === 'wall' && !this.isWallLayout && this.layoutTime === null && detailHandoff) {
      this.shot.setDetailHandoff(detailHandoff);
      this.seekLayout(DETAIL_HANDOFF_START);
      return true;
    }
    if (next === 'wave' && this.isWallLayout && this.layoutTime === null && detailHandoff) {
      this.shot.setRetractDetailHandoff(detailHandoff);
      this.seekLayout(LAYOUT_DURATION);
      return true;
    }
    this.shot.clearDetailHandoff();
    this.seekLayout(this.layoutTime ?? (this.isWallLayout ? LAYOUT_DURATION : 0));
    return true;
  }

  /** 在档案墙模式下翻页：先快速收起当前墙，换完数据后再逐格砌起新页。 */
  triggerPageSwap(onSwap: () => void, animated: boolean) {
    if (this.mode !== 'wall') {
      onSwap();
      return;
    }
    this.layoutTime = null;
    this.scrollY = 0;
    this.targetScrollY = 0;
    this.scrollVelocity = 0;
    this.hoveredIndex = null;
    if (!animated) {
      onSwap();
      this.phase = 'wall';
      this.phaseElapsed = 0;
      this.selectedPull = 1;
      return;
    }
    this.pendingPageSwap = onSwap;
    this.phase = 'retracting-wall';
    this.phaseElapsed = 0;
  }

  syncBounds(width: number, height: number, recordCount: number): WallCameraPose {
    this.cols = wallColumnsForViewport(width, height);
    const pose = solveWallCameraPose(width, height, this.cols);
    const totalRows = Math.max(1, Math.ceil(recordCount / this.cols));
    const totalWallHeight = (totalRows - 1) * WALL_ROW_SPACING + 3.7066;
    const bottomPadding = height > width ? 2.4 : 2.1;
    const topPadding = height > width ? 1.85 : 1.55;
    this.maxScrollY = Math.max(
      0,
      totalWallHeight + topPadding + bottomPadding - pose.visibleHeight,
    );
    this.targetScrollY = THREE.MathUtils.clamp(this.targetScrollY, 0, this.maxScrollY);
    if (!this.dragging) {
      this.scrollY = THREE.MathUtils.clamp(this.scrollY, 0, this.maxScrollY);
    }
    return pose;
  }

  ensureIndexVisible(index: number, pose: WallCameraPose, immediate = false) {
    if (index < 0) return;
    const row = Math.floor(index / Math.max(1, this.cols));
    const cardTop = -row * WALL_ROW_SPACING + 3.7066;
    const cardBottom = -row * WALL_ROW_SPACING;
    const viewTop = pose.aim.y + pose.visibleHeight / 2 - 0.65;
    const viewBottom = pose.aim.y - pose.visibleHeight / 2 + 1.35;
    let next = this.targetScrollY;
    if (cardTop + next > viewTop) {
      next = viewTop - cardTop;
    } else if (cardBottom + next < viewBottom) {
      next = viewBottom - cardBottom;
    }
    this.targetScrollY = THREE.MathUtils.clamp(next, 0, this.maxScrollY);
    if (immediate) {
      this.scrollY = this.targetScrollY;
      this.scrollVelocity = 0;
    }
  }

  scrollByWorld(deltaWorldY: number, immediate = false) {
    this.scrollVelocity = 0;
    this.targetScrollY = THREE.MathUtils.clamp(
      this.targetScrollY + deltaWorldY,
      0,
      this.maxScrollY,
    );
    if (immediate) this.scrollY = this.targetScrollY;
  }

  dragByWorld(deltaWorldY: number) {
    this.dragging = true;
    this.scrollVelocity = 0;
    // 允许轻微越界橡皮筋阻力，松手回弹。
    const raw = this.scrollY + deltaWorldY;
    if (raw < 0) {
      this.scrollY = raw * 0.35;
    } else if (raw > this.maxScrollY) {
      this.scrollY = this.maxScrollY + (raw - this.maxScrollY) * 0.35;
    } else {
      this.scrollY = raw;
    }
    this.targetScrollY = THREE.MathUtils.clamp(this.scrollY, 0, this.maxScrollY);
  }

  releaseDrag(velocityWorldPerSec: number) {
    this.dragging = false;
    this.scrollVelocity = THREE.MathUtils.clamp(velocityWorldPerSec, -45, 45);
    this.targetScrollY = THREE.MathUtils.clamp(this.scrollY, 0, this.maxScrollY);
  }

  /** 推进一帧转场、滚动惯性与高亮弹簧，返回是否仍处于运动中。 */
  step(
    dt: number,
    recordCount: number,
    pose: WallCameraPose,
    animated: boolean,
    layoutDelta = dt,
  ): boolean {
    let moving = false;

    if (!this.dragging) {
      if (Math.abs(this.scrollVelocity) > 0.02) {
        const decay = Math.exp(-5.2 * dt);
        const next = this.scrollY + this.scrollVelocity * dt;
        this.scrollVelocity *= decay;
        if (next < 0 || next > this.maxScrollY) {
          this.targetScrollY = THREE.MathUtils.clamp(next, 0, this.maxScrollY);
          this.scrollVelocity *= 0.45;
        } else {
          this.scrollY = next;
          this.targetScrollY = next;
        }
        moving = true;
      } else {
        this.scrollVelocity = 0;
      }
      const diff = this.targetScrollY - this.scrollY;
      if (Math.abs(diff) > 0.001) {
        const k = animated ? 1 - Math.exp(-dt * 11) : 1;
        this.scrollY += diff * k;
        if (Math.abs(this.targetScrollY - this.scrollY) < 0.001) {
          this.scrollY = this.targetScrollY;
        } else {
          moving = true;
        }
      }
    }

    // 悬停前凸弹簧
    if (this.hoveredIndex !== null && !this.hoverPulls.has(this.hoveredIndex)) {
      this.hoverPulls.set(this.hoveredIndex, 0);
    }
    for (const [idx, val] of this.hoverPulls) {
      const target = idx === this.hoveredIndex && this.isWallInteractive ? 1 : 0;
      const next = animated ? THREE.MathUtils.lerp(val, target, 1 - Math.exp(-dt * 14)) : target;
      if (target === 0 && next < 0.002) {
        this.hoverPulls.delete(idx);
      } else if (Math.abs(next - target) < 0.002) {
        this.hoverPulls.set(idx, target);
      } else {
        this.hoverPulls.set(idx, next);
        moving = true;
      }
    }

    const totalRows = Math.max(1, Math.ceil(recordCount / Math.max(1, this.cols)));
    const topY = pose.aim.y + pose.visibleHeight / 2;
    const bottomY = pose.aim.y - pose.visibleHeight / 2;
    this.viewBottom = bottomY;
    this.viewTop = topY;
    this.visibleRowStart = Math.max(0, Math.floor((this.scrollY - topY) / WALL_ROW_SPACING) - 1);
    this.visibleRowEnd = Math.min(
      totalRows - 1,
      Math.ceil((this.scrollY - bottomY + 3.7066) / WALL_ROW_SPACING) + 1,
    );

    const visibleSlotsCount = Math.max(
      1,
      Math.min(
        recordCount,
        (this.visibleRowEnd - this.visibleRowStart + 1) * Math.max(1, this.cols),
      ),
    );
    const stagger = Math.min(
      WALL_BRICK_STAGGER_MAX,
      WALL_BRICK_STAGGER_BUDGET / Math.max(1, visibleSlotsCount - 1),
    );
    const risingWallTotal = Math.max(0, visibleSlotsCount - 1) * stagger + WALL_BRICK_RISE_DURATION;

    if (this.layoutTime !== null) {
      const forward = this.mode === 'wall';
      const time =
        this.layoutTime + (forward ? 1 : -1) * (animated ? layoutDelta : LAYOUT_DURATION);
      this.seekLayout(THREE.MathUtils.clamp(time, 0, LAYOUT_DURATION));
      if ((time <= 0 && !forward) || (time >= LAYOUT_DURATION && forward)) {
        this.layoutTime = null;
        this.retractCurve = false;
        this.shot.clearDetailHandoff();
        this.phase = forward ? 'wall' : 'wave';
        this.phaseElapsed = 0;
        this.hasTransitionCam = false;
      }
      return true;
    } else if (this.phase === 'rising-wall') {
      this.phaseElapsed += dt;
      moving = true;
      if (this.phaseElapsed >= risingWallTotal) {
        this.phase = 'wall';
        this.phaseElapsed = 0;
      }
    } else if (this.phase === 'retracting-wall') {
      this.phaseElapsed += dt;
      moving = true;
      if (this.phaseElapsed >= PAGE_RETRACT_DURATION) {
        if (this.pendingPageSwap) {
          const swap = this.pendingPageSwap;
          this.pendingPageSwap = null;
          swap();
          this.phase = 'rising-wall';
          this.phaseElapsed = 0;
        }
      }
    }

    const pullTarget = this.phase === 'wall' ? 1 : 0;
    if (Math.abs(this.selectedPull - pullTarget) > 0.002) {
      this.selectedPull = animated
        ? THREE.MathUtils.lerp(this.selectedPull, pullTarget, 1 - Math.exp(-dt * 10))
        : pullTarget;
      if (Math.abs(this.selectedPull - pullTarget) < 0.002) {
        this.selectedPull = pullTarget;
      } else {
        moving = true;
      }
    }

    return moving;
  }

  /**
   * 计算所有当前视口及缓冲行内卡匣的 3D 位姿。
   * 砌墙顺序：从可见最底行开始逐行向上，行内从左到右逐格升起并带轻微回弹阻尼。
   */
  computePlacements(recordCount: number, selectedIndex: number): WallSlotPlacement[] {
    if (recordCount <= 0) return [];
    const cols = Math.max(1, this.cols);
    const startIdx = Math.max(0, this.visibleRowStart * cols);
    const endIdx = Math.min(recordCount - 1, (this.visibleRowEnd + 1) * cols - 1);
    if (endIdx < startIdx) return [];

    // 收集可见格，并按「行从下到上、列从左到右」计算砌墙序号。
    const indices: number[] = [];
    for (let i = startIdx; i <= endIdx; i++) indices.push(i);
    const totalVisible = indices.length;
    const riseStagger = Math.min(
      WALL_BRICK_STAGGER_MAX,
      WALL_BRICK_STAGGER_BUDGET / Math.max(1, totalVisible - 1),
    );
    const dropStagger = Math.min(
      0.022,
      Math.max(0, PAGE_RETRACT_DURATION - WALL_BRICK_DROP_DURATION) / Math.max(1, totalVisible - 1),
    );

    const out: WallSlotPlacement[] = [];
    for (const index of indices) {
      const row = Math.floor(index / cols);
      const col = index % cols;
      const baseX = (col - (cols - 1) / 2) * WALL_COL_SPACING;
      const baseY = -row * WALL_ROW_SPACING + this.scrollY;

      // 从底行向上、左到右的砌墙序号：越靠近底部越先升起。
      const bottomRowRank = Math.max(0, this.visibleRowEnd - row);
      const brickOrder = bottomRowRank * cols + col;
      // 反向收起序号：从顶行向下、右到左先落。
      const topRowRank = Math.max(0, row - this.visibleRowStart);
      const dropOrder = topRowRank * cols + (cols - 1 - col);

      let rise = 1;
      let arrivalGlow = 0;
      let visible = true;
      let zOffset = 0;
      let pitch = 0;
      let settle = 0;
      let opacity = 1;

      if (this.layoutTime !== null) {
        const rawU = index === selectedIndex ? 1 : this.brickRawProgress(this.layoutTime, row, col);
        visible = rawU > 0;
        const k = this.retractCurve ? retractBrickKinematics(rawU) : physicalBrickKinematics(rawU);
        rise = k.rise;
        settle = k.settleY;
        pitch = k.pitch;
        zOffset = k.zOffset;
        opacity = k.opacity;
        arrivalGlow = k.arrivalGlow;
      } else if (this.phase === 'rising-wall') {
        const localT = (this.phaseElapsed - brickOrder * riseStagger) / WALL_BRICK_RISE_DURATION;
        if (localT <= 0) {
          rise = 0;
          opacity = 0;
          visible = false;
        } else {
          const k = physicalBrickKinematics(localT);
          rise = k.rise;
          settle = k.settleY;
          pitch = k.pitch;
          zOffset = k.zOffset;
          opacity = k.opacity;
          arrivalGlow = k.arrivalGlow;
        }
      } else if (this.phase === 'retracting-wall') {
        const localT = (this.phaseElapsed - dropOrder * dropStagger) / WALL_BRICK_DROP_DURATION;
        if (localT >= 1) {
          rise = 0;
          opacity = 0;
          visible = false;
        } else if (localT > 0) {
          const k = retractBrickKinematics(1 - localT);
          rise = k.rise;
          pitch = k.pitch;
          zOffset = k.zOffset;
          opacity = k.opacity;
        }
      }

      const isSelected = index === selectedIndex;
      const hoverAmount = this.hoverPulls.get(index) ?? 0;
      const selectAmount = isSelected ? this.selectedPull : 0;
      // 行程严格覆盖至视口下沿之外（含卡匣高度 3.7066），杜绝起升或回收时在画面半空凭空闪现/消失。
      const travelY = Math.max(WALL_BRICK_DROP_DEPTH, baseY - this.viewBottom + 4.1);
      const yOffset =
        -(1 - rise) * travelY +
        selectAmount * WALL_SELECTED_LIFT_Y +
        hoverAmount * WALL_HOVER_LIFT_Y;
      const z =
        WALL_Z +
        zOffset +
        selectAmount * WALL_SELECTED_PULL_Z +
        (isSelected ? 0 : hoverAmount * WALL_HOVER_PULL_Z);

      out.push({
        index,
        col,
        row,
        x: baseX,
        y: baseY + yOffset + settle,
        pitch,
        z,
        rise,
        opacity,
        arrivalGlow,
        visible,
      });
    }
    return out;
  }
}
