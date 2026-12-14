import * as THREE from 'three';
import type { DeferredDispose } from './lifecycle';
import type { ArchiveSceneRuntime } from './runtime-types';

// 直接进墙时常规首帧只有实例批次。用现有离屏缓冲走一次主卡的真实阴影与透射通道，
// 补齐 compileAsync 不覆盖的内部深度材质，同时让背面变体在临时材质释放前被主卡持有。
export function warmWallDetail(scene: ArchiveSceneRuntime) {
  const { renderer, model, camera, composer } = scene;
  const target = renderer.getRenderTarget();
  const face = renderer.getActiveCubeFace();
  const mip = renderer.getActiveMipmapLevel();
  const position = model.position.clone();
  const visible = model.visible;
  const shadow = renderer.shadowMap.needsUpdate;
  try {
    model.visible = true;
    model.position.set(0, 0, 0);
    renderer.setRenderTarget(composer.readBuffer);
    renderer.shadowMap.needsUpdate = true;
    renderer.render(scene.scene, camera);
  } finally {
    model.position.copy(position);
    model.visible = visible;
    model.updateMatrixWorld(true);
    renderer.setRenderTarget(target, face, mip);
    renderer.shadowMap.needsUpdate = shadow;
    scene.shadowState.invalidate();
    scene.renderState.invalidate();
  }
}

/**
 * 为 DoubleSide 且开启 transmission 的网格构建临时 BackSide 预热组：
 * Three.js 透射通道会对双面透射材质额外编译 FLIP_SIDED 变体，
 * 提前并入 compileAsync 可避免首帧同步编译阻塞主线程。
 */
export function createBackSideTransmissionPrewarm(root: THREE.Object3D) {
  const group = new THREE.Group();
  group.name = 'archive-backside-transmission-prewarm';
  group.visible = false;
  const clonedMaterials: THREE.Material[] = [];

  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const source = child.material;
    if (
      !(source instanceof THREE.MeshPhysicalMaterial) ||
      source.side !== THREE.DoubleSide ||
      source.transmission <= 0
    ) {
      return;
    }
    const backMat = source.clone();
    backMat.onBeforeCompile = source.onBeforeCompile;
    backMat.customProgramCacheKey = source.customProgramCacheKey.bind(source);
    backMat.side = THREE.BackSide;
    backMat.needsUpdate = true;
    clonedMaterials.push(backMat);
    const mesh = new THREE.Mesh(child.geometry, backMat);
    mesh.renderOrder = child.renderOrder;
    mesh.receiveShadow = child.receiveShadow;
    group.add(mesh);
  });

  return {
    group,
    hasMeshes: clonedMaterials.length > 0,
    dispose() {
      group.removeFromParent();
      group.clear();
      for (const mat of clonedMaterials) mat.dispose();
      clonedMaterials.length = 0;
    },
  };
}

/**
 * 包住官方 compileAsync：先取得 Promise 并立刻恢复 render target，
 * 再由 DeferredDispose 保证 dispose 不会在轮询完成前释放 materials。
 */
export async function compileSceneAsync(
  renderer: THREE.WebGLRenderer,
  prewarm: THREE.Object3D,
  camera: THREE.Camera,
  scene: THREE.Scene,
  readBuffer: THREE.WebGLRenderTarget,
  lifecycle: DeferredDispose,
) {
  lifecycle.beginCompile();
  try {
    const previousTarget = renderer.getRenderTarget();
    const previousCubeFace = renderer.getActiveCubeFace();
    const previousMipmapLevel = renderer.getActiveMipmapLevel();
    let ready: Promise<THREE.Object3D>;
    try {
      renderer.setRenderTarget(readBuffer);
      ready = renderer.compileAsync(prewarm, camera, scene);
    } finally {
      renderer.setRenderTarget(previousTarget, previousCubeFace, previousMipmapLevel);
    }
    return await ready;
  } finally {
    lifecycle.endCompile();
  }
}
