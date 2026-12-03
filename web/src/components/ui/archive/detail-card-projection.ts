export const DETAIL_DOM_WIDTH = 560;
export const DETAIL_DOM_HEIGHT = 291;

/**
 * 图层的固定超采样倍率。
 *
 * 贴合到 3D 卡片内框后，图层在屏幕上通常比 560×291 更大（实测约 850 px 宽，即 1.5 倍）。
 * 浏览器对 3D 变换的合成层只按布局尺寸光栅化，透视放大时位图被拉伸，斜视角下近端先糊。
 * 把布局与矩阵同时放大 2 倍，等于给光栅化留出 2 倍余量；屏幕落点不变（矩阵同步补偿），
 * 文字则按放大后的字号重排，不再经过位图插值。2 倍图层约 2.6 MB，代价可接受。
 */
export const DETAIL_DOM_RENDER_SCALE = 2;

export interface ProjectedCorner2D {
  x: number;
  y: number;
}

export interface DetailCardProjectionState {
  visible: boolean;
  matrix3d: string;
  opacity: number;
  /**
   * 封面片与详情内框的微蚀融换进度（0..1）。
   * 处于 (0, 1) 时阅读层同步应用 28×16 八层对角微蚀遮罩与光学柔焦/微光；
   * 落定到 1 后立即清除遮罩与滤镜，保留原生文字锐度。
   */
  dissolveProgress?: number;
  interactive: boolean;
  /**
   * 图层的局部布局放大倍率。矩阵按 `DETAIL_DOM_WIDTH * renderScale × DETAIL_DOM_HEIGHT * renderScale`
   * 求解，图层必须把字号、内边距与自身尺寸同步放大同一倍数，两边才对得上。
   */
  renderScale: number;
}

const fmt = (n: number) => (Math.abs(n) < 1e-12 ? '0' : n.toFixed(10).replace(/\.?0+$/, ''));

/**
 * 求解从矩形 `[0..width, 0..height]` 到屏幕四边形 `[tl, tr, bl, br]` 的 2D 透视单应矩阵，
 * 返回精确贴合的 CSS `matrix3d(...)` 字符串；若背面朝向、退化或分母过零则返回 `null`。
 */
export function computeQuadHomographyMatrix3d(
  width: number,
  height: number,
  tl: ProjectedCorner2D,
  tr: ProjectedCorner2D,
  bl: ProjectedCorner2D,
  br: ProjectedCorner2D,
): string | null {
  if (width <= 0 || height <= 0) return null;
  // 检测屏幕坐标（Y 向下）下的正面绕向：TL->TR 与 TL->BL 外积必须为正
  const area2 = (tr.x - tl.x) * (bl.y - tl.y) - (tr.y - tl.y) * (bl.x - tl.x);
  if (!Number.isFinite(area2) || area2 <= 1) return null;

  const dx1 = tr.x - br.x;
  const dy1 = tr.y - br.y;
  const dx2 = bl.x - br.x;
  const dy2 = bl.y - br.y;
  const dx3 = tl.x - tr.x + br.x - bl.x;
  const dy3 = tl.y - tr.y + br.y - bl.y;
  const det = dx1 * dy2 - dx2 * dy1;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-6) return null;

  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;
  if (
    !Number.isFinite(g) ||
    !Number.isFinite(h) ||
    g + 1 <= 0.05 ||
    h + 1 <= 0.05 ||
    g + h + 1 <= 0.05
  ) {
    return null;
  }

  const a = (tr.x - tl.x + g * tr.x) / width;
  const d = (tr.y - tl.y + g * tr.y) / width;
  const gw = g / width;

  const b = (bl.x - tl.x + h * bl.x) / height;
  const e = (bl.y - tl.y + h * bl.y) / height;
  const hw = h / height;

  const c = tl.x;
  const f = tl.y;

  return `matrix3d(${fmt(a)}, ${fmt(d)}, 0, ${fmt(gw)}, ${fmt(b)}, ${fmt(e)}, 0, ${fmt(hw)}, 0, 0, 1, 0, ${fmt(c)}, ${fmt(f)}, 0, 1)`;
}
