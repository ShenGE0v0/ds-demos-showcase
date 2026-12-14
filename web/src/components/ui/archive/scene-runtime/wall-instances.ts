import type { WallSlotPlacement } from '../archive-wall';
import { MAX_WALL_FACE_SLOTS, type WallFaceBindItem } from '../archive-wall-faces';
import type { ArchiveSceneRuntime } from './runtime-types';
import { ensureWallModel } from './wall-model';

/** 交互帧每帧最多合成 4 张档案墙卡面，避免首次入墙或封面集中到达时单帧卡顿。 */
const WALL_FACE_PAINTS_PER_FRAME = 4;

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

    faceItems.push({
      index: p.index,
      record,
      logo: scene.getModelProviderLogo(record?.en ?? ''),
      overrideStats: scene.cardStatsOverrides.get(p.index),
      photo: scene.cardPhotos.get(p.index),
      x: p.x,
      y: p.y,
      z: p.z,
      pitch: p.pitch,
      glassFrontZ: scene.glassFrontZ,
      opacity: p.opacity,
    });
  }

  const hasPendingPaints = scene.wallFaces.sync(faceItems, WALL_FACE_PAINTS_PER_FRAME);
  if (model.commit(faceItems.length) || hasPendingPaints) scene.renderState.invalidate();
}
