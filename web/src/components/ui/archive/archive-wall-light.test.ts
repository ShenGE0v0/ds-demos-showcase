import * as THREE from 'three';
import { describe, expect, test, vi } from 'vitest';
import type { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { WALL_COL_SPACING, WALL_ROW_SPACING } from './archive-wall';
import { ArchiveWallLight, syncArchiveBloom } from './archive-wall-light';
import { RenderState } from './render-state';
import { executeSceneRenderPass } from './scene-render';

describe('ArchiveWallLight 十字背光', () => {
  test('五列墙末排缺格时光带按实际范围截断，滚动时交点相对墙面不变', () => {
    const light = new ArchiveWallLight();
    const x = 2 * WALL_COL_SPACING;
    const y = -3 * WALL_ROW_SPACING;
    light.update(x, y, 0.62, 0, 1, 0.016, true, 5, 22);
    const { uGrid, uFocus } = light.panelMesh.material.uniforms;
    expect(uGrid.value.toArray()).toEqual([5, 5, 2]);
    expect(uFocus.value.x).toBeCloseTo(x);
    expect(uFocus.value.y).toBeCloseTo(-WALL_ROW_SPACING);
    const before = light.panelMesh.position.y;
    light.update(x, y + 3, 0.62, 3, 1, 0.016, false, 5, 22);
    expect(light.panelMesh.position.y).toBeCloseTo(before + 3);
    expect(uFocus.value.y).toBeCloseTo(-WALL_ROW_SPACING);
    light.update(0, 0, 0.62, 0, 1, 0.016, true, 4, 20);
    expect(uGrid.value.toArray()).toEqual([4, 5, 4]);
    light.dispose();
  });

  test('横板与卡等高、纵板与卡等宽，板内等亮，只在外沿柔化', () => {
    const light = new ArchiveWallLight();
    light.update(0, 0, 0.62, 0, 1, 0.016, true);
    const far = light.spillFor(4 * WALL_COL_SPACING, 0).direct;
    expect(far).toBeGreaterThan(0);
    expect(light.spillFor(0, -4 * WALL_ROW_SPACING).direct).toBeCloseTo(far);
    expect(light.spillFor(WALL_COL_SPACING, 0).direct).toBeCloseTo(far);
    const x = 4 * WALL_COL_SPACING;
    const y = 4 * WALL_ROW_SPACING;
    expect(light.spillFor(x, 1.6).direct).toBeCloseTo(far);
    expect(light.spillFor(-2.25, y).direct).toBeCloseTo(far);
    expect(light.spillFor(x, -1.8533).direct).toBeCloseTo(far / 2);
    expect(light.spillFor(2.502, y).direct).toBeCloseTo(far / 2);
    expect(light.spillFor(x, 2.1).direct).toBe(0);
    expect(light.spillFor(-2.75, y).direct).toBe(0);
    expect(light.spillFor(0, 0).direct).toBeGreaterThan(light.spillFor(WALL_COL_SPACING, 0).direct);
    expect(light.spillFor(2 * WALL_COL_SPACING, 2 * WALL_ROW_SPACING).direct).toBe(0);
    light.dispose();
  });
  test('档案墙推近详情再退出始终关闭泛光，只有返回阵列才恢复', () => {
    const bloom = { enabled: true, strength: 0.18 };
    const state = { invalidate: vi.fn() };
    const scene = { bloom, renderState: state, wall: { cameraWallBlend: 0.5 }, detail: 0 };
    syncArchiveBloom(scene);
    expect(bloom.strength).toBeCloseTo(0.09);
    scene.wall.cameraWallBlend = 1;
    syncArchiveBloom(scene);
    expect(bloom).toEqual({ enabled: false, strength: 0 });
    state.invalidate.mockClear();
    for (const detail of [0.25, 0.75, 1, 0.5, 0]) {
      scene.detail = detail;
      syncArchiveBloom(scene);
      expect(bloom).toEqual({ enabled: false, strength: 0 });
    }
    expect(state.invalidate).not.toHaveBeenCalled();
    scene.wall.cameraWallBlend = 0;
    syncArchiveBloom(scene);
    expect(state.invalidate).toHaveBeenCalledOnce();
    expect(bloom).toEqual({ enabled: true, strength: 0.18 });
  });

  test('首次进入档案墙直接对齐初始选中格，切换卡片时二维弹簧平滑滑行并最终收敛', () => {
    const light = new ArchiveWallLight();

    // 首次进入：坐标直接落在目标格，增益平滑亮起
    const firstMoving = light.update(-WALL_COL_SPACING, 0, 0.62, 0, 1, 0.016, false);
    expect(light.worldX).toBeCloseTo(-WALL_COL_SPACING, 4);
    expect(light.worldY).toBeCloseTo(0, 4);
    expect(firstMoving).toBe(true);
    expect(light.group.visible).toBe(true);

    // 推进至完全亮起
    for (let i = 0; i < 120; i++) {
      light.update(-WALL_COL_SPACING, 0, 0.62, 0, 1, 0.016, false);
    }
    expect(light.currentGain).toBeCloseTo(1, 3);

    // 切换到右下角另一格：首帧处于中间过渡，不会瞬移
    const targetX = WALL_COL_SPACING;
    const targetY = -WALL_ROW_SPACING;
    const midMoving = light.update(targetX, targetY, 0.62, 0, 1, 0.05, false);
    expect(midMoving).toBe(true);
    expect(light.worldX).toBeGreaterThan(-WALL_COL_SPACING);
    expect(light.worldX).toBeLessThan(targetX);
    expect(light.worldY).toBeLessThan(0);
    expect(light.worldY).toBeGreaterThan(targetY);

    // 足够步数后精确落定，isSettled 可恢复复用帧
    let moving = true;
    for (let i = 0; i < 180; i++) {
      moving = light.update(targetX, targetY, 0.62, 0, 1, 0.016, false);
    }
    expect(moving).toBe(false);
    expect(light.worldX).toBeCloseTo(targetX, 3);
    expect(light.worldY).toBeCloseTo(targetY, 3);

    light.dispose();
  });

  test('滚动档案墙时灯光与选中卡锁步移动，减弱动效模式瞬间同步', () => {
    const light = new ArchiveWallLight();
    const cardLocalY = -WALL_ROW_SPACING;

    light.update(0, cardLocalY + 2.5, 0.62, 2.5, 1, 0.016, true);
    expect(light.worldY).toBeCloseTo(cardLocalY + 2.5, 4);
    expect(light.currentGain).toBeCloseTo(1, 4);

    // 墙面向上滚动 4.0 世界单位：灯光应立刻随墙体同步，无滞后拖拽
    const moving = light.update(0, cardLocalY + 6.5, 0.62, 6.5, 1, 0.016, false);
    expect(moving).toBe(false);
    expect(light.worldY).toBeCloseTo(cardLocalY + 6.5, 4);

    // 减弱动效切档应单帧瞬时落位
    const instantMoving = light.update(
      WALL_COL_SPACING,
      -2 * WALL_ROW_SPACING + 6.5,
      0.62,
      6.5,
      1,
      0.016,
      true,
    );
    expect(instantMoving).toBe(false);
    expect(light.worldX).toBeCloseTo(WALL_COL_SPACING, 4);
    expect(light.worldY).toBeCloseTo(-2 * WALL_ROW_SPACING + 6.5, 4);

    light.dispose();
  });

  test('spillFor 对左右相邻卡输出定向对称侧缘溢光、对上下相邻卡输出对称柔和溢光，远处归零', () => {
    const light = new ArchiveWallLight();
    light.update(0, 0, 0.62, 0, 1, 0.016, true);

    expect(light.focusFor(0, 0)).toBeCloseTo(1, 4);
    expect(light.focusFor(WALL_COL_SPACING, 0)).toBeLessThan(0.1);

    // 左侧邻卡：背光在其右侧 (+X)，lateral 应为正值以点亮右侧边缘
    const leftSpill = light.spillFor(-WALL_COL_SPACING, 0);
    expect(leftSpill.lateral).toBeGreaterThan(0.35);
    expect(leftSpill.neighbor).toBeGreaterThan(0.1);

    // 右侧邻卡：背光在其左侧 (-X)，lateral 应为负值以点亮左侧边缘
    const rightSpill = light.spillFor(WALL_COL_SPACING, 0);
    expect(rightSpill.lateral).toBeLessThan(-0.35);
    expect(Math.abs(rightSpill.lateral + leftSpill.lateral)).toBeLessThan(1e-5);

    // 上下相邻卡获得对称的整块背光柔和溢光
    const belowSpill = light.spillFor(0, -WALL_ROW_SPACING);
    const aboveSpill = light.spillFor(0, WALL_ROW_SPACING);
    expect(belowSpill.topRail).toBeGreaterThan(0.05);
    expect(Math.abs(belowSpill.topRail - aboveSpill.topRail)).toBeLessThan(1e-5);
    expect(Math.abs(belowSpill.neighbor - aboveSpill.neighbor)).toBeLessThan(1e-5);

    // 远处卡不受溢光影响
    const farSpill = light.spillFor(3 * WALL_COL_SPACING, -3 * WALL_ROW_SPACING);
    expect(farSpill.direct).toBe(0);
    expect(farSpill.neighbor).toBe(0);
    expect(farSpill.lateral).toBe(0);
    expect(farSpill.topRail).toBe(0);

    // hide 后完全关闭并重置（含子网格可见性，避免 scene.traverse 遍历隐藏的 ShaderMaterial）
    light.hide();
    expect(light.group.visible).toBe(false);
    expect(light.panelMesh.visible).toBe(false);
    expect(light.currentGain).toBe(0);
    expect(light.spillFor(-WALL_COL_SPACING, 0).lateral).toBe(0);

    light.dispose();
  });

  test('背板静止时复用帧，亮度、交点或末排边界变化时重绘', () => {
    const scene = new THREE.Scene();
    const light = new ArchiveWallLight();
    light.update(0, 0, 0.62, 0, 0.5, 0.016, true);
    scene.add(light.group);

    const camera = new THREE.PerspectiveCamera(16, 16 / 9, 0.1, 100);
    camera.position.set(0, 0, 30);
    camera.lookAt(0, 0, 0);
    const fog = new THREE.Fog('#f3eee8', 10, 80);
    const spot = new THREE.SpotLight('#ffead6', 205);
    const fill = new THREE.DirectionalLight('#ffead8', 0.14);
    const sky = new THREE.HemisphereLight('#fff3e8', '#b88b68', 0.28);
    const area = new THREE.RectAreaLight('#ffba60', 24, 5, 0.34);
    const renderMock = vi.fn();
    const renderer = {
      info: { reset: vi.fn() },
      shadowMap: { enabled: false, needsUpdate: false },
      render: renderMock,
    } as unknown as THREE.WebGLRenderer;
    const composer = { render: renderMock } as unknown as EffectComposer;
    const renderState = new RenderState();
    const shadowState = new RenderState();

    const makeInput = () => ({
      scene,
      camera,
      renderer,
      composer,
      superPerformance: true,
      fog,
      studioSkyLight: sky,
      overviewTrackOffset: { value: new THREE.Vector2() },
      overviewSlotLightGain: { value: 1 },
      overviewSelectedSlotProximity: { value: 1 },
      overviewAreaLight: area,
      overviewSlotLightsUniform: { value: [] },
      overviewBadgeUniform: { value: undefined },
      overviewBadgeHeightFraction: { value: 1 },
      overviewBadgeHeadingEdge: { value: 0 },
      hoverBadgeInstance: { value: -1 },
      hoverBadgeUniform: { value: undefined },
      light: spot,
      fillLight: fill,
      bokehEnabled: false,
      bokehFocus: 30,
      bokehAperture: 0,
      introElapsed: -1,
      rearrangeElapsed: -1,
      rearrangeReleaseAge: -1,
      slotLightAttribute: undefined,
      neighborLightAttribute: undefined,
      lateralLightAttribute: undefined,
      topRailLightAttribute: undefined,
      renderState,
      shadowState,
      shadowStale: false,
      shadowTick: 0,
      matricesChanged: false,
      throttleShadow: false,
    });

    // 首帧渲染成功且不抛 TypeError
    const first = executeSceneRenderPass(makeInput());
    expect(first.rendered).toBe(true);
    // 状态不变时应正确复用
    const reused = executeSceneRenderPass(makeInput());
    expect(reused.rendered).toBe(false);
    // 背板位姿不变时也需要跟踪着色器参数。
    light.update(0, 0, 0.62, 0, 1.0, 0.016, true);
    const updated = executeSceneRenderPass(makeInput());
    expect(updated.rendered).toBe(true);
    light.update(0, 0, 0.62, 0, 1, 0.016, true, 5, 22);
    expect(executeSceneRenderPass(makeInput()).rendered).toBe(true);
    light.update(WALL_COL_SPACING, 0, 0.62, 0, 1, 0.016, true, 5, 22);
    expect(executeSceneRenderPass(makeInput()).rendered).toBe(true);
    light.update(WALL_COL_SPACING, 0, 0.62, 0, 1, 0.016, true, 5, 23);
    expect(executeSceneRenderPass(makeInput()).rendered).toBe(true);

    light.dispose();
  });
});
