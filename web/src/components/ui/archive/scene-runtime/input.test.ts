import { expect, test } from 'vitest';
import { inputSceneMethods } from './input';
import type { ArchiveSceneRuntime } from './runtime-types';

test('页面滚动时让画布和容器的投影坐标一起失效', () => {
  const inputEvents = new AbortController();
  const scene = {
    renderer: { domElement: document.createElement('canvas') },
    inputEvents,
    cachedCanvasRect: new DOMRect(10, 50, 900, 600),
    cachedViewportRect: new DOMRect(0, 40, 920, 620),
  } as unknown as ArchiveSceneRuntime;

  try {
    inputSceneMethods.bindPointer.call(scene);
    window.dispatchEvent(new Event('scroll'));
    expect(scene.cachedCanvasRect).toBeNull();
    expect(scene.cachedViewportRect).toBeNull();
  } finally {
    inputEvents.abort();
  }
});
