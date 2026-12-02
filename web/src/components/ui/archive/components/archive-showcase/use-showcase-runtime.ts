import {
  useCallback,
  useEffect,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import type { ArchiveNavigation } from '../../archive-loop';
import type { ArchiveStore } from '../../data';
import { enableGamepad } from '../../gamepad';
import type { MotionKey, MotionPreferences } from '../../motion-preferences';
import { MIST_HIDE_DURATION_MS } from '../../mist-etch-dissolve';
import type { RenderQuality } from '../../render-quality';
import { ArchiveScene } from '../../scene';
import type { ArchiveLoadingStage } from './ArchiveLoadingContent';
import type { ArchiveStartupOverlayProps } from './ArchiveStartupOverlay';
import type { DetailCardOverlayHandle } from './DetailCardOverlay';
import { MIN_LOADING_DISPLAY_MS, MIN_READY_HOLD_MS } from './use-archive-loading-dissolve';
import type { MobileDetailSheetHandle } from './MobileDetailSheet';
import type { ModelVotesOverlayHandle } from './ModelVotesOverlay';
import { copyTextToClipboard } from './shared';
import type { ShowcaseMode } from './types';

type StartupPhase = ArchiveStartupOverlayProps['phase'];

interface RuntimeSetters {
  setDetailCardOpen: Dispatch<SetStateAction<boolean>>;
  setHoveredIndex: Dispatch<SetStateAction<number | null>>;
  setIntroActive: Dispatch<SetStateAction<boolean>>;
  setReady: Dispatch<SetStateAction<boolean>>;
  setStarted: Dispatch<SetStateAction<boolean>>;
  setStartupError: Dispatch<SetStateAction<unknown>>;
  setStartupFading: Dispatch<SetStateAction<boolean>>;
  setStartupOverlayVisible: Dispatch<SetStateAction<boolean>>;
  setStartupPhase: Dispatch<SetStateAction<StartupPhase>>;
  setStartupStage: Dispatch<SetStateAction<ArchiveLoadingStage>>;
}

interface ShowcaseRuntimeOptions {
  hasRecords: boolean;
  startupPortalTarget?: HTMLElement | null;
  stageRef: MutableRefObject<HTMLDivElement | null>;
  viewportRef: MutableRefObject<HTMLDivElement | null>;
  sceneContainerRef: MutableRefObject<HTMLDivElement | null>;
  sceneRef: MutableRefObject<ArchiveScene | null>;
  storeRef: MutableRefObject<ArchiveStore>;
  detailCardOverlayRef: MutableRefObject<DetailCardOverlayHandle | null>;
  modelVotesRef: MutableRefObject<ModelVotesOverlayHandle | null>;
  mobileSheetRef: MutableRefObject<MobileDetailSheetHandle | null>;
  activeModeRef: MutableRefObject<ShowcaseMode>;
  selectedIndexRef: MutableRefObject<number>;
  startedRef: MutableRefObject<boolean>;
  readyRef: MutableRefObject<boolean>;
  modalOpenRef: MutableRefObject<boolean>;
  skipStartupGateRef: MutableRefObject<boolean>;
  suppressAutoStartupOverlayRef: MutableRefObject<boolean>;
  loadingStartedAtRef: MutableRefObject<number>;
  controlledDetailOpenRef: MutableRefObject<boolean | undefined>;
  pendingDetailFocusRef: MutableRefObject<boolean>;
  suppressDetailCallbackRef: MutableRefObject<boolean>;
  fpsRef: MutableRefObject<number>;
  effectiveQualityRef: MutableRefObject<RenderQuality>;
  superPerformanceRef: MutableRefObject<boolean>;
  motionPrefsRef: MutableRefObject<MotionPreferences>;
  resolveAssetUrlRef: MutableRefObject<(path: string) => string>;
  onReadyRef: MutableRefObject<(() => void) | undefined>;
  onStartupStageChangeRef: MutableRefObject<((stage: ArchiveLoadingStage) => void) | undefined>;
  onStartupExitRef: MutableRefObject<(() => void) | undefined>;
  onErrorRef: MutableRefObject<((error: unknown) => void) | undefined>;
  onDetailOpenChangeRef: MutableRefObject<((open: boolean) => void) | undefined>;
  onCopyPromptRef: MutableRefObject<
    | ((text: string, record: ArchiveStore['records'][number]) => Promise<boolean> | boolean | void)
    | undefined
  >;
  setters: RuntimeSetters;
  motionActive: (key: MotionKey) => boolean;
  notify: (message: string) => void;
  prewarmDatasetProviders: () => void;
  returnFocusToScene: () => void;
  scheduleTimeout: (fn: () => void, delayMs: number) => number;
  selectIndex: (index: number, navigation?: ArchiveNavigation) => void;
  stepColumn: (direction: number) => void;
  stepFile: (direction: number) => void;
  openFile: () => void;
}

export function useShowcaseRuntime(options: ShowcaseRuntimeOptions) {
  const {
    hasRecords,
    startupPortalTarget,
    stageRef,
    viewportRef,
    sceneContainerRef,
    sceneRef,
    storeRef,
    detailCardOverlayRef,
    modelVotesRef,
    mobileSheetRef,
    activeModeRef,
    selectedIndexRef,
    startedRef,
    readyRef,
    modalOpenRef,
    skipStartupGateRef,
    suppressAutoStartupOverlayRef,
    loadingStartedAtRef,
    controlledDetailOpenRef,
    pendingDetailFocusRef,
    suppressDetailCallbackRef,
    fpsRef,
    effectiveQualityRef,
    superPerformanceRef,
    motionPrefsRef,
    resolveAssetUrlRef,
    onReadyRef,
    onStartupStageChangeRef,
    onStartupExitRef,
    onErrorRef,
    onDetailOpenChangeRef,
    onCopyPromptRef,
    setters,
    motionActive,
    notify,
    prewarmDatasetProviders,
    returnFocusToScene,
    scheduleTimeout,
    selectIndex,
    stepColumn,
    stepFile,
    openFile,
  } = options;
  const {
    setDetailCardOpen,
    setHoveredIndex,
    setIntroActive,
    setReady,
    setStarted,
    setStartupError,
    setStartupFading,
    setStartupOverlayVisible,
    setStartupPhase,
    setStartupStage,
  } = setters;

  const completeStartup = useCallback(() => {
    if (startedRef.current || !readyRef.current) return;
    startedRef.current = true;
    setStarted(true);
    setStartupStage('ready');
    onStartupStageChangeRef.current?.('ready');
    setStartupPhase('started');
    const fade = motionActive('surfaceTransitions') ? MIST_HIDE_DURATION_MS : 0;
    setStartupFading(true);
    onStartupExitRef.current?.();
    const initialMode = activeModeRef.current;
    if (stageRef.current) stageRef.current.dataset.mode = initialMode;
    sceneRef.current?.setMode(initialMode);
    sceneRef.current?.revealImmediately();
    if (initialMode !== 'detail') sceneRef.current?.playIntro();
    if (initialMode === 'detail' && controlledDetailOpenRef.current) {
      suppressDetailCallbackRef.current = true;
      try {
        sceneRef.current?.setDetailCardOpen(true);
      } finally {
        suppressDetailCallbackRef.current = false;
      }
    }
    if (initialMode === 'archive' && !sceneRef.current?.isIntroActive) {
      modelVotesRef.current?.startIntro(false);
    }
    if (stageRef.current) stageRef.current.inert = false;
    scheduleTimeout(() => {
      const loadingElement = startupPortalTarget ?? viewportRef.current?.querySelector('#loading');
      const restoreFocus =
        Boolean(loadingElement?.contains(document.activeElement)) ||
        document.activeElement === document.body;
      setStartupOverlayVisible(false);
      setStartupFading(false);
      if (restoreFocus && activeModeRef.current === 'archive') {
        returnFocusToScene();
      }
    }, fade);
    if (initialMode !== 'detail') {
      scheduleTimeout(() => prewarmDatasetProviders(), 3500);
    }
  }, [
    activeModeRef,
    controlledDetailOpenRef,
    modelVotesRef,
    motionActive,
    onStartupExitRef,
    onStartupStageChangeRef,
    prewarmDatasetProviders,
    readyRef,
    returnFocusToScene,
    scheduleTimeout,
    sceneRef,
    setStarted,
    setStartupFading,
    setStartupOverlayVisible,
    setStartupPhase,
    setStartupStage,
    stageRef,
    startedRef,
    startupPortalTarget,
    suppressDetailCallbackRef,
    viewportRef,
  ]);

  useEffect(() => {
    if (!hasRecords) return;
    const container = sceneContainerRef.current;
    if (!container) return;
    const detailCardOverlay = detailCardOverlayRef.current;

    let cancelled = false;
    let rafId = 0;
    let frameCount = 0;
    let frameStart = performance.now();
    let lastRenderedAt = -Infinity;
    let lastFrameError = '';

    setReady(false);
    readyRef.current = false;
    setStarted(false);
    startedRef.current = false;
    setStartupPhase('loading');
    setStartupStage('model');
    onStartupStageChangeRef.current?.('model');
    setStartupOverlayVisible(!skipStartupGateRef.current || !suppressAutoStartupOverlayRef.current);
    setStartupFading(false);
    setStartupError(undefined);

    const scene = new ArchiveScene(
      container,
      undefined,
      false,
      'baseline',
      storeRef.current,
      (path) => resolveAssetUrlRef.current(path),
    );
    sceneRef.current = scene;

    scene.onSelect = (index, cell) => {
      if (activeModeRef.current !== 'archive' || modalOpenRef.current) {
        return;
      }
      selectIndex(index, cell ? { cell } : undefined);
    };
    scene.onOpen = (index) => {
      if (activeModeRef.current !== 'archive' || modalOpenRef.current) {
        return;
      }
      if (index !== selectedIndexRef.current) selectIndex(index);
      openFile();
    };
    scene.onHover = (index) => {
      if (activeModeRef.current !== 'archive' || modalOpenRef.current) {
        setHoveredIndex(null);
        return;
      }
      setHoveredIndex(index);
    };
    scene.onNavigate = (axis, direction) => {
      if (activeModeRef.current !== 'archive' || modalOpenRef.current) {
        return;
      }
      if (axis === 'lane') stepColumn(direction);
      else stepFile(direction);
    };
    scene.onIntroChange = (active) => {
      setIntroActive(active);
      if (!startedRef.current) return;
      if (activeModeRef.current === 'archive') {
        if (active) {
          modelVotesRef.current?.startIntro(motionActive('surfaceTransitions'));
        } else {
          modelVotesRef.current?.interruptIntro();
        }
      }
    };
    scene.onDetailCardOpenChange = () => {
      if (suppressDetailCallbackRef.current) return;
      const nextOpen = scene.isDetailCardOpen;
      if (controlledDetailOpenRef.current === undefined) {
        setDetailCardOpen(nextOpen);
        onDetailOpenChangeRef.current?.(nextOpen);
      } else {
        onDetailOpenChangeRef.current?.(nextOpen);
        scheduleTimeout(() => {
          const expected = controlledDetailOpenRef.current;
          if (expected === undefined || sceneRef.current !== scene) {
            return;
          }
          if (scene.isDetailCardOpen !== Boolean(expected)) {
            suppressDetailCallbackRef.current = true;
            try {
              scene.setDetailCardOpen(Boolean(expected));
            } finally {
              suppressDetailCallbackRef.current = false;
            }
          }
          setDetailCardOpen(Boolean(expected));
        }, 0);
      }
    };
    scene.onCopyPrompt = async (text) => {
      const targetRecord = storeRef.current.records[selectedIndexRef.current];
      let copied: boolean;
      try {
        if (onCopyPromptRef.current && targetRecord) {
          const result = await onCopyPromptRef.current(text, targetRecord);
          copied = result === undefined ? await copyTextToClipboard(text) : Boolean(result);
        } else {
          copied = await copyTextToClipboard(text);
        }
      } catch {
        copied = false;
      }
      if (copied && targetRecord) {
        mobileSheetRef.current?.showCopiedFeedback(targetRecord);
      }
      notify(copied ? '已复制第一轮提示词' : '复制失败，请检查浏览器剪贴板权限');
      return copied;
    };
    scene.onCopySelection = async (text) => {
      const copied = await copyTextToClipboard(text);
      notify(copied ? '已复制选中文本' : '复制失败，请检查浏览器剪贴板权限');
      return copied;
    };
    scene.onDetailCardProjection = (projection) => {
      detailCardOverlayRef.current?.applyProjection(projection);
    };

    const frameInterval = () => {
      const cap = effectiveQualityRef.current.frameRate;
      if (!cap) return 0;
      const focused = typeof document.hasFocus !== 'function' || document.hasFocus();
      if (!focused && !document.hidden) {
        return 1000 / Math.min(cap, 20);
      }
      if (!document.hidden) {
        if (scene.isSettled && !scene.isIdle) {
          return 1000 / Math.min(cap, 10);
        }
        if (scene.isIdle) {
          return 1000 / Math.min(cap, 15);
        }
      }
      return 1000 / cap;
    };

    const frame = (milliseconds: number) => {
      if (cancelled) return;
      try {
        if (!document.hidden) {
          const interval = frameInterval();
          const elapsed = milliseconds - lastRenderedAt;
          const tolerance = 1.5;
          if (elapsed >= interval - tolerance) {
            lastRenderedAt =
              interval > 0 && Number.isFinite(elapsed)
                ? lastRenderedAt +
                  Math.max(1, Math.floor((elapsed + tolerance) / interval)) * interval
                : milliseconds;
            scene.update(milliseconds / 1000);
            lastFrameError = '';
            if (
              activeModeRef.current === 'detail' &&
              pendingDetailFocusRef.current &&
              scene.detailVisibility >= 0.1 &&
              !modalOpenRef.current
            ) {
              if (!container.closest('[inert]')) {
                container.focus({ preventScroll: true });
                if (document.activeElement === container) {
                  pendingDetailFocusRef.current = false;
                }
              }
            }
            frameCount++;
            if (milliseconds - frameStart > 1000) {
              const nextFps = (frameCount * 1000) / (milliseconds - frameStart);
              fpsRef.current = nextFps;
              frameStart = milliseconds;
              frameCount = 0;
              container.dataset.fps = String(Math.round(nextFps));
            }
          }
        }
      } catch (error) {
        const key = error instanceof Error ? `${error.name}:${error.message}` : String(error);
        if (key !== lastFrameError) {
          lastFrameError = key;
          console.error('[archive] 渲染帧更新异常，已保持循环继续运行。', error);
        }
      } finally {
        if (!cancelled) {
          rafId = requestAnimationFrame(frame);
        }
      }
    };

    const wakeScene = () => scene.wake();
    container.addEventListener('pointermove', wakeScene, { passive: true });
    const wakeEvents = ['pointerdown', 'keydown', 'wheel'] as const;
    for (const type of wakeEvents) {
      document.addEventListener(type, wakeScene, {
        passive: true,
        capture: true,
      });
    }

    const cleanupGamepad = enableGamepad();

    void (async () => {
      try {
        await scene.load();
        if (cancelled) return;
        modelVotesRef.current?.resize();
        scene.setMotion(motionPrefsRef.current);
        scene.setSuperPerformance(superPerformanceRef.current);
        scene.setQuality(effectiveQualityRef.current);
        scene.select(selectedIndexRef.current);
        if (activeModeRef.current !== 'detail') {
          setStartupStage('warmup');
          onStartupStageChangeRef.current?.('warmup');
          await scene.warmUpOverview();
        }
        if (cancelled) return;
        readyRef.current = true;
        setReady(true);
        frameStart = performance.now();
        frameCount = 0;
        lastRenderedAt = -Infinity;
        rafId = requestAnimationFrame(frame);
        if (skipStartupGateRef.current) {
          const shouldHold = motionActive('surfaceTransitions') && !document.hidden;
          const elapsed = performance.now() - loadingStartedAtRef.current;
          const holdMs = shouldHold
            ? Math.max(MIN_LOADING_DISPLAY_MS - elapsed, MIN_READY_HOLD_MS)
            : 0;
          if (holdMs > 0) {
            setStartupStage('ready');
            onStartupStageChangeRef.current?.('ready');
            scheduleTimeout(() => {
              if (!cancelled) completeStartup();
            }, holdMs);
          } else {
            completeStartup();
          }
        } else {
          setStartupStage('ready');
          onStartupStageChangeRef.current?.('ready');
          setStartupPhase('waiting');
        }
        onReadyRef.current?.();
      } catch (error) {
        if (cancelled) return;
        console.error(error);
        setStartupError(error);
        setStartupPhase('error');
        setStartupOverlayVisible(true);
        onErrorRef.current?.(error);
      }
    })();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      detailCardOverlay?.applyProjection(null);
      cleanupGamepad();
      container.removeEventListener('pointermove', wakeScene);
      for (const type of wakeEvents) {
        document.removeEventListener(type, wakeScene, {
          capture: true,
        });
      }
      scene.dispose();
      if (sceneRef.current === scene) {
        sceneRef.current = null;
      }
    };
  }, [
    activeModeRef,
    completeStartup,
    effectiveQualityRef,
    fpsRef,
    hasRecords,
    loadingStartedAtRef,
    modalOpenRef,
    modelVotesRef,
    mobileSheetRef,
    motionActive,
    motionPrefsRef,
    notify,
    onCopyPromptRef,
    onDetailOpenChangeRef,
    onErrorRef,
    onReadyRef,
    onStartupExitRef,
    onStartupStageChangeRef,
    openFile,
    pendingDetailFocusRef,
    readyRef,
    resolveAssetUrlRef,
    sceneContainerRef,
    sceneRef,
    scheduleTimeout,
    selectIndex,
    selectedIndexRef,
    setDetailCardOpen,
    setHoveredIndex,
    setIntroActive,
    setReady,
    setStarted,
    setStartupError,
    setStartupFading,
    setStartupOverlayVisible,
    setStartupPhase,
    setStartupStage,
    skipStartupGateRef,
    startedRef,
    stepColumn,
    stepFile,
    storeRef,
    superPerformanceRef,
    suppressAutoStartupOverlayRef,
    suppressDetailCallbackRef,
    controlledDetailOpenRef,
    detailCardOverlayRef,
  ]);

  return { completeStartup };
}
