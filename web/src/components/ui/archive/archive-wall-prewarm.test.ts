import * as THREE from 'three';
import { describe, expect, test, vi } from 'vitest';
import { CardAppearance } from './appearance';
import { ArchiveWallController, LAYOUT_DURATION, WAVE_RETRACT_DURATION } from './archive-wall';
import {
  DETAIL_HANDOFF_END,
  DETAIL_HANDOFF_START,
  RETRACT_DETAIL_HANDOFF_END,
} from './archive-wall-camera';
import { WallFacePool } from './archive-wall-faces';
import { OverviewCamera } from './overview-camera';
import { createBackSideTransmissionPrewarm } from './scene-runtime/compile-prewarm';
import { ensureWallModel } from './scene-runtime/wall-model';
import type { ArchiveSceneRuntime } from './scene-runtime/runtime-types';

describe('档案墙冷启动预热与着色器去重', () => {
  test('CardAppearance 对同分支不同零件名复用同一 customProgramCacheKey', () => {
    const appearance = new CardAppearance();
    const highFrame = new THREE.MeshPhysicalMaterial();
    const lowFrame = new THREE.MeshPhysicalMaterial();
    appearance.register('REF_FrameMint', highFrame, lowFrame);
    appearance.register('REF_FrameMintIn', highFrame, lowFrame);
    appearance.register('REF_Ruler', highFrame);
    appearance.register('REF_FrameInk', highFrame);

    const group = new THREE.Group();
    for (const name of ['REF_FrameMint', 'REF_FrameMintIn', 'REF_Ruler', 'REF_FrameInk']) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), highFrame);
      mesh.userData.surface = name;
      group.add(mesh);
    }
    appearance.prepare(group);

    const keys = group.children.map((c) =>
      ((c as THREE.Mesh).material as THREE.MeshPhysicalMaterial).customProgramCacheKey(),
    );
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).toBe(keys[3]);
    expect(keys[0]).not.toBe(keys[2]);

    appearance.dispose(group);
    appearance.disposeSources();
  });

  test('WallModel 强制双面材质降为 FrontSide 且 ensureWallModel 幂等', () => {
    const model = new THREE.Group();
    const glassMat = new THREE.MeshPhysicalMaterial({
      side: THREE.DoubleSide,
      transmission: 0.9,
    });
    const glass = new THREE.Mesh(new THREE.BoxGeometry(), glassMat);
    glass.userData.surface = 'REF_Glass';
    model.add(glass);

    const wallFaces = new WallFacePool();
    const scene = {
      model,
      wallFaces,
      appearance: {
        prepare: vi.fn((g: THREE.Group) => {
          for (const child of g.children) {
            const m = child as THREE.Mesh;
            m.material = (m.material as THREE.Material).clone();
          }
        }),
        apply: vi.fn(),
        setClarity: vi.fn(),
      },
      applyOverviewUnderlight: vi.fn(),
      setGroupSlotLight: vi.fn(),
    } as unknown as ArchiveSceneRuntime;

    const first = ensureWallModel(scene);
    const second = ensureWallModel(scene);
    expect(first).toBe(second);
    expect(first.parts).toHaveLength(1);
    const wallMat = first.parts[0].material as THREE.MeshPhysicalMaterial;
    expect(wallMat.side).toBe(THREE.FrontSide);
    expect(wallMat.transmission).toBe(0);
    expect(wallMat.transparent).toBe(true);
    // 主卡原材质保持 DoubleSide 与完整透射供 3D 详情旋转
    expect(glassMat.side).toBe(THREE.DoubleSide);
    expect(glassMat.transmission).toBe(0.9);

    wallFaces.dispose();
    glass.geometry.dispose();
    glassMat.dispose();
  });

  test('createBackSideTransmissionPrewarm 仅为双面透射网格生成 BackSide 预热副本并可安全释放', () => {
    const root = new THREE.Group();
    const doubleTrans = new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, transmission: 0.9 }),
    );
    const frontTrans = new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshPhysicalMaterial({ side: THREE.FrontSide, transmission: 0.9 }),
    );
    const opaqueDouble = new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, transmission: 0 }),
    );
    root.add(doubleTrans, frontTrans, opaqueDouble);

    const prewarm = createBackSideTransmissionPrewarm(root);
    expect(prewarm.hasMeshes).toBe(true);
    expect(prewarm.group.visible).toBe(false);
    expect(prewarm.group.children).toHaveLength(1);
    const clonedMat = (prewarm.group.children[0] as THREE.Mesh)
      .material as THREE.MeshPhysicalMaterial;
    expect(clonedMat.side).toBe(THREE.BackSide);
    expect(clonedMat.transmission).toBe(0.9);

    prewarm.dispose();
    expect(prewarm.group.children).toHaveLength(0);
    for (const m of [doubleTrans, frontTrans, opaqueDouble]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  });

  test('WallFacePool.sync 按帧预算分批绘制，未绘制槽位保持隐藏直至落画', () => {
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
      pool.prewarmSlot();
      expect(pool.group.children).toHaveLength(1);
      expect(pool.group.children[0].visible).toBe(false);

      const items = Array.from({ length: 5 }, (_, i) => ({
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

      // 第 1 帧只绘 2 张，剩余 3 张保持隐藏并返回 pending=true
      expect(pool.sync(items, 2)).toBe(true);
      expect(pool.group.children.filter((c) => c.visible)).toHaveLength(2);

      // 第 2 帧再绘 2 张，剩余 1 张仍 pending
      expect(pool.sync(items, 2)).toBe(true);
      expect(pool.group.children.filter((c) => c.visible)).toHaveLength(4);

      // 第 3 帧绘完最后 1 张，返回 pending=false
      expect(pool.sync(items, 2)).toBe(false);
      expect(pool.group.children.filter((c) => c.visible)).toHaveLength(5);

      pool.dispose();
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext;
    }
  });

  test('从 3D 详情直接切入档案墙从交接点平滑衔接相机与主卡高度，不回跳总览', () => {
    const ctrl = new ArchiveWallController();
    const pose = ctrl.syncBounds(1600, 900, 20);
    const detailPos = new THREE.Vector3(-8.4, 3.2, 16.5);
    const detailAim = new THREE.Vector3(-0.3, 2.6, -2.17);
    const detailFov = 6.556;
    const detailCardPos = new THREE.Vector3(0, 1.65, -2.17);

    const changed = ctrl.setMode(
      'wall',
      true,
      { position: detailPos, aim: detailAim, fov: detailFov },
      { position: detailPos, aim: detailAim, fov: detailFov, cardPosition: detailCardPos },
    );
    expect(changed).toBe(true);
    expect(ctrl.layoutTime).toBeCloseTo(DETAIL_HANDOFF_START, 5);
    expect(ctrl.cameraWallBlend).toBeCloseTo(0, 5);
    expect(ctrl.shot.hasDetailHandoff).toBe(true);

    // 交接首帧（t = DETAIL_HANDOFF_START）：相机位姿与主卡高度严格等于当前详情位姿，零像素跳变
    const camera = new THREE.PerspectiveCamera(detailFov, 1600 / 900, 0.1, 200);
    const aim = new THREE.Vector3();
    const overview = new OverviewCamera();
    const model = new THREE.Group();
    const bounds = new THREE.Box3(
      new THREE.Vector3(-2.5, 0, -0.05),
      new THREE.Vector3(2.5, 3.7, 0.05),
    );
    ctrl.shot.apply(
      camera,
      aim,
      overview,
      model,
      bounds,
      1600,
      900,
      pose,
      DETAIL_HANDOFF_START,
      false,
    );
    expect(camera.position.distanceTo(detailPos)).toBeLessThan(1e-4);
    expect(aim.distanceTo(detailAim)).toBeLessThan(1e-4);
    expect(camera.fov).toBeCloseTo(detailFov, 4);
    expect(ctrl.shot.blendCardY(DETAIL_HANDOFF_START, 3.2)).toBeCloseTo(detailCardPos.y, 5);

    // 交接终点（t = DETAIL_HANDOFF_END）：完全并入正常托升曲线
    expect(ctrl.shot.blendCardY(DETAIL_HANDOFF_END, 3.2)).toBeCloseTo(3.2, 5);

    // 推进至整墙落位后清除交接状态
    ctrl.step(0.05, 20, pose, true, LAYOUT_DURATION);
    expect(ctrl.phase).toBe('wall');
    expect(ctrl.shot.hasDetailHandoff).toBe(false);

    // 若中途打断切回波浪，也应清除交接状态避免反向抽回详情
    ctrl.setMode('wave', false);
    ctrl.setMode(
      'wall',
      true,
      { position: detailPos, aim: detailAim, fov: detailFov },
      { position: detailPos, aim: detailAim, fov: detailFov, cardPosition: detailCardPos },
    );
    expect(ctrl.shot.hasDetailHandoff).toBe(true);
    ctrl.setMode('wave', true);
    expect(ctrl.shot.hasDetailHandoff).toBe(false);
  });

  test('从档案墙 3D 详情直接回切波浪阵列保持特写衔接、不猛退整墙全景再推近', () => {
    const ctrl = new ArchiveWallController();
    const pose = ctrl.syncBounds(1600, 900, 20);
    ctrl.setMode('wall', false);

    const wallDetailPos = new THREE.Vector3(-9.1, 2.0, 14.8);
    const wallDetailAim = new THREE.Vector3(-10.84, 1.93, 2.47);
    const wallDetailFov = 14.5;
    const wallDetailCardPos = new THREE.Vector3(-10.84, 0.08, 2.47);

    const changed = ctrl.setMode(
      'wave',
      true,
      { position: wallDetailPos, aim: wallDetailAim, fov: wallDetailFov },
      {
        position: wallDetailPos,
        aim: wallDetailAim,
        fov: wallDetailFov,
        cardPosition: wallDetailCardPos,
      },
    );
    expect(changed).toBe(true);
    expect(ctrl.layoutTime).toBeCloseTo(LAYOUT_DURATION, 5);
    expect(ctrl.retractCurve).toBe(true);
    expect(ctrl.shot.hasRetractDetailHandoff).toBe(true);

    // 进入 rising-wave 瞬间（t = WAVE_RETRACT_DURATION）：零像素跳变衔接档案墙详情位姿
    const camera = new THREE.PerspectiveCamera(wallDetailFov, 1600 / 900, 0.1, 200);
    const aim = new THREE.Vector3();
    const overview = new OverviewCamera();
    const model = new THREE.Group();
    model.position.copy(wallDetailCardPos);
    const bounds = new THREE.Box3(
      new THREE.Vector3(-2.5, 0, -0.05),
      new THREE.Vector3(2.5, 3.7, 0.05),
    );
    ctrl.shot.apply(
      camera,
      aim,
      overview,
      model,
      bounds,
      1600,
      900,
      pose,
      WAVE_RETRACT_DURATION,
      true,
    );
    expect(camera.position.distanceTo(wallDetailPos)).toBeLessThan(1e-4);
    expect(aim.distanceTo(wallDetailAim)).toBeLessThan(1e-4);
    expect(camera.fov).toBeCloseTo(wallDetailFov, 4);

    // 主卡三维位置在交接起点等于墙内特写位姿，在交接收束点完全并入波浪槽位轨迹
    const atStart = new THREE.Vector3(0, 2.4, -2.17);
    ctrl.shot.blendRetractCardPosition(WAVE_RETRACT_DURATION, atStart);
    expect(atStart.distanceTo(wallDetailCardPos)).toBeLessThan(1e-4);

    const atEnd = new THREE.Vector3(0, 2.4, -2.17);
    ctrl.shot.blendRetractCardPosition(RETRACT_DETAIL_HANDOFF_END, atEnd);
    expect(atEnd.distanceTo(new THREE.Vector3(0, 2.4, -2.17))).toBeLessThan(1e-4);

    // 推进至波浪落位后清除反向交接状态
    ctrl.step(0.05, 20, pose, true, LAYOUT_DURATION);
    expect(ctrl.phase).toBe('wave');
    expect(ctrl.shot.hasRetractDetailHandoff).toBe(false);
  });
});
