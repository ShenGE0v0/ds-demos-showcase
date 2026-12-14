import * as THREE from 'three';
import type { WallModel } from './scene-runtime/wall-model';
import type { ArchiveCardStats, ArchiveRecord } from './data';
import {
  drawIndustrialDieCutSticker,
  FACE_COVER_RECT,
  COVER_PAD,
  FACE_NOTE_RECT,
  STICKER_CANVAS_W,
  STICKER_CANVAS_H,
  STICKER_TILT_Z,
} from './detail-card-surface';
import {
  OVERVIEW_BADGE_WIDTH,
  OVERVIEW_BADGE_HEIGHT,
  paintFullBadgeCanvas,
  paintCoverStickerCanvas,
} from './scene-card-painting';

/** 档案墙卡面尺寸，与 REF_Glass 可视窗口一致（x: -2.362..2.362, y: 0.139..3.565）。 */
export const WALL_FACE_WIDTH = 4.724;
export const WALL_FACE_HEIGHT = 3.426;
export const WALL_FACE_CENTER_Y = (0.139 + 3.565) / 2;

const FACE_CANVAS_W = 512;
const FACE_CANVAS_H = Math.ceil((FACE_CANVAS_W * OVERVIEW_BADGE_HEIGHT) / OVERVIEW_BADGE_WIDTH);
export const MAX_WALL_FACE_SLOTS = 52;
const MAX_THUMB_URL_CACHE = 72;

interface WallFaceSlot {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  boundIndex: number;
  signature: string;
  lastUsedFrame: number;
}

export interface WallFaceBindItem {
  logo?: HTMLImageElement;
  overrideStats?: ArchiveCardStats;
  index: number;
  record: ArchiveRecord | undefined;
  photo: HTMLImageElement | null | undefined;
  thumbnail?: ImageBitmap;
  x: number;
  y: number;
  z: number;
  pitch?: number;
  glassFrontZ: number;
  opacity: number;
}

const SCALE = FACE_CANVAS_W / OVERVIEW_BADGE_WIDTH;
const thumbWidth = Math.ceil((FACE_COVER_RECT.w - 2 * COVER_PAD) * SCALE);
const thumbHeight = Math.ceil((FACE_COVER_RECT.h - 2 * COVER_PAD) * SCALE);
const MAX_CONCURRENT_THUMBS = 2;

interface ThumbEntry {
  source: HTMLImageElement;
  bitmap?: ImageBitmap | null;
  callbacks: Set<() => void>;
}

interface ThumbTask {
  url: string;
  entry: ThumbEntry;
  source: HTMLImageElement;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

// 仅缓存墙面印刷所需的中心裁切，按 URL 跨重排/翻页复用。详情仍从 cardPhotos 读取原图。
export class WallThumbnails {
  private byUrl = new Map<string, ThumbEntry>();
  private indexUrl = new Map<number, string>();
  private queue: ThumbTask[] = [];
  private activeCount = 0;

  get(
    index: number,
    source: HTMLImageElement,
    onReady: () => void,
  ): ImageBitmap | null | undefined {
    const rawUrl = source.currentSrc || source.src;
    const url = rawUrl && rawUrl.length > 0 ? rawUrl : `__idx:${index}`;
    const prevUrl = this.indexUrl.get(index);
    if (prevUrl && prevUrl !== url && prevUrl.startsWith('__idx:')) {
      const prevEntry = this.byUrl.get(prevUrl);
      prevEntry?.bitmap?.close();
      this.byUrl.delete(prevUrl);
    }

    const existing = this.byUrl.get(url);
    if (existing && existing.source === source) {
      // 刷新 LRU 热度并绑定当前 index
      this.byUrl.delete(url);
      this.byUrl.set(url, existing);
      this.indexUrl.set(index, url);
      if (existing.bitmap === undefined) {
        existing.callbacks.add(onReady);
      }
      return existing.bitmap;
    }

    existing?.bitmap?.close();
    const w = source.naturalWidth;
    const h = source.naturalHeight;
    const scale = Math.min(w / thumbWidth, h / thumbHeight);
    if (!(scale > 1) || typeof createImageBitmap !== 'function') {
      this.byUrl.delete(url);
      this.indexUrl.delete(index);
      return null;
    }

    while (this.byUrl.size >= MAX_THUMB_URL_CACHE) {
      const oldestKey = this.byUrl.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.byUrl.get(oldestKey);
      oldest?.bitmap?.close();
      this.byUrl.delete(oldestKey);
    }

    const entry: ThumbEntry = { source, bitmap: undefined, callbacks: new Set([onReady]) };
    this.byUrl.set(url, entry);
    this.indexUrl.set(index, url);
    const sw = Math.round(thumbWidth * scale);
    const sh = Math.round(thumbHeight * scale);
    this.queue.push({
      url,
      entry,
      source,
      sx: Math.floor((w - sw) / 2),
      sy: Math.floor((h - sh) / 2),
      sw,
      sh,
    });
    this.drainQueue();
    return undefined;
  }

