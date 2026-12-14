import { expect, test } from 'vitest';
import * as THREE from 'three';
import {
  climbProgress,
  FOCUS_END,
  FOLLOW_END,
  PULLBACK_END,
  WallCameraShot,
  wallShotAt,
} from './archive-wall-camera';
import { solveWallCameraPose, wallColumnsForViewport } from './archive-wall';
import { OverviewCamera } from './overview-camera';

test.each([
  [1440, 900],
  [390, 844],
  [1920, 850],
])('上移时主卡投影居中，随后相机后移到墙面 %i × %i', (width, height) => {
  const camera = new THREE.PerspectiveCamera(34, width / height, 5, 300);
  const aim = new THREE.Vector3();
  const model = new THREE.Group();
  const bounds = new THREE.Box3(
    new THREE.Vector3(-2.502, 0, -0.1),
    new THREE.Vector3(2.502, 3.7066, 0.1),
  );
  const overview = new OverviewCamera();
  const wall = solveWallCameraPose(width, height, wallColumnsForViewport(width, height));
  const shot = new WallCameraShot();
  shot.landing.set(-2.71, 0.08, 0.62);
  function frame(time: number) {
    const { lift, pull } = wallShotAt(time);
    model.position.set(0, -1.85 + lift - 2.15 * climbProgress(time), 0).lerp(shot.landing, pull);
    shot.apply(camera, aim, overview, model, bounds, width, height, wall, time);
    return bounds.getCenter(new THREE.Vector3()).add(model.position).project(camera);
  }
  frame(0);
  const start = camera.position.distanceTo(aim);
  frame(FOCUS_END);
  let heightBefore = camera.position.y;
  const close = camera.position.distanceTo(aim);
  expect(close).toBeLessThan(start);
  for (let i = 0; i <= 18; i++) {
    const point = frame(FOCUS_END + ((FOLLOW_END - FOCUS_END) * i) / 18);
    expect((Math.abs(point.x) * width) / 2).toBeLessThan(0.01);
    expect((Math.abs(point.y) * height) / 2).toBeLessThan(0.01);
    expect(camera.position.y).toBeGreaterThanOrEqual(heightBefore - 0.0001);
    heightBefore = camera.position.y;
  }
  let last = close;
  for (let i = 1; i <= 26; i++) {
    frame(FOLLOW_END + ((PULLBACK_END - FOLLOW_END) * i) / 26);
    const distance = camera.position.distanceTo(aim);
    expect(distance).toBeGreaterThan(last);
    last = distance;
  }
  expect(camera.position.distanceTo(wall.position)).toBeLessThan(0.0001);
  expect(aim.distanceTo(wall.aim)).toBeLessThan(0.0001);
  expect(camera.fov).toBeCloseTo(wall.fov, 5);
});

test('推近未结束时已开始绕转，主卡离开中心前已经开始拉远', () => {
  const focus = wallShotAt(FOCUS_END);
  expect(focus.follow).toBeGreaterThan(0);
  const follow = wallShotAt(FOLLOW_END);
  expect(follow.zoom).toBeGreaterThan(0);
  expect(follow.pull).toBe(0);
  const dt = 0.0001;
  for (const retracting of [false, true]) {
    for (const time of [FOCUS_END, FOLLOW_END, PULLBACK_END]) {
      const a = wallShotAt(time - dt, retracting);
      const b = wallShotAt(time, retracting);
      const c = wallShotAt(time + dt, retracting);
      for (const key of ['orbit', 'aim', 'lift', 'follow', 'zoom', 'pull'] as const) {
        expect(Math.abs((b[key] - a[key]) / dt - (c[key] - b[key]) / dt)).toBeLessThan(0.05);
      }
    }
  }
});

test('回收运镜一气呵成且落回波浪阵列末段呈油压减速缓停，绝不高速砸槽', () => {
  const dt = 0.002;
  // 对比中段（0.95s）与临近落槽末段（0.08s）的归位速率
  const midVel = (wallShotAt(0.95 + dt, true).orbit - wallShotAt(0.95 - dt, true).orbit) / (2 * dt);
  const endVel = (wallShotAt(0.08 + dt, true).orbit - wallShotAt(0.08 - dt, true).orbit) / (2 * dt);
  expect(midVel).toBeGreaterThan(0.45);
  expect(endVel).toBeLessThan(midVel * 0.25);
  // 中途不出现“居中死停”：在 1.2s 时 zoom、pull、follow、orbit 协同流动
  const mid = wallShotAt(1.2, true);
  expect(mid.zoom).toBeGreaterThan(0.05);
  expect(mid.zoom).toBeLessThan(0.95);
  expect(mid.orbit).toBeGreaterThan(0.5);
  expect(mid.orbit).toBeLessThan(0.99);
  expect(wallShotAt(0, true).orbit).toBe(0);
  expect(wallShotAt(PULLBACK_END, true).zoom).toBe(1);
});
