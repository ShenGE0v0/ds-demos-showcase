import * as THREE from 'three';
import { describe, expect, test, vi } from 'vitest';
import {
  ArchiveWallController,
  BUILD_START,
  LAYOUT_DURATION,
  PAGE_RETRACT_DURATION,
  WALL_BRICK_DROP_DEPTH,
  WALL_RETRACT_DURATION,
  WALL_SELECTED_PULL_Z,
  WAVE_RETRACT_DURATION,
  WAVE_RISE_DURATION,
  brickDropEase,
  dampedBounceRise,
  stepWallGridIndex,
  wallColumnsForViewport,
} from './archive-wall';
import { FOLLOW_END } from './archive-wall-camera';
import { MAX_WALL_FACE_SLOTS, WallFacePool } from './archive-wall-faces';
import { writeWallInstances } from './scene-runtime/wall-instances';
import type { ArchiveSceneRuntime } from './scene-runtime/runtime-types';

describe('archive-wall pure helpers', () => {
  test('wallColumnsForViewport 自适应竖屏 2 列、桌面 4 列、超宽 5 列', () => {
    expect(wallColumnsForViewport(390, 844)).toBe(2);
    expect(wallColumnsForViewport(768, 1024)).toBe(2);
    expect(wallColumnsForViewport(1280, 800)).toBe(4);
    expect(wallColumnsForViewport(1440, 900)).toBe(4);
    expect(wallColumnsForViewport(1920, 1080)).toBe(5);
    expect(wallColumnsForViewport(1600, 900)).toBe(5);
  });

  test('dampedBounceRise 起点为 0、中段轻微过冲回弹、终点精确落 1', () => {
    expect(dampedBounceRise(0)).toBe(0);
    expect(dampedBounceRise(1)).toBe(1);
    let peak = 0;
    for (let i = 1; i < 100; i++) {
      peak = Math.max(peak, dampedBounceRise(i / 100));
    }
    expect(peak).toBeGreaterThan(1.01);
    expect(peak).toBeLessThan(1.1);
  });

  test('brickDropEase 单调收敛到 [0, 1]', () => {
    expect(brickDropEase(0)).toBe(0);
    expect(brickDropEase(1)).toBe(1);
    expect(brickDropEase(0.5)).toBeGreaterThan(0);
    expect(brickDropEase(0.5)).toBeLessThan(1);
  });

  test('stepWallGridIndex 支持二维网格上下左右步进与边界钳制', () => {
    // 10 张卡，4 列：
    // 0 1 2 3
    // 4 5 6 7
    // 8 9
    expect(stepWallGridIndex(0, 10, 4, 'lane', 1)).toBe(1);
    expect(stepWallGridIndex(0, 10, 4, 'lane', -1)).toBe(0);
    expect(stepWallGridIndex(1, 10, 4, 'row', 1)).toBe(5);
    expect(stepWallGridIndex(5, 10, 4, 'row', -1)).toBe(1);
    expect(stepWallGridIndex(6, 10, 4, 'row', 1)).toBe(9);
    expect(stepWallGridIndex(9, 10, 4, 'lane', 1)).toBe(9);
  });
});

