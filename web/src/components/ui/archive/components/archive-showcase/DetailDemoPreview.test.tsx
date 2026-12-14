import { render, fireEvent, screen, cleanup, act } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { ArchiveScene } from '../../scene';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { DetailDemoPreview } from './DetailDemoPreview';
import { frameWidth, frameHeight, projectCover } from './cover-projection';
import {
  COVER_CANVAS_W,
  COVER_CANVAS_H,
  COVER_PAD,
  COVER_W,
  COVER_H,
} from '../../detail-card-surface-model';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test('斜视封面四角与 WebGL 内框的投影重合', () => {
  const camera = new PerspectiveCamera(34, 16 / 9, 1, 100);
  const world = new Matrix4().makeRotationY(0.42).setPosition(-1, 0.35, -8);
  const matrix = new Matrix4();
  expect(
    projectCover(matrix, 1920, 1080, camera.projectionMatrix, camera.matrixWorldInverse, world),
  ).toBe(true);
  for (const x of [0, 1])
    for (const y of [0, 1]) {
      const point = new Vector3(
        (x - 0.5) * COVER_W * (1 - (2 * COVER_PAD) / COVER_CANVAS_W),
        (0.5 - y) * COVER_H * (1 - (2 * COVER_PAD) / COVER_CANVAS_H),
        0,
      )
        .applyMatrix4(world)
        .project(camera);
      const css = new Vector3(x * frameWidth, y * frameHeight, 0).applyMatrix4(matrix);
      expect(css.x).toBeCloseTo((point.x + 1) * 960);
      expect(css.y).toBeCloseTo((1 - point.y) * 540);
    }
});

test.each([true, false])('预览入口和相纸双向微蚀，减弱动效为 %s', (reduced) => {
  vi.useFakeTimers();
  const scene = {
    container: { dataset: { detailSettled: 'false' }, clientWidth: 1920, clientHeight: 1080 },
    camera: new PerspectiveCamera(34, 16 / 9, 1, 100),
    detail: 1,
    targetDetail: 1,
    detailCameraMove: { value: 0.97 },
    detailCameraAimMove: { value: 1 },
    motion: { detailTransition: true },
    selectedIndex: 0,
    detailCoverBoundIndex: 0,
    detailCoverDissolveMode: 'visible',
    detailCoverGroup: { visible: true, matrixWorld: new Matrix4().makeTranslation(0, 0, -8) },
    data: { records: [{ id: 'motion-cube-3d-c67d8ab5' }] },
  };
  const { container, unmount } = render(
    <DetailDemoPreview
      actionTarget={null}
      sceneRef={{ current: scene as unknown as ArchiveScene }}
      slug="motion-cube-3d-c67d8ab5"
      title="Motion Cube"
      reduced={reduced}
      example={false}
    />,
  );
  act(() => vi.advanceTimersByTime(21000));
  expect(container.querySelector('iframe')).toBeNull();
  scene.container.dataset.detailSettled = 'true';
  act(() => vi.advanceTimersByTime(100));
  expect(container.querySelector('iframe')).toBeNull();
  scene.detailCameraMove.value = 1;
  act(() => vi.advanceTimersToNextFrame());
  expect(container.querySelector('iframe')).toBeNull();
  act(() => vi.advanceTimersToNextFrame());
  const label = screen.getByText('显示预览 ↓');
  expect(Boolean(label.style.maskImage)).toBe(!reduced);
  act(() => vi.advanceTimersByTime(21000));
  expect(container.querySelector('iframe')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '显示预览' }));
  const frame = screen.getByTitle('Motion Cube 交互预览');
  expect(frame.getAttribute('src')).toBe('/preview/motion-cube-3d-c67d8ab5/');
  expect(frame.getAttribute('sandbox')).toBe(
    'allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock',
  );
  expect(container.querySelector('[role=status]')).toBeTruthy();
  fireEvent.load(frame);
  expect(container.querySelector('[role=status]')).toBeNull();
  act(() => vi.advanceTimersByTime(620));
  expect(screen.getByText('收起预览 ↑').style.maskImage).toBe('');
  fireEvent.click(screen.getByRole('button', { name: '收起预览' }));
  if (!reduced) {
    act(() => vi.advanceTimersByTime(250));
    expect(frame.parentElement?.inert).toBe(true);
    expect(frame.parentElement?.style.maskImage).toBeTruthy();
    expect(screen.getByText('显示预览 ↓').style.maskImage).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '显示预览' }));
    act(() => vi.advanceTimersByTime(650));
    expect(screen.getByTitle('Motion Cube 交互预览')).toBe(frame);
    expect(frame.parentElement?.inert).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '收起预览' }));
    act(() => vi.advanceTimersByTime(850));
  }
  expect(container.querySelector('iframe')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '显示预览' }));
  expect(screen.getByTitle('Motion Cube 交互预览')).not.toBe(frame);
  unmount();
  expect(container.querySelector('iframe')).toBeNull();
});
