import { describe, expect, it } from 'vitest';
import {
  DETAIL_DOM_HEIGHT,
  DETAIL_DOM_WIDTH,
  computeQuadHomographyMatrix3d,
  type ProjectedCorner2D,
} from './detail-card-projection';
import {
  COVER_WELL_ETCH_COLS,
  COVER_WELL_ETCH_ROWS,
  MIST_ETCH_STRATA,
  buildCoverWellEtchMaskBuckets,
} from './mist-etch-dissolve';

function applyMatrix3d(matrix3d: string, x: number, y: number): ProjectedCorner2D {
  const nums = matrix3d
    .replace(/^matrix3d\(/, '')
    .replace(/\)$/, '')
    .split(',')
    .map((v) => Number(v.trim()));
  // 列主序 4x4 矩阵
  const outX = nums[0] * x + nums[4] * y + nums[12];
  const outY = nums[1] * x + nums[5] * y + nums[13];
  const outW = nums[3] * x + nums[7] * y + nums[15];
  return { x: outX / outW, y: outY / outW };
}

describe('computeQuadHomographyMatrix3d', () => {
  it('maps all four rectangle corners onto a tilted perspective quad accurately', () => {
    const tl = { x: 210.4, y: 148.2 };
    const tr = { x: 1020.8, y: 118.6 };
    const bl = { x: 224.2, y: 632.5 };
    const br = { x: 1044.6, y: 678.9 };

    const matrix = computeQuadHomographyMatrix3d(
      DETAIL_DOM_WIDTH,
      DETAIL_DOM_HEIGHT,
      tl,
      tr,
      bl,
      br,
    );
    expect(matrix).not.toBeNull();

    const pTL = applyMatrix3d(matrix!, 0, 0);
    const pTR = applyMatrix3d(matrix!, DETAIL_DOM_WIDTH, 0);
    const pBL = applyMatrix3d(matrix!, 0, DETAIL_DOM_HEIGHT);
    const pBR = applyMatrix3d(matrix!, DETAIL_DOM_WIDTH, DETAIL_DOM_HEIGHT);

    expect(pTL.x).toBeCloseTo(tl.x, 2);
    expect(pTL.y).toBeCloseTo(tl.y, 2);
    expect(pTR.x).toBeCloseTo(tr.x, 2);
    expect(pTR.y).toBeCloseTo(tr.y, 2);
    expect(pBL.x).toBeCloseTo(bl.x, 2);
    expect(pBL.y).toBeCloseTo(bl.y, 2);
    expect(pBR.x).toBeCloseTo(br.x, 2);
    expect(pBR.y).toBeCloseTo(br.y, 2);
  });

  it('keeps the same quad when the layer is laid out at a supersampled size', () => {
    const tl = { x: 210.4, y: 148.2 };
    const tr = { x: 1020.8, y: 118.6 };
    const bl = { x: 224.2, y: 632.5 };
    const br = { x: 1044.6, y: 678.9 };

    // 图层按 2 倍布局（字号、内边距一起放大），矩阵也必须落在同一块屏幕上。
    const matrix = computeQuadHomographyMatrix3d(
      DETAIL_DOM_WIDTH * 2,
      DETAIL_DOM_HEIGHT * 2,
      tl,
      tr,
      bl,
      br,
    );
    expect(matrix).not.toBeNull();

    expect(applyMatrix3d(matrix!, 0, 0).x).toBeCloseTo(tl.x, 2);
    expect(applyMatrix3d(matrix!, DETAIL_DOM_WIDTH * 2, 0).x).toBeCloseTo(tr.x, 2);
    expect(applyMatrix3d(matrix!, 0, DETAIL_DOM_HEIGHT * 2).y).toBeCloseTo(bl.y, 2);
    expect(applyMatrix3d(matrix!, DETAIL_DOM_WIDTH * 2, DETAIL_DOM_HEIGHT * 2).y).toBeCloseTo(
      br.y,
      2,
    );

    // 倍率只改变局部尺寸，屏幕落点必须与 1 倍完全一致。
    const unit = computeQuadHomographyMatrix3d(
      DETAIL_DOM_WIDTH,
      DETAIL_DOM_HEIGHT,
      tl,
      tr,
      bl,
      br,
    )!;
    const unitCenter = applyMatrix3d(unit, DETAIL_DOM_WIDTH / 2, DETAIL_DOM_HEIGHT / 2);
    const scaledCenter = applyMatrix3d(matrix!, DETAIL_DOM_WIDTH, DETAIL_DOM_HEIGHT);
    expect(scaledCenter.x).toBeCloseTo(unitCenter.x, 2);
    expect(scaledCenter.y).toBeCloseTo(unitCenter.y, 2);
  });

  it('rejects back-facing or degenerate quads', () => {
    // 左右翻转（背面朝向）
    expect(
      computeQuadHomographyMatrix3d(
        DETAIL_DOM_WIDTH,
        DETAIL_DOM_HEIGHT,
        { x: 900, y: 100 },
        { x: 100, y: 100 },
        { x: 900, y: 500 },
        { x: 100, y: 500 },
      ),
    ).toBeNull();

    // 退化共线四点
    expect(
      computeQuadHomographyMatrix3d(
        DETAIL_DOM_WIDTH,
        DETAIL_DOM_HEIGHT,
        { x: 100, y: 100 },
        { x: 200, y: 100 },
        { x: 100, y: 100 },
        { x: 200, y: 100 },
      ),
    ).toBeNull();
  });
});

describe('buildCoverWellEtchMaskBuckets', () => {
  it('produces 8 deterministic non-empty strata covering all 28x16 cells', () => {
    const first = buildCoverWellEtchMaskBuckets();
    const second = buildCoverWellEtchMaskBuckets();

    expect(first).toHaveLength(MIST_ETCH_STRATA);
    expect(first).toEqual(second);

    let totalCells = 0;
    for (const bucket of first) {
      expect(bucket.length).toBeGreaterThan(0);
      totalCells += (bucket.match(/M/g) ?? []).length;
    }
    expect(totalCells).toBe(COVER_WELL_ETCH_COLS * COVER_WELL_ETCH_ROWS);
  });
});