describe('ArchiveWallController 状态机与砌墙节奏', () => {
  const sampleCam = {
    position: new THREE.Vector3(10, 9, 14),
    aim: new THREE.Vector3(0, 0, 0),
    fov: 18,
  };

  test('波浪 → 档案墙 → 波浪完整转场阶段与可中断恢复', () => {
    const ctrl = new ArchiveWallController();
    const pose = ctrl.syncBounds(1440, 900, 16);
    expect(ctrl.cols).toBe(4);
    expect(ctrl.phase).toBe('wave');

    expect(ctrl.setMode('wall', true, sampleCam)).toBe(true);
    expect(ctrl.phase).toBe('retracting-wave');
    expect(ctrl.isWaveTransition).toBe(true);
    expect(ctrl.isWallLayout).toBe(false);

    // 推进到波浪收起完成，进入砌墙逐格升起
    ctrl.step(WAVE_RETRACT_DURATION + 0.02, 16, pose, true);
    expect(ctrl.phase).toBe('rising-wall');
    expect(ctrl.isWallLayout).toBe(true);

    // 砌墙阶段：底行比顶行更早开始升起
    ctrl.step(0.12, 16, pose, true);
    const midPlacements = ctrl.computePlacements(16, 1);
    expect(midPlacements[1].rise).toBe(1);
    const visibleRows = Array.from(new Set(midPlacements.map((p) => p.row))).sort((a, b) => a - b);
    const topRowFirst = midPlacements.find((p) => p.row === visibleRows[0] && p.col === 0)!;
    const bottomRowFirst = midPlacements.find(
      (p) => p.row === visibleRows[visibleRows.length - 1] && p.col === 0,
    )!;
    expect(bottomRowFirst.rise).toBeGreaterThan(topRowFirst.rise);

    // 推进至整墙升起完毕
    for (let i = 0; i < 40; i++) {
      ctrl.step(0.05, 16, pose, true);
    }
    expect(ctrl.phase).toBe('wall');
    expect(ctrl.isWallInteractive).toBe(true);

    const settled = ctrl.computePlacements(16, 2);
    const selected = settled.find((p) => p.index === 2)!;
    const other = settled.find((p) => p.index === 3)!;
    expect(selected.z).toBeCloseTo(WALL_SELECTED_PULL_Z, 2);
    expect(other.z).toBeCloseTo(0, 2);
    expect(selected.y).toBeGreaterThan(-WALL_BRICK_DROP_DEPTH);

    // 切回波浪：retracting-wall -> rising-wave -> wave
    expect(ctrl.setMode('wave', true, sampleCam)).toBe(true);
    expect(ctrl.phase).toBe('retracting-wall');
    ctrl.step(WALL_RETRACT_DURATION + 0.02, 16, pose, true);
    expect(ctrl.phase).toBe('rising-wave');
    expect(ctrl.isWallLayout).toBe(false);
    ctrl.step(WAVE_RISE_DURATION + 0.02, 16, pose, true);
    expect(ctrl.phase).toBe('wave');
    expect(ctrl.isWaveTransition).toBe(false);
  });

  test.each([
    [1440, 900],
    [390, 844],
    [1920, 850],
  ])('居中跟随时仅主卡可见，拉远后其他卡匣入场，反向沿原轨迹 %i × %i', (width, height) => {
    const ctrl = new ArchiveWallController();
    const pose = ctrl.syncBounds(width, height, 50);
    ctrl.setMode('wall', true, sampleCam);
    const step = (dt: number) => ctrl.step(dt, 50, pose, true);
    const holdTime = FOLLOW_END - 0.16;
    const buildProbeDelta = BUILD_START + 0.24 - holdTime;
    step(holdTime);
    const before = ctrl.computePlacements(50, 0);
    expect(ctrl.isWaveTransition).toBe(true);
    expect(before[0].visible).toBe(true);
    expect(before.filter((p) => p.visible).map((p) => p.index)).toEqual([0]);
    const blend = ctrl.cameraWallBlend;
    step(buildProbeDelta);
    expect(ctrl.computePlacements(50, 0).some((p) => p.index !== 0 && p.visible)).toBe(true);
    ctrl.setMode('wave', true, sampleCam);
    step(buildProbeDelta);
    expect(ctrl.cameraWallBlend).toBeCloseTo(blend, 6);
    ctrl.computePlacements(50, 0).forEach((p, i) => expect(p.y).toBeCloseTo(before[i].y, 6));
    ctrl.setMode('wall', true, sampleCam);
    step(LAYOUT_DURATION - holdTime + 0.01);
    expect(ctrl.phase).toBe('wall');
    ctrl.setMode('wave', true, sampleCam);
    step(LAYOUT_DURATION + 0.01);
    expect(ctrl.phase).toBe('wave');
  });

  test('拉远末段出现向右上方传播的卡匣波浪，具备可见过冲回弹与惯性俯仰，结束时全部回正', () => {
    const ctrl = new ArchiveWallController();
    const pose = ctrl.syncBounds(1440, 900, 20);
    ctrl.setMode('wall', true, sampleCam);
    // 探测砌墙爬升中段：底行左列先起且后仰，传播至右上角
    ctrl.step(BUILD_START + 0.34, 20, pose, true);
    const cards = ctrl.computePlacements(20, 0);
    expect(cards[0].pitch).toBe(0);
    expect(cards[8].rise).toBeGreaterThan(cards[9].rise);
    expect(cards[8].rise).toBeGreaterThan(cards[4].rise);
    expect(cards[8].pitch).toBeLessThan(0);

    // 继续采样确认存在真实可见的过冲回弹（超过最终落位高度）
    let maxCard8Y = -Infinity;
    for (let i = 0; i < 40; i++) {
      ctrl.step(0.03, 20, pose, true);
      const p = ctrl.computePlacements(20, 0).find((c) => c.index === 8);
      if (p) maxCard8Y = Math.max(maxCard8Y, p.y);
    }
    ctrl.step(1, 20, pose, true);
    const settled = ctrl.computePlacements(20, 0);
    const settled8 = settled.find((c) => c.index === 8)!;
    expect(maxCard8Y).toBeGreaterThan(settled8.y + 0.08);
    expect(settled.every((p) => p.pitch === 0)).toBe(true);
  });

  test('从完整档案墙回收时卡匣严格单调重力下沉（绝不先上弹），且滑出视口下沿后才消失', () => {
    const ctrl = new ArchiveWallController();
    const pose = ctrl.syncBounds(1440, 900, 20);
    ctrl.setMode('wall', false, sampleCam);
    ctrl.step(0.016, 20, pose, true);
    const initial = ctrl.computePlacements(20, 0);
    const initialByIdx = new Map(initial.map((p) => [p.index, p.y]));
    const viewBottom = pose.aim.y - pose.visibleHeight / 2;

    expect(ctrl.setMode('wave', true, sampleCam)).toBe(true);
    expect(ctrl.retractCurve).toBe(true);

    const prevY = new Map(initialByIdx);
    const lastVisibleY = new Map<number, number>();
    for (let i = 0; i < 80; i++) {
      ctrl.step(0.02, 20, pose, true);
      const cur = ctrl.computePlacements(20, 0);
      for (const p of cur) {
        if (p.index === 0 || !p.visible) continue;
        // 严禁先向上跳出原槽位，必须单调下沉
        expect(p.y).toBeLessThanOrEqual((prevY.get(p.index) ?? p.y) + 1e-6);
        prevY.set(p.index, p.y);
        lastVisibleY.set(p.index, p.y);
      }
    }
    // 第 0 行非选中卡匣消失前的最后一帧顶部已落至视口下沿附近，不会在半空凭空闪没
    const row0LastY = lastVisibleY.get(1)!;
    expect(row0LastY + 3.7066).toBeLessThan(viewBottom + 2.2);

    // 阵列涌起采用由中心向外荡开的空间相位波（非整块平板同步升降）
    ctrl.setMode('wall', false, sampleCam);
    ctrl.setMode('wave', true, sampleCam);
    ctrl.step(LAYOUT_DURATION - 1.1, 20, pose, true);
    const centerWave = ctrl.waveCellState(12, 2, 12, 2);
    const outerWave = ctrl.waveCellState(20, 6, 12, 2);
    expect(centerWave.terrace).toBeGreaterThan(outerWave.terrace);
    expect(centerWave.sink).toBeGreaterThan(outerWave.sink);
  });

  test('布局按实际帧间隔前进，不受弹簧模拟 50 ms 步长限制', () => {
    const ctrl = new ArchiveWallController();
    const pose = ctrl.syncBounds(1280, 720, 50);
    ctrl.setMode('wall', true, sampleCam);
    for (let i = 0; i < Math.ceil(LAYOUT_DURATION * 10); i++) ctrl.step(0.05, 50, pose, true, 0.1);
    expect(ctrl.phase).toBe('wall');
    ctrl.setMode('wave', true, sampleCam);
    ctrl.step(0.05, 50, pose, false, 0.1);
    expect(ctrl.phase).toBe('wave');
  });

  test('减弱动效时一步切至目标态，不走耗时转场', () => {
    const ctrl = new ArchiveWallController();
    ctrl.setMode('wall', false, sampleCam);
    expect(ctrl.phase).toBe('wall');
    expect(ctrl.selectedPull).toBe(1);

    ctrl.setMode('wave', false, sampleCam);
    expect(ctrl.phase).toBe('wave');
    expect(ctrl.selectedPull).toBe(0);
  });

  test('翻页换墙先收回再回调替换数据并重新砌起', () => {
    const ctrl = new ArchiveWallController();
    const pose = ctrl.syncBounds(1440, 900, 12);
    ctrl.setMode('wall', false, sampleCam);

    const onSwap = vi.fn();
    ctrl.triggerPageSwap(onSwap, true);
    expect(ctrl.phase).toBe('retracting-wall');
    expect(onSwap).not.toHaveBeenCalled();

    ctrl.step(PAGE_RETRACT_DURATION + 0.02, 12, pose, true);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(ctrl.phase).toBe('rising-wall');
  });

  test('滚动边界钳制与 ensureIndexVisible 自动滚动到选中行', () => {
    const ctrl = new ArchiveWallController();
    const pose = ctrl.syncBounds(390, 844, 30);
    expect(ctrl.cols).toBe(2);
    expect(ctrl.maxScrollY).toBeGreaterThan(0);

    ctrl.scrollByWorld(-100, true);
    expect(ctrl.scrollY).toBe(0);

    ctrl.ensureIndexVisible(25, pose, true);
    expect(ctrl.scrollY).toBeGreaterThan(0);
    expect(ctrl.scrollY).toBeLessThanOrEqual(ctrl.maxScrollY);
  });
});