  delete(index: number) {
    const url = this.indexUrl.get(index);
    if (!url) return;
    this.indexUrl.delete(index);
    if (url.startsWith('__idx:') || !this.hasUrlRef(url)) {
      const entry = this.byUrl.get(url);
      entry?.bitmap?.close();
      this.byUrl.delete(url);
    }
  }

  clear() {
    this.queue.length = 0;
    this.indexUrl.clear();
    for (const entry of this.byUrl.values()) entry.bitmap?.close();
    this.byUrl.clear();
  }

  private hasUrlRef(url: string): boolean {
    for (const mapped of this.indexUrl.values()) {
      if (mapped === url) return true;
    }
    return false;
  }

  private drainQueue() {
    while (this.activeCount < MAX_CONCURRENT_THUMBS && this.queue.length > 0) {
      const task = this.queue.shift()!;
      if (this.byUrl.get(task.url) !== task.entry) continue;
      this.activeCount++;
      const complete = (bitmap: ImageBitmap | null) => {
        this.activeCount = Math.max(0, this.activeCount - 1);
        if (this.byUrl.get(task.url) !== task.entry) {
          bitmap?.close();
        } else {
          task.entry.bitmap = bitmap;
          const callbacks = Array.from(task.entry.callbacks);
          task.entry.callbacks.clear();
          for (const cb of callbacks) cb();
        }
        this.drainQueue();
      };
      void createImageBitmap(task.source, task.sx, task.sy, task.sw, task.sh, {
        resizeWidth: thumbWidth,
        resizeHeight: thumbHeight,
        resizeQuality: 'high',
      }).then(complete, () => complete(null));
    }
  }
}
const surfaceState = {
  interactive: false,
  hovered: null,
  drawerOpen: false,
  copied: false,
  scrollY: 0,
};

// 复用选中卡的三个印刷层。只在绑定或内容更新时合成，透明区域露出原模型。
class WallPrint {
  private readonly cover = document.createElement('canvas');
  private readonly sticker = document.createElement('canvas');

  constructor() {
    this.cover.width = Math.ceil(FACE_COVER_RECT.w * SCALE);
    this.cover.height = Math.ceil(FACE_COVER_RECT.h * SCALE);
    this.sticker.width = Math.ceil(STICKER_CANVAS_W * SCALE);
    this.sticker.height = Math.ceil(STICKER_CANVAS_H * SCALE);
  }

  paint(canvas: HTMLCanvasElement, item: WallFaceBindItem) {
    const { record, photo, overrideStats, logo } = item;
    paintFullBadgeCanvas({
      canvas,
      record,
      scale: SCALE,
      surfaceState,
      getProviderLogo: () => logo,
    });
    drawIndustrialDieCutSticker(this.sticker, record, surfaceState, SCALE);
    paintCoverStickerCanvas({
      canvas: this.cover,
      record,
      photo: item.thumbnail ?? photo,
      overrideStats,
      surfaceState,
      scale: SCALE,
    });
    const c = canvas.getContext('2d');
    if (!c) return;
    c.save();
    c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    const cover = FACE_COVER_RECT;
    c.drawImage(this.cover, cover.x, cover.y, cover.w, cover.h);
    const note = FACE_NOTE_RECT;
    c.translate(note.x + note.w / 2, note.y + note.h / 2);
    c.rotate(-STICKER_TILT_Z);
    c.drawImage(this.sticker, -note.w / 2, -note.h / 2, note.w, note.h);
    c.restore();
  }
}
export class WallFacePool {
  readonly thumbnails = new WallThumbnails();
  model?: WallModel;
  private print?: WallPrint;
  readonly group = new THREE.Group();
  private readonly geometry = new THREE.PlaneGeometry(WALL_FACE_WIDTH, WALL_FACE_HEIGHT);
  private readonly slots: WallFaceSlot[] = [];
  private readonly byIndex = new Map<number, WallFaceSlot>();
  private frameSeq = 0;

  constructor() {
    this.group.name = 'archive-wall-faces';
    this.group.visible = false;
  }

