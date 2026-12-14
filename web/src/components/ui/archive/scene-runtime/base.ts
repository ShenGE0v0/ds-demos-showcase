import * as THREE from 'three';
import { MAX_OVERVIEW_SLOT_LIGHTS } from '../archive-slot-underlight';
import { ArchiveWallController } from '../archive-wall';
import { WallFacePool } from '../archive-wall-faces';
import { ArchiveWallLight } from '../archive-wall-light';
import { OVERVIEW_RECT_LIGHT_HEIGHT, OVERVIEW_RECT_LIGHT_WIDTH } from '../scene-fields';
import { DeferredDispose } from './lifecycle';
import {
  contentDissolveSceneMethods,
  type ContentDissolveSceneMethods,
} from './content-dissolve';
import type { SelectedContentDissolveState } from '../selected-content-dissolve';
import type { WallSceneMethods } from './wall';

/** ArchiveScene 中独立初始化的总览灯光与档案墙状态。 */
export class ArchiveSceneState {
  declare isContentDissolveHoldingOld: ContentDissolveSceneMethods['isContentDissolveHoldingOld'];
  declare beginSelectedContentDissolve: ContentDissolveSceneMethods['beginSelectedContentDissolve'];
  declare finishSelectedContentDissolve: ContentDissolveSceneMethods['finishSelectedContentDissolve'];
  declare updateSelectedContentDissolve: ContentDissolveSceneMethods['updateSelectedContentDissolve'];
  declare setLayoutMode: WallSceneMethods['setLayoutMode'];
  declare getLayoutMode: WallSceneMethods['getLayoutMode'];
  declare isWallLayout: WallSceneMethods['isWallLayout'];
  declare isWallInteractive: WallSceneMethods['isWallInteractive'];
  declare stepWallGrid: WallSceneMethods['stepWallGrid'];
  declare setWallHover: WallSceneMethods['setWallHover'];
  declare wallWorldUnitsPerPixel: WallSceneMethods['wallWorldUnitsPerPixel'];
  declare scrollWallByPixels: WallSceneMethods['scrollWallByPixels'];
  declare dragWallByPixels: WallSceneMethods['dragWallByPixels'];
  declare releaseWallDrag: WallSceneMethods['releaseWallDrag'];
  declare pickWallIndex: WallSceneMethods['pickWallIndex'];
  declare updateWallFrame: WallSceneMethods['updateWallFrame'];
  declare updateWallDetailOverlays: WallSceneMethods['updateWallDetailOverlays'];
  public readonly wall = new ArchiveWallController();
  public readonly wallFaces = new WallFacePool();
  public readonly wallLight = new ArchiveWallLight();
  public contentDissolve: SelectedContentDissolveState | null = null;
  public readonly selectedContentDissolveProgress = { value: 0 };
  public readonly selectedContentDissolveHiding = { value: 1 };
  public heldDissolveBadgeTexture?: THREE.CanvasTexture;
  public heldDissolveCoverTexture?: THREE.CanvasTexture;
  public readonly cardPhotoUrlCache = new Map<string, HTMLImageElement>();
  public readonly drawnWallIndices: number[] = [];
  public readonly deferredDispose = new DeferredDispose();
  public readonly overviewBottomLight = { value: 1 };
  public readonly overviewSelectedSlotProximity = { value: 1 };
  public readonly arrayBottomLight = { value: 1 };
  public readonly overviewTrackOffset = { value: new THREE.Vector2() };
  public readonly overviewSlotLightGain = { value: 1 };
  public readonly overviewSlotLightsUniform = {
    value: Array.from({ length: MAX_OVERVIEW_SLOT_LIGHTS }, () => new THREE.Vector3()),
  };
  public readonly overviewAreaLight = new THREE.RectAreaLight(
    '#ffba60',
    0,
    OVERVIEW_RECT_LIGHT_WIDTH,
    OVERVIEW_RECT_LIGHT_HEIGHT,
  );
  public readonly overviewLightStripMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffd28a'),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  public readonly overviewLightStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 0.22),
    this.overviewLightStripMaterial,
  );
  public readonly studioSkyLight = new THREE.HemisphereLight('#fff3e8', '#b88b68', 0);
}

Object.assign(ArchiveSceneState.prototype, contentDissolveSceneMethods);
