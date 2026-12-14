import * as THREE from 'three';
import { surfaceRole } from '../archive-surfaces';
import { MAX_WALL_FACE_SLOTS, type WallFaceBindItem } from '../archive-wall-faces';
import { InstanceUpdates } from '../instance-updates';
import { compileSceneAsync } from './compile-prewarm';
import type { ArchiveSceneRuntime } from './runtime-types';

// 普通卡和选中卡在墙上共用同一个批次。只为每个 GLB 零件提交一次绘制，
// 直接借用主模型几何体，卡面信息由各自的透明印刷层提供。
export class WallModel {
  readonly parts: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  readonly transforms: InstanceUpdates;
  prewarmPromise: Promise<void> | null = null;
  prewarmed = false;

  constructor(scene: ArchiveSceneRuntime, capacity: number) {
    const template = new THREE.Group();
    for (const source of scene.model.children) {
      if (!(source instanceof THREE.Mesh) || !source.userData.surface) continue;
      const part = new THREE.Mesh(source.geometry, source.material);
      part.userData.surface = source.userData.surface;
      part.renderOrder = source.renderOrder;
      part.receiveShadow = source.receiveShadow;
      template.add(part);
    }
    scene.appearance.prepare(template);
    scene.appearance.apply(template, 1);
    scene.appearance.setClarity(template, 0);
    // 不把主卡的文字纹理绑定到整面墙。所有卡匣采用同一正面保护值，避免阵列侧光染褐。
    scene.applyOverviewUnderlight(template, 'neighbor');
    scene.setGroupSlotLight(template, 1, 0, 0, 0);
    const matrix = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16).setUsage(
      THREE.DynamicDrawUsage,
    );
    this.transforms = new InstanceUpdates(matrix);
    for (const part of template.children) {
      if (!(part instanceof THREE.Mesh)) continue;
      const mat = part.material as THREE.MeshPhysicalMaterial;
      const role = surfaceRole(String(part.userData.surface ?? ''));
      // 档案墙批次始终正面朝向镜头（旋转只发生在独立主卡详情），与阵列一致强制 FrontSide；
      // 同时关闭平铺 36 张墙卡的二次全场景 transmission 折射通道与逐帧 mipmap 生成（主卡详情保留完整透射），
      // 避免满屏折射吃满 GPU 导致帧率跌破 42 FPS 触发分辨率降级。
      if (mat.side === THREE.DoubleSide) {
        mat.side = THREE.FrontSide;
        mat.needsUpdate = true;
      }
      if (mat.transmission > 0) {
        mat.transmission = 0;
        mat.thickness = 0;
        mat.transparent = true;
        mat.opacity = role === 'glass' ? 0.58 : role === 'acrylic' ? 0.42 : 0.82;
        mat.depthWrite = false;
        mat.needsUpdate = true;
      }
      const batch = new THREE.InstancedMesh(part.geometry, mat, 0);
      batch.instanceMatrix = matrix;
      batch.receiveShadow = part.receiveShadow;
      batch.renderOrder = part.renderOrder;
      batch.frustumCulled = false;
      this.parts.push(batch);
      scene.wallFaces.group.add(batch);
    }
  }

  commit(count: number) {
    const changed = this.parts[0]?.count !== count;
    for (const part of this.parts) part.count = count;
    return this.transforms.commit() || changed;
  }

  dispose() {
    for (const part of this.parts) {
      part.removeFromParent();
      part.dispose();
      part.material.dispose();
    }
    this.parts.length = 0;
    this.prewarmPromise = null;
    this.prewarmed = false;
  }
}

export function ensureWallModel(scene: ArchiveSceneRuntime): WallModel {
  return (scene.wallFaces.model ??= new WallModel(scene, MAX_WALL_FACE_SLOTS));
}

/**
 * 使用 KHR_parallel_shader_compile 异步预热档案墙实例批次着色器，
 * 避免首次渲染档案墙时在主线程同步编译 10+ 份物理材质程序导致数秒卡死。
 */
export function prewarmWallModel(scene: ArchiveSceneRuntime): Promise<void> {
  if (scene.softwareWebGL || scene.disposed || !scene.model.children.length) {
    return Promise.resolve();
  }
  const model = ensureWallModel(scene);
  if (model.prewarmed) return Promise.resolve();
  if (model.prewarmPromise) return model.prewarmPromise;

  const task = (async () => {
    try {
      scene.scene.updateMatrixWorld(true);
      await compileSceneAsync(
        scene.renderer,
        scene.wallFaces.group,
        scene.camera,
        scene.scene,
        scene.composer.readBuffer,
        scene.deferredDispose,
      );
      model.prewarmed = true;
    } catch (error) {
      if (!scene.disposed) {
        console.warn('[archive] wall model async compile prewarm failed', error);
      }
    } finally {
      model.prewarmPromise = null;
    }
  })();

  model.prewarmPromise = task;
  return task;
}

/**
 * 在加载幕后按每帧 4 张预算分片预绘首批可见档案墙卡面，
 * 避免直接进墙或切入档案墙首帧集中合成 20+ 张三层画布造成主线程卡顿。
 */
export async function prewarmWallFaces(scene: ArchiveSceneRuntime, paintsPerSlice = 4) {
  const count = scene.data.records.length;
  if (scene.disposed || count <= 0) return;
  const w = Math.max(1, scene.container.clientWidth);
  const h = Math.max(1, scene.container.clientHeight);
  const pose = scene.wall.syncBounds(w, h, count);
  const placements = scene.wall.computePlacements(count, scene.selectedIndex);
  const visible = placements.filter((p) => p.visible);
  if (visible.length > MAX_WALL_FACE_SLOTS) {
    visible.sort((a, b) => Math.abs(a.y - pose.aim.y) - Math.abs(b.y - pose.aim.y));
    visible.length = MAX_WALL_FACE_SLOTS;
  }
  const faceItems: WallFaceBindItem[] = visible.map((p) => {
    const record = scene.data.records[p.index];
    const photo = scene.cardPhotos.get(p.index);
    const thumbnail = photo
      ? scene.wallFaces.thumbnails.get(p.index, photo, () => {
          if (!scene.disposed && scene.wall.isWallLayout) scene.renderState.invalidate();
        })
      : null;
    return {
      index: p.index,
      record,
      logo: scene.getModelProviderLogo(record?.en ?? ''),
      overrideStats: scene.cardStatsOverrides.get(p.index),
      photo: thumbnail === undefined ? null : photo,
      thumbnail: thumbnail ?? undefined,
      x: p.x,
      y: p.y,
      z: p.z,
      pitch: p.pitch,
      glassFrontZ: scene.glassFrontZ,
      opacity: p.opacity,
    };
  });
  if (!faceItems.length) return;

  for (let slice = 0; slice < 12 && !scene.disposed; slice++) {
    const pending = scene.wallFaces.sync(faceItems, paintsPerSlice);
    if (scene.wall.mode !== 'wall') scene.wallFaces.hideAll();
    if (!pending) break;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  if (!scene.disposed && scene.wall.mode !== 'wall') {
    scene.wallFaces.hideAll();
  }
}