describe('WallFacePool LRU 显存上限控制', () => {
  test('切换选中项复用完整模型的所有零件和矩阵，详情单独接管选中项', () => {
    const model = new THREE.Group();
    for (const name of ['REF_Glass', 'REF_CardPrint', 'REF_BackPlate', 'REF_SealTape']) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
      mesh.userData.surface = name;
      model.add(mesh);
    }
    const wallFaces = new WallFacePool();
    vi.spyOn(wallFaces, 'sync').mockImplementation(() => false);
    const scene = {
      model,
      wallFaces,
      selectedIndex: 0,
      drawnWallIndices: [],
      dummy: new THREE.Object3D(),
      appearance: { prepare: vi.fn(), apply: vi.fn(), setClarity: vi.fn() },
      applyOverviewUnderlight: vi.fn(),
      setGroupSlotLight: vi.fn(),
      data: { records: [{}, {}], resolveRecordCover: () => null },
      getModelProviderLogo: vi.fn(),
      cardStatsOverrides: new Map(),
      cardPhotos: new Map(),
      renderState: { invalidate: vi.fn() },
    } as unknown as ArchiveSceneRuntime;
    const slots = [0, 1].map((index) => ({
      index,
      visible: true,
      x: index * 5,
      y: 0,
      z: 0,
      pitch: 0,
      opacity: 1,
      col: index,
      row: 0,
      rise: 1,
      arrivalGlow: 0,
    }));
    writeWallInstances(scene, 0, slots, false);
    const parts = wallFaces.model!.parts;
    expect(parts).toHaveLength(model.children.length);
    parts.forEach((part, i) => {
      expect(part.geometry).toBe((model.children[i] as THREE.Mesh).geometry);
      expect(part.instanceMatrix).toBe(parts[0].instanceMatrix);
      expect(part.count).toBe(2);
    });
    scene.selectedIndex = 1;
    writeWallInstances(scene, 0, slots, false);
    expect(wallFaces.model!.parts).toBe(parts);
    expect(scene.drawnWallIndices).toEqual([0, 1]);
    writeWallInstances(scene, 0, slots, true);
    expect(scene.drawnWallIndices).toEqual([0]);
    expect(parts[0].count).toBe(1);
    wallFaces.dispose();
  });

  test('超出上限时复用最久未用槽位且安全释放', () => {
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    const noopCtx = {
      setTransform: vi.fn(),
      createImageData: vi.fn(() => ({ data: new Uint8ClampedArray(96 * 96 * 4) })),
      putImageData: vi.fn(),
      createPattern: vi.fn(),
      setLineDash: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      scale: vi.fn(),
      arc: vi.fn(),
      bezierCurveTo: vi.fn(),
      strokeText: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      arcTo: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn(),
      drawImage: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      measureText: vi.fn((text: string) => ({ width: text.length * 10 })),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'top',
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
    };
    HTMLCanvasElement.prototype.getContext = vi.fn(
      () => noopCtx as unknown as CanvasRenderingContext2D,
    ) as unknown as typeof HTMLCanvasElement.prototype.getContext;

    try {
      const pool = new WallFacePool();
      const items = Array.from({ length: MAX_WALL_FACE_SLOTS + 6 }, (_, i) => ({
        index: i,
        record: {
          id: `demo-${i}`,
          title: `作品 ${i}`,
          en: 'TestModel',
          department: '演示',
          category: '演示',
          date: '2026-12-13',
          clearance: 'PUBLIC',
          lead: '作者',
          abstract: '简介',
          findings: [],
          source: 'https://example.com',
        },
        photo: null,
        x: i * 5,
        y: 0,
        z: 0,
        glassFrontZ: 0.2,
        opacity: 1,
      }));
      pool.sync([{ ...items[0], pitch: -0.1 }]);
      expect(noopCtx.fillText).toHaveBeenCalledWith('描述', expect.any(Number), expect.any(Number));
      expect(noopCtx.fillText).toHaveBeenCalledWith('TestModel', 139, expect.any(Number));
      const paints = noopCtx.fillText.mock.calls.length;
      pool.sync([{ ...items[0], pitch: -0.1 }]);
      expect(noopCtx.fillText).toHaveBeenCalledTimes(paints);
      const face = pool.group.children[0];
      expect(face.rotation.x).toBeCloseTo(-0.1);
      expect(face.position.z).toBeCloseTo(1.852 * Math.sin(-0.1) + 0.212 * Math.cos(-0.1), 5);
      pool.sync(items);
      expect(face.rotation.x).toBe(0);
      expect(pool.group.children.length).toBeLessThanOrEqual(MAX_WALL_FACE_SLOTS);
      pool.hideAll();
      expect(pool.group.children.every((c) => !c.visible)).toBe(true);
      pool.dispose();
      expect(pool.group.children.length).toBe(0);
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext;
    }
  });
});