  private acquireSlot(index: number): WallFaceSlot {
    const existing = this.byIndex.get(index);
    if (existing) return existing;

    if (this.slots.length < MAX_WALL_FACE_SLOTS) {
      const canvas = document.createElement('canvas');
      canvas.width = FACE_CANVAS_W;
      canvas.height = FACE_CANVAS_H;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      // 正视墙面的标题已在画布上抗锯齿，避免缩小后再混入低分辨率层。
      texture.minFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      const material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      });
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.renderOrder = 3;
      mesh.visible = false;
      this.group.add(mesh);
      const slot: WallFaceSlot = {
        mesh,
        canvas,
        texture,
        boundIndex: index,
        signature: '',
        lastUsedFrame: this.frameSeq,
      };
      this.slots.push(slot);
      this.byIndex.set(index, slot);
      return slot;
    }

    // 回收最久未使用的槽位，就地复用其 canvas 与 CanvasTexture。
    let lru = this.slots[0];
    for (let i = 1; i < this.slots.length; i++) {
      if (this.slots[i].lastUsedFrame < lru.lastUsedFrame) {
        lru = this.slots[i];
      }
    }
    this.byIndex.delete(lru.boundIndex);
    lru.boundIndex = index;
    lru.signature = '';
    this.byIndex.set(index, lru);
    return lru;
  }

  /** 预创建 1 个隐藏槽位，让 compileSceneAsync 在首帧前把卡面基础着色器一并异步编译。 */
  prewarmSlot() {
    if (this.slots.length > 0) return;
    this.acquireSlot(-1);
    this.byIndex.delete(-1);
    this.slots[0].boundIndex = -1;
  }

  sync(
    items: readonly WallFaceBindItem[],
    maxPaints = Infinity,
    paintBudgetMs = Infinity,
  ): boolean {
    this.frameSeq++;
    if (!items.length) {
      this.hideAll();
      return false;
    }
    this.group.visible = true;
    for (const slot of this.slots) {
      slot.mesh.visible = false;
    }
    const capped = items.length > MAX_WALL_FACE_SLOTS ? items.slice(0, MAX_WALL_FACE_SLOTS) : items;
    for (const item of capped) {
      const current = this.byIndex.get(item.index);
      if (current) current.lastUsedFrame = this.frameSeq;
    }
    let paints = 0;
    let deadline = Infinity;
    let pending = false;
    for (const item of capped) {
      const slot = this.acquireSlot(item.index);
      slot.lastUsedFrame = this.frameSeq;
      const hasPhoto = Boolean(item.photo?.naturalWidth && item.photo.naturalHeight);
      const sig = `${item.record?.id ?? ''}|${item.record?.title ?? ''}|${item.record?.en ?? ''}|${item.logo?.src ?? ''}|${hasPhoto ? item.photo?.src : ''}`;
      if (slot.signature !== sig) {
        if (
          paints < maxPaints &&
          (paints === 0 || deadline === Infinity || performance.now() < deadline)
        ) {
          if (!paints && Number.isFinite(paintBudgetMs))
            deadline = performance.now() + paintBudgetMs;
          slot.signature = sig;
          this.print ??= new WallPrint();
          this.print.paint(slot.canvas, item);
          slot.texture.needsUpdate = true;
          paints++;
        } else {
          pending = true;
        }
      }
      // 尚未绘制首版画布的新槽位先保持隐藏，等下一帧按预算绘完再显露，避免闪白。
      const ready = slot.signature !== '';
      // 卡面与卡匣共用底边转轴，避免抬起时封面穿过玻璃。
      slot.mesh.rotation.x = item.pitch ?? 0;
      slot.mesh.position
        .set(0, WALL_FACE_CENTER_Y, item.glassFrontZ + 0.012)
        .applyQuaternion(slot.mesh.quaternion);
      slot.mesh.position.x += item.x;
      slot.mesh.position.y += item.y;
      slot.mesh.position.z += item.z;
      slot.mesh.material.opacity = item.opacity;
      slot.mesh.visible = ready && item.opacity > 0.01;
    }
    return pending;
  }

  invalidate(index?: number, clearThumbnails = false) {
    if (index === undefined) {
      if (clearThumbnails) this.thumbnails.clear();
      for (const slot of this.slots) slot.signature = '';
      return;
    }
    const slot = this.byIndex.get(index);
    if (slot) slot.signature = '';
  }

  hideAll() {
    this.group.visible = false;
    for (const slot of this.slots) {
      slot.mesh.visible = false;
    }
  }

  dispose() {
    this.thumbnails.clear();
    this.model?.dispose();
    this.model = undefined;
    for (const slot of this.slots) {
      slot.mesh.removeFromParent();
      slot.texture.dispose();
      slot.mesh.material.dispose();
    }
    this.slots.length = 0;
    this.print = undefined;
    this.byIndex.clear();
    this.geometry.dispose();
    this.group.removeFromParent();
  }
}
