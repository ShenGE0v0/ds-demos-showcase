import {
  COVER_CANVAS_H,
  COVER_CANVAS_W,
  COVER_DIE_CUT_INSET,
  COVER_INNER_RADIUS,
  COVER_OUTER_RADIUS,
  COVER_PAD,
  FACE_NOTE_RECT,
  FACE_TOGGLE_BTN_RECT,
  TOGGLE_BADGE_H,
  TOGGLE_BADGE_W,
  TOGGLE_BADGE_X,
  TOGGLE_BADGE_Y,
  TOGGLE_CANVAS_H,
  TOGGLE_CANVAS_SCALE,
  TOGGLE_CANVAS_W,
  type DetailSurfaceState,
} from './detail-card-surface-model.ts';
import { ARCHIVE_FONT_FAMILY } from './font-stack.ts';

let cachedGrainCanvas: HTMLCanvasElement | null = null;

export function getPaperGrainCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedGrainCanvas) return cachedGrainCanvas;
  const tile = document.createElement('canvas');
  tile.width = 96;
  tile.height = 96;
  const tc = tile.getContext('2d');
  if (!tc) return null;
  const img = tc.createImageData(96, 96);
  const d = img.data;
  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < d.length; i += 4) {
    const v = nextRand();
    if (v > 0.78) {
      d[i] = 128;
      d[i + 1] = 114;
      d[i + 2] = 94;
      d[i + 3] = Math.round((v - 0.78) * 48);
    } else if (v < 0.14) {
      d[i] = 255;
      d[i + 1] = 250;
      d[i + 2] = 240;
      d[i + 3] = Math.round((0.14 - v) * 52);
    }
  }
  tc.putImageData(img, 0, 0);
  cachedGrainCanvas = tile;
  return tile;
}

export function roundedRectPath(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.lineTo(x + w - rad, y);
  c.quadraticCurveTo(x + w, y, x + w, y + rad);
  c.lineTo(x + w, y + h - rad);
  c.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  c.lineTo(x + rad, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - rad);
  c.lineTo(x, y + rad);
  c.quadraticCurveTo(x, y, x + rad, y);
  c.closePath();
}

/**
 * Reserves the frosted glass plate region beneath the 3D top-right sticker for
 * the standalone 3D "查看详情 →" / "收起详情 ↗" toggle mesh (detail mode only).
 */
export function drawDetailToggleTrigger(
  _c: CanvasRenderingContext2D,
  state: DetailSurfaceState,
): number {
  if (!state.interactive) {
    return FACE_NOTE_RECT.y + FACE_NOTE_RECT.h;
  }
  return FACE_TOGGLE_BTN_RECT.y + FACE_TOGGLE_BTN_RECT.h;
}

/**
 * Renders the borderless "查看详情 →" / "收起详情 ↗" trigger onto its dedicated
 * HiDPI transparent canvas so entrance, exit, and switch mist dissolves animate
 * independently without redrawing the full cassette face canvas.
 */
export function drawStandaloneDetailToggle(
  canvas: HTMLCanvasElement,
  options: { drawerOpen: boolean; hovered: boolean },
) {
  if (canvas.width !== TOGGLE_CANVAS_W) canvas.width = TOGGLE_CANVAS_W;
  if (canvas.height !== TOGGLE_CANVAS_H) canvas.height = TOGGLE_CANVAS_H;
  const c = canvas.getContext('2d');
  if (!c) return;

  const hoveredToggle = options.hovered;
  const toggleLabel = options.drawerOpen ? '收起详情 ↗' : '查看详情 →';
  const toggleShift = hoveredToggle ? (options.drawerOpen ? -6 : 6) : 0;
  const toggleRight = FACE_NOTE_RECT.x + FACE_NOTE_RECT.w - TOGGLE_BADGE_X + toggleShift;
  const toggleBaselineY = FACE_TOGGLE_BTN_RECT.y + 40 - TOGGLE_BADGE_Y;

  c.save();
  c.setTransform(TOGGLE_CANVAS_SCALE, 0, 0, TOGGLE_CANVAS_SCALE, 0, 0);
  c.clearRect(0, 0, TOGGLE_BADGE_W, TOGGLE_BADGE_H);
  c.textAlign = 'right';
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#ffffff';
  c.font = hoveredToggle ? `700 41px ${ARCHIVE_FONT_FAMILY}` : `600 40px ${ARCHIVE_FONT_FAMILY}`;
  c.fillText(toggleLabel, toggleRight, toggleBaselineY);
  if (hoveredToggle) {
    const tw = c.measureText(toggleLabel).width;
    c.fillRect(toggleRight - tw, toggleBaselineY + 8, tw, 2.5);
  }
  c.restore();
}

/**
 * 绘制展开详情页背面的纯棉纸底框（无位图文字），文字正文由上层原生 DOM 透视叠层承担。
 */
export function drawDetailUnderlayPaperWell(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d');
  if (!c) return;
  const w = COVER_CANVAS_W;
  const h = COVER_CANVAS_H;
  const innerX = COVER_PAD;
  const innerY = COVER_PAD;
  const innerW = w - COVER_PAD * 2;
  const innerH = h - COVER_PAD * 2;
  const scale = canvas.width > 0 ? canvas.width / COVER_CANVAS_W : 1;

  c.save();
  c.setTransform(scale, 0, 0, scale, 0, 0);

  c.fillStyle = '#fcfaf5';
  c.fillRect(0, 0, w, h);

  const grain = getPaperGrainCanvas();
  const grainPattern = grain ? c.createPattern(grain, 'repeat') : null;
  if (grainPattern) {
    c.save();
    c.globalAlpha = 0.72;
    c.fillStyle = grainPattern;
    c.fillRect(0, 0, w, h);
    c.restore();
  }

  const edge = COVER_DIE_CUT_INSET + 1;
  roundedRectPath(c, edge, edge, w - edge * 2, h - edge * 2, COVER_OUTER_RADIUS - 1);
  c.strokeStyle = 'rgba(88, 76, 62, 0.28)';
  c.lineWidth = 1.6;
  c.stroke();

  roundedRectPath(
    c,
    edge + 1.5,
    edge + 1.5,
    w - (edge + 1.5) * 2,
    h - (edge + 1.5) * 2,
    COVER_OUTER_RADIUS - 2.5,
  );
  c.strokeStyle = 'rgba(255, 255, 255, 0.90)';
  c.lineWidth = 1.25;
  c.stroke();

  c.save();
  roundedRectPath(c, innerX, innerY, innerW, innerH, COVER_INNER_RADIUS);
  c.clip();
  c.fillStyle = '#fbf8f1';
  c.fillRect(innerX, innerY, innerW, innerH);
  if (grainPattern) {
    c.save();
    c.globalAlpha = 0.48;
    c.fillStyle = grainPattern;
    c.fillRect(innerX, innerY, innerW, innerH);
    c.restore();
  }
  c.restore();

  roundedRectPath(c, innerX, innerY, innerW, innerH, COVER_INNER_RADIUS);
  c.strokeStyle = 'rgba(82, 68, 52, 0.22)';
  c.lineWidth = 1.5;
  c.stroke();

  c.save();
  c.globalCompositeOperation = 'destination-in';
  roundedRectPath(
    c,
    COVER_DIE_CUT_INSET,
    COVER_DIE_CUT_INSET,
    w - COVER_DIE_CUT_INSET * 2,
    h - COVER_DIE_CUT_INSET * 2,
    COVER_OUTER_RADIUS,
  );
  c.fillStyle = '#000000';
  c.fill();
  c.restore();

  c.restore();
}
