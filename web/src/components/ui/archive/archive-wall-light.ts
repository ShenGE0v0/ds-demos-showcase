import * as THREE from 'three';
import { WALL_COL_SPACING, WALL_ROW_SPACING } from './archive-wall';
import { damp, type Spring } from './motion';
import { snapSpring } from './scene-fields';

export const WALL_LIGHT_CARD_CENTER_Y = 1.8533;
export const WALL_LIGHT_AREA_WIDTH = 5.1;
export const WALL_LIGHT_AREA_HEIGHT = 3.8;
export const WALL_LIGHT_AREA_INTENSITY = 5;

export const ARCHIVE_BLOOM_STRENGTH = 0.18;

// 纸底也会超过泛光阈值。只有返回阵列才恢复泛光，墙内推近和退出详情不改变亮度。
export function syncArchiveBloom(scene: {
  bloom: { enabled: boolean; strength: number };
  renderState: { invalidate(): void };
  wall: { cameraWallBlend: number };
}) {
  const { bloom, renderState, wall } = scene;
  const strength = ARCHIVE_BLOOM_STRENGTH * (1 - wall.cameraWallBlend);
  const enabled = strength > 0;
  if (bloom.strength === strength && bloom.enabled === enabled) return;
  bloom.strength = strength;
  bloom.enabled = enabled;
  renderState.invalidate();
}

const WALL_LIGHT_POS_RATE = 6.2;
const WALL_LIGHT_Z_RATE = 8.0;
const WALL_LIGHT_GAIN_RATE = 7.5;
const WALL_LIGHT_PANEL_Z = -0.09;
const HALF_WIDTH = 2.502;
const EDGE_SOFTNESS = 0.22;

export interface WallLightSpill {
  direct: number;
  neighbor: number;
  lateral: number;
  topRail: number;
}

const ZERO_SPILL: WallLightSpill = { direct: 0, neighbor: 0, lateral: 0, topRail: 0 };

const PANEL_VERTEX_SHADER = /* glsl */ `
  uniform vec3 uGrid;
  uniform vec2 uPitch;
  varying vec2 vLocal;
  void main() {
    vLocal = position.xy * uGrid.xy * uPitch;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// 卡匣外形决定柔光板宽高，槽位间距只用于定位墙边和末排缺口。
const PANEL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uGain;
  uniform vec3 uGrid;
  uniform vec2 uPitch;
  uniform vec2 uFocus;
  uniform vec3 uPanel;
  varying vec2 vLocal;
  void main() {
    vec2 gridPos = vLocal / uPitch + uGrid.xy * 0.5;
    vec2 edge = min(gridPos, uGrid.xy - gridPos);
    float corner = max(uGrid.z - gridPos.x, gridPos.y - 1.0);
    float mask = smoothstep(0.0, 0.08, min(min(edge.x, edge.y), corner));
    // 取两块柔光板的并集，整张卡范围内等亮，只在外沿做柔化。
    vec2 edgeDistance = abs(vLocal - uFocus) - uPanel.xy;
    float outside = min(edgeDistance.x, edgeDistance.y);
    float coverage = 1.0 - smoothstep(-uPanel.z, uPanel.z, outside);
    float alpha = clamp(coverage * uGain * mask, 0.0, 1.0);
    if (alpha <= 0.002) discard;
    vec3 color = vec3(2.6, 1.75, 0.74);
    gl_FragColor = vec4(color, alpha);
  }
`;

/** 十字交点在墙面本地坐标系滑行，滚动只移动背板。 */
export class ArchiveWallLight {
  public readonly group = new THREE.Group();
  public readonly panelMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  private readonly panelUniforms = {
    uPanel: { value: new THREE.Vector3(HALF_WIDTH, WALL_LIGHT_CARD_CENTER_Y, EDGE_SOFTNESS) },
    uGain: { value: 0 },
    uPitch: { value: new THREE.Vector2(WALL_COL_SPACING, WALL_ROW_SPACING) },
    uFocus: { value: new THREE.Vector2() },
    uGrid: { value: new THREE.Vector3() },
  };
  private readonly localX: Spring = { value: 0, velocity: 0 };
  private readonly localY: Spring = { value: 0, velocity: 0 };
  private readonly z: Spring = { value: 0, velocity: 0 };
  private readonly gainSpring: Spring = { value: 0, velocity: 0 };
  private lastScrollY = 0;
  private initialized = false;

