import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import * as motionModule from './motion';
import {
  MOTION_LABELS,
  fullMotion,
  motionSummary,
  reducedMotion,
} from './motion-preferences';
import { updateSceneMethods } from './scene-runtime/update';

describe('archive motion-preferences 与无呼吸波场', () => {
  it('移除 idleWave 动效选项且 selectionWave 关闭时摘要准确提示', () => {
    const full = fullMotion();
    const reduced = reducedMotion();

    expect('idleWave' in full).toBe(false);
    expect('idleWave' in reduced).toBe(false);
    expect('idleWave' in MOTION_LABELS).toBe(false);
    expect('idleWave' in motionModule).toBe(false);

    expect(motionSummary({ ...full, selectionWave: false })).toContain('阵列波动已关闭');
  });

  it('createFrameField 在静置状态下完全平稳且不随时间产生呼吸位移', () => {
    const mockRuntime = {
      selectedCell: { row: 0, lane: 0 },
      coordinateOrigin: { row: 0, lane: 0 },
      intro: null,
      introRelease: null,
      rearrange: null,
      rearrangeRelease: null,
      motion: fullMotion(),
      pulses: [],
      frozenPulses: [],
      pulseClock: 0,
      pulseGain: 0,
      shoulder: { value: 0 },
      laneFocus: { value: 0 },
      lift: { value: 0, velocity: 0 },
      targetDetail: false,
      returnY: null,
      outgoing: [],
      rotation: 0,
      targetReveal: 1,
      fixedDetailLiftTarget: null,
      deferSelectionPulse: false,
      selectionPulse: motionModule.baselineSelectionWave,
      wall: {
        isWaveTransition: false,
        waveTerraceScale: 1,
        waveCellState: () => ({ terrace: 1, sink: 0, crest: 0 }),
      },
      cellPosition: () => new THREE.Vector3(0, 0, 0),
    };

    const first = updateSceneMethods.createFrameField.call(mockRuntime as never, 0.016);
    const second = updateSceneMethods.createFrameField.call(mockRuntime as never, 0.016);
    expect(first.field(2, 1)).toBe(second.field(2, 1));
    expect(first.field(10, 2)).toBe(second.field(10, 2));
  });
});
