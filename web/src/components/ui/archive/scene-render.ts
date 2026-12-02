import * as THREE from 'three';
import type { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import type { RenderState } from './render-state';
import type { MistDissolveShaderUniforms, OverviewSlotLightUniforms } from './scene-fields';

export interface SceneRenderPassInput {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer;
  superPerformance: boolean;
  fog: THREE.Fog;
  studioSkyLight: THREE.Light;
  overviewTrackOffset: { value: THREE.Vector2 };
  overviewSlotLightGain: { value: number };
  overviewSelectedSlotProximity: { value: number };
  overviewAreaLight: THREE.RectAreaLight;
  overviewSlotLightsUniform: { value: THREE.Vector3[] };
  overviewBadgeUniform: { value: THREE.Texture | undefined };
  overviewBadgeHeightFraction: { value: number };
  overviewBadgeHeadingEdge: { value: number };
  hoverBadgeInstance: { value: number };
  hoverBadgeUniform: { value: THREE.Texture | undefined };
  light: THREE.SpotLight;
  fillLight: THREE.DirectionalLight;
  bokehEnabled: boolean;
  bloomEnabled: boolean;
  bokehFocus: number;
  bokehAperture: number;
  introElapsed: number;
  rearrangeElapsed: number;
  rearrangeReleaseAge: number;
  slotLightAttribute: THREE.InstancedBufferAttribute | undefined;
  neighborLightAttribute: THREE.InstancedBufferAttribute | undefined;
  lateralLightAttribute: THREE.InstancedBufferAttribute | undefined;
  topRailLightAttribute: THREE.InstancedBufferAttribute | undefined;
  renderState: RenderState;
  shadowState: RenderState;
  shadowStale: boolean;
  shadowTick: number;
  matricesChanged: boolean;
  throttleShadow: boolean;
}

export interface SceneRenderPassResult {
  rendered: boolean;
  shadowStale: boolean;
  shadowTick: number;
}

/**
 * Evaluate exact render-state reuse and, when dirty, refresh shadows (with
 * throttling during ambient/fast motion) and render the frame.
 */
export function executeSceneRenderPass(input: SceneRenderPassInput): SceneRenderPassResult {
  const {
    scene,
    camera,
    renderer,
    composer,
    superPerformance,
    fog,
    renderState: state,
    shadowState: shadow,
    light,
    fillLight,
    matricesChanged,
    throttleShadow,
  } = input;
  let { shadowStale, shadowTick } = input;

  renderer.info.reset();
  scene.updateMatrixWorld();

  if (matricesChanged) {
    state.invalidate();
  } else {
    state.begin();
    state.value(input.overviewBadgeUniform.value?.uuid ?? '');
    state.value(input.overviewBadgeUniform.value?.version ?? 0);
    state.value(input.hoverBadgeInstance.value);
    state.value(input.hoverBadgeUniform.value?.uuid ?? '');
    state.value(input.hoverBadgeUniform.value?.version ?? 0);
    state.value(Number(shadowStale));
    state.value(Number(input.bokehEnabled));
    state.value(Number(input.bloomEnabled));
    state.float(input.overviewBadgeHeightFraction.value);
    state.float(input.overviewBadgeHeadingEdge.value);
    state.floatArray(camera.projectionMatrix.elements);
    state.floatArray(camera.matrixWorldInverse.elements);
    state.vec3(camera.position);
    state.float(fog.near);
    state.float(fog.far);
    state.float(input.studioSkyLight.intensity);
    state.float(scene.environmentIntensity);
    state.float(input.overviewTrackOffset.value.x);
    state.float(input.overviewTrackOffset.value.y);
    state.float(input.overviewSlotLightGain.value);
    state.float(input.overviewSelectedSlotProximity.value);
    state.vec3(input.overviewAreaLight.position);
    state.float(input.overviewAreaLight.intensity);
    state.float(input.introElapsed);
    state.float(input.rearrangeElapsed);
    state.float(input.rearrangeReleaseAge);
    state.vec3(light.position);
    state.float(light.intensity);
    state.vec3(light.target.position);
    state.vec3(fillLight.position);
    state.float(fillLight.intensity);
    state.float(input.bokehFocus);
    state.float(input.bokehAperture);
    const slotLights = input.overviewSlotLightsUniform.value;
    for (let i = 0; i < slotLights.length; i++) {
      state.vec3(slotLights[i]);
    }
    scene.traverse((object) => {
      state.value(object.id);
      state.value(Number(object.visible));
      if (!(object instanceof THREE.Mesh)) return;
      object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
      object.normalMatrix.getNormalMatrix(object.modelViewMatrix);
      state.floatArray(object.modelViewMatrix.elements);
      state.floatArray(object.normalMatrix.elements);
      state.floatArray(object.matrixWorld.elements);
      const mat = object.material as THREE.MeshPhysicalMaterial;
      state.value(object.geometry.id);
      state.value(mat.uuid);
      state.value(mat.map?.uuid);
      state.value(mat.map?.version ?? 0);
      state.float(mat.opacity);
      state.float(mat.roughness);
      state.float(mat.metalness);
      state.float(mat.transmission);
      state.float(mat.thickness);
      state.float(mat.attenuationDistance);
      state.float(mat.clearcoat);
      state.float(mat.clearcoatRoughness);
      state.float(mat.color.r);
      state.float(mat.color.g);
      state.float(mat.color.b);
      state.float(mat.emissiveIntensity ?? 0);
      state.float(mat.emissive?.r ?? 0);
      state.float(mat.emissive?.g ?? 0);
      state.float(mat.emissive?.b ?? 0);
      state.float(mat.attenuationColor?.r ?? 0);
      state.float(mat.attenuationColor?.g ?? 0);
      state.float(mat.attenuationColor?.b ?? 0);
      state.float(object.userData.appearance?.value ?? 0);
      state.float(object.userData.glassClarity?.value ?? 0);
      const mistDissolve = object.userData.mistDissolve as MistDissolveShaderUniforms | undefined;
      const stickerPeel = object.userData.stickerShadowPeel as { value: THREE.Vector4 } | undefined;
      state.float(mistDissolve?.uActive.value ?? 0);
      state.float(mistDissolve?.uProgress.value ?? 0);
      state.float(mistDissolve?.uHiding.value ?? 0);
      state.float(mistDissolve?.uModeSwitch.value ?? 0);
      state.float(object.userData.coverDissolveProgress?.value ?? 0);
      state.float(stickerPeel?.value.x ?? 0);
      state.float(stickerPeel?.value.y ?? 0);
      state.float(stickerPeel?.value.z ?? 0);
      state.float(stickerPeel?.value.w ?? 0);
      const slotLight = object.userData.slotLight as OverviewSlotLightUniforms | undefined;
      state.float(slotLight?.direct.value ?? 0);
      state.float(slotLight?.reflection.value ?? 0);
      state.float(slotLight?.lateral.value ?? 0);
      state.float(slotLight?.topRail.value ?? 0);
      if (object instanceof THREE.InstancedMesh) {
        state.value(object.count);
        state.value(object.instanceMatrix.version);
        state.value(input.slotLightAttribute?.version ?? 0);
        state.value(input.neighborLightAttribute?.version ?? 0);
        state.value(input.lateralLightAttribute?.version ?? 0);
        state.value(input.topRailLightAttribute?.version ?? 0);
      }
    });
    if (!state.end()) {
      return { rendered: false, shadowStale, shadowTick };
    }
  }

  shadow.begin();
  shadow.value(light.shadow.mapSize.x);
  shadow.value(Number(renderer.shadowMap.enabled));
  shadow.floatArray(light.matrixWorld.elements);
  shadow.floatArray(light.target.matrixWorld.elements);
  scene.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh) || !object.castShadow) return;
    shadow.value(object.id);
    shadow.value(object.geometry.id);
    shadow.floatArray(object.matrixWorld.elements);
    if (object instanceof THREE.InstancedMesh) {
      shadow.value(object.count);
      shadow.value(object.instanceMatrix.version);
    }
  });
  const shadowChanged = shadow.end() || light.shadow.needsUpdate;
  const shouldUpdateShadow =
    (shadowChanged || shadowStale) && (!throttleShadow || shadowTick++ % 2 === 0);
  renderer.shadowMap.needsUpdate = shouldUpdateShadow;
  shadowStale = shouldUpdateShadow ? false : shadowStale || shadowChanged;

  if (superPerformance) renderer.render(scene, camera);
  else composer.render();

  return { rendered: true, shadowStale, shadowTick };
}
