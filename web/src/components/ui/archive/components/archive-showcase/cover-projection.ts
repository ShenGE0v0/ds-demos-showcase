import { Matrix4 } from 'three';
import {
  COVER_CANVAS_W,
  COVER_CANVAS_H,
  COVER_PAD,
  COVER_W,
  COVER_H,
} from '../../detail-card-surface-model';

export const frameWidth = 1280;
export const frameHeight = Math.round(
  (frameWidth * (COVER_CANVAS_H - 2 * COVER_PAD)) / (COVER_CANVAS_W - 2 * COVER_PAD),
);
const w = COVER_W * (1 - (2 * COVER_PAD) / COVER_CANVAS_W);
const h = COVER_H * (1 - (2 * COVER_PAD) / COVER_CANVAS_H);
const local = new Matrix4()
  .makeScale(w / frameWidth, -h / frameHeight, 1)
  .setPosition(-w / 2, h / 2, 0);

// 将封面内框投影到舞台本地坐标，保留齐次分量，让浏览器按相同透视反算点击坐标。
export function projectCover(
  out: Matrix4,
  width: number,
  height: number,
  projection: Matrix4,
  view: Matrix4,
  world: Matrix4,
) {
  out
    .set(width / 2, 0, 0, width / 2, 0, -height / 2, 0, height / 2, 0, 0, 1, 0, 0, 0, 0, 1)
    .multiply(projection)
    .multiply(view)
    .multiply(world)
    .multiply(local);
  const e = out.elements;
  if (e[15] <= 0) return false;
  out.multiplyScalar(1 / e[15]);
  e[2] = e[6] = e[8] = e[9] = e[11] = e[14] = 0;
  e[10] = 1;
  return out.determinant() > 0;
}