  constructor() {
    this.group.name = 'archive-wall-following-light';
    this.group.visible = false;

    const panelGeometry = new THREE.PlaneGeometry(1, 1);
    const panelMaterial = new THREE.ShaderMaterial({
      uniforms: this.panelUniforms,
      vertexShader: PANEL_VERTEX_SHADER,
      fragmentShader: PANEL_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.panelMesh = new THREE.Mesh(panelGeometry, panelMaterial);
    this.panelMesh.name = 'archive-wall-light-panel';
    this.panelMesh.frustumCulled = false;
    this.panelMesh.renderOrder = 1;
    this.panelMesh.visible = false;
    this.panelMesh.userData.wallLightGain = this.panelUniforms.uGain;
    this.panelMesh.userData.wallLightFocus = this.panelUniforms.uFocus.value;
    this.panelMesh.userData.wallLightGrid = this.panelUniforms.uGrid.value;

    this.group.add(this.panelMesh);
  }

  public get worldX() {
    return this.localX.value;
  }

  public get worldY() {
    return this.localY.value + this.lastScrollY;
  }

  public get worldZ() {
    return this.z.value;
  }

  public get currentGain() {
    return THREE.MathUtils.clamp(this.gainSpring.value, 0, 1.5);
  }

  /** 返回背光是否仍在滑行或淡入淡出。 */
  public update(
    targetWorldX: number,
    targetWorldY: number,
    targetZ: number,
    scrollY: number,
    targetGain: number,
    dt: number,
    instant: boolean,
    cols = 1,
    recordCount = 1,
  ): boolean {
    const targetLocalX = targetWorldX;
    const targetLocalY = targetWorldY - scrollY;
    const clampedGain = THREE.MathUtils.clamp(targetGain, 0, 1.5);
    this.lastScrollY = scrollY;

    if (!this.initialized || instant) {
      this.localX.value = targetLocalX;
      this.localX.velocity = 0;
      this.localY.value = targetLocalY;
      this.localY.velocity = 0;
      this.z.value = targetZ;
      this.z.velocity = 0;
      if (instant) {
        this.gainSpring.value = clampedGain;
        this.gainSpring.velocity = 0;
      }
      this.initialized = true;
    } else {
      damp(this.localX, targetLocalX, WALL_LIGHT_POS_RATE, dt);
      damp(this.localY, targetLocalY, WALL_LIGHT_POS_RATE, dt);
      damp(this.z, targetZ, WALL_LIGHT_Z_RATE, dt);
      snapSpring(this.localX, targetLocalX, 0.002, 0.01);
      snapSpring(this.localY, targetLocalY, 0.002, 0.01);
      snapSpring(this.z, targetZ, 0.001, 0.01);
    }

    if (!instant) {
      damp(this.gainSpring, clampedGain, WALL_LIGHT_GAIN_RATE, dt);
      snapSpring(this.gainSpring, clampedGain, 0.002, 0.01);
    }

    const gain = this.currentGain;
    this.panelUniforms.uGain.value = gain;

    const visible = gain > 0.003 && recordCount > 0;
    this.group.visible = visible;
    this.panelMesh.visible = visible;
    if (visible) {
      const rows = Math.ceil(recordCount / cols);
      const centerY = -(rows - 1) * WALL_ROW_SPACING * 0.5;
      this.panelUniforms.uGrid.value.set(cols, rows, recordCount % cols || cols);
      this.panelUniforms.uFocus.value.set(this.localX.value, this.localY.value - centerY);
      this.panelMesh.scale.set(cols * WALL_COL_SPACING, rows * WALL_ROW_SPACING, 1);
      this.panelMesh.position.set(
        0,
        centerY + scrollY + WALL_LIGHT_CARD_CENTER_Y,
        WALL_LIGHT_PANEL_Z,
      );
      this.group.updateMatrixWorld(true);
    }

    return (
      this.localX.value !== targetLocalX ||
      this.localY.value !== targetLocalY ||
      this.z.value !== targetZ ||
      this.gainSpring.value !== clampedGain
    );
  }

  /** 计算指定世界坐标处卡片获得的中心聚焦权重（0..1），随整块背光到达目标卡平滑点亮。 */
  public focusFor(x: number, y: number): number {
    const dx = (x - this.worldX) / WALL_COL_SPACING;
    const dy = (y - this.worldY) / WALL_ROW_SPACING;
    return Math.exp(-(dx * dx + dy * dy) * 3.2);
  }

  /** 计算周围或途经卡片受到的整块背光溢光（左右对称侧缘溢光、上下对称温和溢光）。 */
  public spillFor(x: number, y: number): WallLightSpill {
    const gain = Math.min(1, this.currentGain);
    if (gain <= 0.003) return ZERO_SPILL;

    const dx = (x - this.worldX) / WALL_COL_SPACING;
    const dy = (y - this.worldY) / WALL_ROW_SPACING;
    const d2 = dx * dx + dy * dy;
    const outside = Math.min(
      Math.abs(x - this.worldX) - HALF_WIDTH,
      Math.abs(y - this.worldY) - WALL_LIGHT_CARD_CENTER_Y,
    );
    if (d2 > 3.2 && outside >= EDGE_SOFTNESS) return ZERO_SPILL;
    const coverage = 1 - THREE.MathUtils.smoothstep(outside, -EDGE_SOFTNESS, EDGE_SOFTNESS);
    const direct = Math.max(Math.exp(-d2 * 2.4) * 0.58, coverage * 0.24) * gain;
    const neighbor = Math.exp(-d2 * 1.45) * 0.52 * gain;
    const topRail = Math.exp(-d2 * 1.6) * 0.42 * gain;

    // 背光在卡片右侧（worldX > x）时 toLightX > 0，点亮卡片 +X 右侧边缘；反之点亮 -X 左侧边缘。
    const toLightX = -dx;
    const absToLightX = Math.abs(toLightX);
    const lateralRamp = THREE.MathUtils.smoothstep(absToLightX, 0.15, 0.55);
    const lateralDecay = Math.exp(-Math.pow(Math.max(0, absToLightX - 0.85), 2) * 2.8);
    const lateral =
      Math.sign(toLightX) * lateralRamp * lateralDecay * Math.exp(-(dy * dy) * 3.5) * 0.58 * gain;

    return { direct, neighbor, lateral, topRail };
  }

  /** 立即隐藏并重置初始化状态，下次进入档案墙时直接落位到当前选中卡匣。 */
  public hide() {
    this.initialized = false;
    this.gainSpring.value = 0;
    this.gainSpring.velocity = 0;
    this.panelUniforms.uGain.value = 0;
    this.group.visible = false;
    this.panelMesh.visible = false;
  }

  public dispose() {
    this.hide();
    this.panelMesh.geometry.dispose();
    this.panelMesh.material.dispose();
  }
}
