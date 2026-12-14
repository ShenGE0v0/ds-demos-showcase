import { clamp01, easeMistReveal, smoothstep } from './mist-etch-dissolve';

export const SELECTED_CONTENT_DISSOLVE_EXIT_SEC = 0.82;
export const SELECTED_CONTENT_DISSOLVE_ENTER_SEC = 0.72;

export interface SelectedContentDissolveState {
  phase: 'exit' | 'enter';
  elapsed: number;
  swapped: boolean;
  prebakedBadge?: boolean;
  prebakedCover?: boolean;
}

export interface SelectedContentDissolveStepResult {
  state: SelectedContentDissolveState | null;
  progress: number;
  hiding: number;
  shouldSwap: boolean;
  active: boolean;
}

export function createSelectedContentDissolveState(): SelectedContentDissolveState {
  return {
    phase: 'exit',
    elapsed: 0,
    swapped: false,
  };
}

/** 步进选中卡匣内容微溶解状态：先 820ms 离场消散，再触发一次换数据，最后 720ms 入场浮出。 */
export function stepSelectedContentDissolve(
  state: SelectedContentDissolveState | null,
  dt: number,
  immediate: boolean,
): SelectedContentDissolveStepResult {
  if (!state) {
    return {
      state: null,
      progress: 0,
      hiding: 1,
      shouldSwap: false,
      active: false,
    };
  }
  if (immediate) {
    return {
      state: null,
      progress: 0,
      hiding: 1,
      shouldSwap: !state.swapped,
      active: false,
    };
  }
  const safeDt = Math.max(0, dt);
  if (state.phase === 'exit') {
    const nextElapsed = state.elapsed + safeDt;
    if (nextElapsed >= SELECTED_CONTENT_DISSOLVE_EXIT_SEC) {
      return {
        state: {
          phase: 'enter',
          elapsed: 0,
          swapped: true,
        },
        progress: 1,
        hiding: 0,
        shouldSwap: !state.swapped,
        active: true,
      };
    }
    return {
      state: {
        ...state,
        phase: 'exit',
        elapsed: nextElapsed,
        swapped: state.swapped,
      },
      progress: clamp01(nextElapsed / SELECTED_CONTENT_DISSOLVE_EXIT_SEC),
      hiding: 1,
      shouldSwap: false,
      active: true,
    };
  }

  const nextElapsed = state.elapsed + safeDt;
  if (nextElapsed >= SELECTED_CONTENT_DISSOLVE_ENTER_SEC) {
    return {
      state: null,
      progress: 0,
      hiding: 1,
      shouldSwap: false,
      active: false,
    };
  }
  return {
    state: {
      phase: 'enter',
      elapsed: nextElapsed,
      swapped: state.swapped,
    },
    progress: 1 - easeMistReveal(clamp01(nextElapsed / SELECTED_CONTENT_DISSOLVE_ENTER_SEC)),
    hiding: 0,
    shouldSwap: false,
    active: true,
  };
}

/** 贴纸与封面阴影/背面透明度同步随内容溶解衰减，避免内容散尽后玻璃上残留空投影。 */
export function contentDissolveShadowScale(progress: number): number {
  return 1 - smoothstep(0.12, 0.82, clamp01(progress));
}

/** 生成 8 层斜向微蚀刻 + 边缘柔光的 GLSL 片段函数，返回 vec2(alpha, bloom)。 */
export function buildMistEtchDissolveGLSL(
  fnName: string,
  cols: number,
  rows: number,
  seed: number,
): string {
  const safeCols = Math.max(2, Math.floor(cols));
  const safeRows = Math.max(2, Math.floor(rows));
  const maxCol = safeCols - 1;
  const maxRow = safeRows - 1;
  return `vec2 ${fnName}(vec2 uv, float progress, float hiding) {
  if (progress <= 0.0001) return vec2(1.0, 1.0);
  if (progress >= 0.9999) return vec2(0.0, 1.0);
  float col = clamp(floor(uv.x * ${safeCols}.0), 0.0, ${maxCol}.0);
  float row = clamp(floor(uv.y * ${safeRows}.0), 0.0, ${maxRow}.0);
  float h = fract(sin(dot(vec3(col + 1.0, row + 1.0, ${seed.toFixed(1)}), vec3(127.1, 311.7, 74.7))) * 43758.5453123);
  float score = (col / ${maxCol}.0) * 0.45 + (row / ${maxRow}.0) * 0.15 + h * 0.40;
  float stratum = min(7.0, floor(score * 8.0));
  float center = (stratum + 0.5) / 8.0;
  float reveal = 1.0 - progress;
  float sweep = mix(reveal, progress, step(0.5, hiding));
  float edge = smoothstep(center - 0.18, center + 0.18, sweep * 1.36 - 0.18);
  float mask = mix(edge, 1.0 - edge, step(0.5, hiding));
  float alpha = mask * clamp(reveal * 1.8, 0.0, 1.0);
  float bloom = 1.0 + sin(progress * 3.14159265) * 0.18;
  return vec2(alpha, bloom);
}`;
}

/** 为贴纸/封面材质注入微蚀刻溶解 uniform 与片元遮罩调用，避免重复拼接 GLSL。 */
export function injectContentDissolveUniforms(
  shader: { uniforms: Record<string, { value: unknown }>; fragmentShader: string },
  options: {
    fnName: string;
    resultVar: string;
    cols: number;
    rows: number;
    seed: number;
    progress: { value: number };
    hiding: { value: number };
    wrapDefaultIncludes?: boolean;
  },
) {
  shader.uniforms.uContentDissolve = options.progress;
  shader.uniforms.uContentDissolveHiding = options.hiding;
  const glsl = buildMistEtchDissolveGLSL(options.fnName, options.cols, options.rows, options.seed);
  shader.fragmentShader = shader.fragmentShader.replace(
    'void main() {',
    `uniform float uContentDissolve;
uniform float uContentDissolveHiding;
${glsl}
void main() {
  vec2 ${options.resultVar} = vec2(1.0);`,
  );
  if (options.wrapDefaultIncludes) {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
#ifdef USE_MAP
  ${options.resultVar} = ${options.fnName}(vMapUv, uContentDissolve, uContentDissolveHiding);
  if (${options.resultVar}.x <= 0.001) discard;
  diffuseColor.a *= ${options.resultVar}.x;
  diffuseColor.rgb = min(vec3(1.0), diffuseColor.rgb * ${options.resultVar}.y);
#endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
#ifdef USE_MAP
  totalEmissiveRadiance *= ${options.resultVar}.y;
#endif`,
      );
  }
}
