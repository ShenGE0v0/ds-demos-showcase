import type { WallSlotPlacement } from '../archive-wall';
import { MAX_WALL_FACE_SLOTS, type WallFaceBindItem } from '../archive-wall-faces';
import type { ArchiveSceneRuntime } from './runtime-types';
import { ensureWallModel } from './wall-model';

export function writeWallInstances(
  scene: ArchiveSceneRuntime,
  centerY: number,
  precomputed?: WallSlotPlacement[],
  separateSelected = true,
) {
  const placements =
    precomputed ?? scene.wall.computePlacements(scene.data.records.length, scene.selectedIndex);
  const model = ensureWallModel(scene);
  scene.drawnWallIndices.length = 0;
  const faceItems: WallFaceBindItem[] = [];

  const visible = placements.filter(
    (p) => p.visible && (!separateSelected || p.index !== scene.selectedIndex),
  );
  if (visible.length > MAX_WALL_FACE_SLOTS) {
    visible.sort((a, b) => Math.abs(a.y - centerY) - Math.abs(b.y - centerY));
    visible.length = MAX_WALL_FACE_SLOTS;
  }
  for (const p of visible) {
    const record = scene.data.records[p.index];
    const cover = scene.data.resolveRecordCover(record, p.index);
    if (cover && !scene.cardPhotoSrc.has(p.index)) {
      scene.loadCardPhoto(cover, p.index, false);
    }
    const i = scene.drawnWallIndices.length;
    scene.drawnWallIndices.push(p.index);

    scene.dummy.position.set(p.x, p.y, p.z);
    scene.dummy.rotation.set(p.pitch, 0, 0);
    scene.dummy.scale.set(1, 1, 1);
    scene.dummy.updateMatrix();
    scene.shadowCoverage?.add(scene.dummy.matrix);

    model.transforms.set(i * 16, scene.dummy.matrix.elements);

    const photo = scene.cardPhotos.get(p.index);
    if (!photo) scene.wallFaces.thumbnails.delete(p.index);
    const thumbnail = photo
      ? scene.wallFaces.thumbnails.get(p.index, photo, () => {
          if (!scene.disposed && scene.wall.isWallLayout) scene.renderState.invalidate();
        })
      : null;
    faceItems.push({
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
    });
  }

  // 字形首次栅格化和大封面缩放开销不固定，在转场动画与快速滚动期间进一步压紧单帧预算，消除偶发长帧。
  const wallState = scene.wall as { layoutTime?: number | null; scrollVelocity?: number } | undefined;
  const busy =
    (wallState?.layoutTime ?? null) !== null || Math.abs(wallState?.scrollVelocity ?? 0) > 1;
  const maxPaints = busy ? 2 : 3;
  const paintBudgetMs = busy ? 1.6 : 2.0;
  const hasPendingPaints = scene.wallFaces.sync(faceItems, maxPaints, paintBudgetMs);
  if (model.commit(faceItems.length) || hasPendingPaints) scene.renderState.invalidate();
}
