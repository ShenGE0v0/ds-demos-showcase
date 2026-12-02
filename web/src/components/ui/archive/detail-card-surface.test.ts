import { describe, expect, it, vi } from 'vitest';
import {
  COVER_CANVAS_H,
  COVER_CANVAS_W,
  COVER_DIE_CUT_INSET,
  STICKER_COPY_BTN_RECT,
  drawDetailUnderlayCard,
  hitTestCoverFace,
  hitTestDetailFace,
  hitTestStickerFace,
  type DetailSurfaceState,
} from './detail-card-surface.ts';
import { qualityPresets, renderDimensions } from './render-quality.ts';

function createUnderlayCanvasMock(width: number, height: number) {
  const fillTexts: string[] = [];
  const setTransform = vi.fn();
  const ctx = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    setTransform,
    save() {},
    restore() {},
    fillRect() {},
    createPattern: () => null,
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    closePath() {},
    clip() {},
    fill() {},
    stroke() {},
    rect() {},
    measureText(text: string) {
      return { width: text.length * 14 } as TextMetrics;
    },
    fillText(text: string) {
      fillTexts.push(text);
    },
  } as unknown as CanvasRenderingContext2D;

  const canvas = {
    width,
    height,
    getContext: () => ctx,
  } as unknown as HTMLCanvasElement;

  return { canvas, setTransform, fillTexts };
}

const defaultSurfaceState: DetailSurfaceState = {
  hovered: null,
  drawerOpen: true,
  copied: false,
  scrollY: 0,
  interactive: true,
  selection: null,
  selectionCopied: false,
};

describe('detail card surface hit testing', () => {
  it('keeps stat hit targets above the cover target', () => {
    const rating = { x: 100, y: 100, w: 40, h: 30 };

    expect(hitTestCoverFace(120, 110, { rating })).toBe('rating');
    expect(hitTestCoverFace(500, 500, { rating })).toBe('cover');
    expect(hitTestCoverFace(0, 0, { rating })).toBeNull();
  });

  it('only exposes the sticker copy target when a prompt exists', () => {
    const x = STICKER_COPY_BTN_RECT.x + 2;
    const y = STICKER_COPY_BTN_RECT.y + 2;

    expect(hitTestStickerFace(x, y, true)).toBe('copy-prompt');
    expect(hitTestStickerFace(x, y, false)).toBe('note');
  });

  it('keeps the detail toggle inset unchanged', () => {
    expect(hitTestDetailFace(1760, 330)).toBe('toggle-detail');
    expect(COVER_DIE_CUT_INSET).toBe(3);
  });

  it('scales underlay canvas drawing by canvas pixel ratio while preserving logical layout', () => {
    const { canvas, setTransform, fillTexts } = createUnderlayCanvasMock(
      COVER_CANVAS_W * 2,
      COVER_CANVAS_H * 2,
    );
    const layout = drawDetailUnderlayCard(
      canvas,
      {
        id: 'gravity-maze',
        title: '重力迷宫',
        en: '未声明模型',
        lead: '',
        category: '未分类',
        department: '未分类',
        date: '2026-08-19',
        clearance: '公开',
        abstract: '转动整个世界而不是转球，靠重力把小球送进终点。',
        findings: [],
        source: 'https://example.com/demo',
      },
      null,
      defaultSurfaceState,
    );

    expect(setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0);
    expect(layout.bodyRect.x).toBeLessThan(COVER_CANVAS_W);
    expect(layout.bodyRect.y + layout.bodyRect.h).toBeLessThan(COVER_CANVAS_H);
    expect(layout.openSourceRect).not.toBeNull();
    expect(layout.openSourceRect!.x + layout.openSourceRect!.w).toBeLessThanOrEqual(COVER_CANVAS_W);
    expect(layout.lines.some((line) => line.text.includes('未分类'))).toBe(true);
    // department 与 category 相同时不重复绘制第二遍「未分类」
    expect(fillTexts.filter((t) => t === '未分类')).toHaveLength(1);
  });

  it('preserves HiDPI sharpness under the default eco pixel budget', () => {
    const fhdAt150 = renderDimensions(qualityPresets.original, 1920, 1080, 1, 1.5, 4096, 5_184_000);
    expect(fhdAt150.ratio).toBeCloseTo(1.5, 4);
    expect(fhdAt150.limited).toBe(false);

    const retina = renderDimensions(qualityPresets.original, 1280, 800, 1, 2, 4096, 5_184_000);
    expect(retina.ratio).toBeCloseTo(2, 4);
    expect(retina.limited).toBe(false);
  });
});
