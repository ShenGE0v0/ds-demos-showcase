import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Matrix4 } from 'three';
import { createPortal } from 'react-dom';
import { GhostButton } from '../ui';
import type { ArchiveScene } from '../../scene';
import {
  applyMistEtchDissolve,
  bindEtchMask,
  clearMistEtchStyles,
  MIST_SWITCH_DURATION_MS,
  MIST_RETURN_DURATION_MS,
  MIST_HIDE_DURATION_MS,
  clamp01,
} from '../../mist-etch-dissolve';
import { EtchMaskDefs } from './EtchMaskDefs';
import { useEtchMaskHandle } from './shared';
import { frameWidth, frameHeight, projectCover } from './cover-projection';
import styles from './DetailDemoPreview.module.css';

interface Props {
  actionTarget: HTMLSpanElement | null;
  sceneRef: RefObject<ArchiveScene>;
  slug: string;
  title: string;
  reduced: boolean;
  example: boolean;
}

const examplePage =
  '<html lang="zh"><body style="display:grid;place-items:center;background:#f3eee5"><button style="font-size:32px" onclick="this.textContent=++count">点击计数</button><script>let count=0</script></body></html>';

function animateEtch(duration: number, paint: (t: number) => void, finish: () => void) {
  const start = performance.now();
  let raf = 0;
  function stop() {
    cancelAnimationFrame(raf);
    document.removeEventListener('visibilitychange', onVisibility);
  }
  function complete() {
    stop();
    finish();
  }
  function step(now: number) {
    const t = clamp01((now - start) / duration);
    if (t >= 1 || document.hidden) {
      complete();
      return;
    }
    paint(t);
    raf = requestAnimationFrame(step);
  }
  function onVisibility() {
    if (document.hidden) complete();
  }
  document.addEventListener('visibilitychange', onVisibility);
  step(start);
  return stop;
}

function PreviewLabel({ label, reduced }: { label: string; reduced: boolean }) {
  const id = useId().replace(/:/g, '');
  const incoming = useEtchMaskHandle('preview-in-' + id, 14, 5, 71);
  const outgoing = useEtchMaskHandle('preview-out-' + id, 14, 5, 83);
  const current = useRef<HTMLSpanElement>(null);
  const old = useRef<HTMLSpanElement>(null);
  const previous = useRef('');
  useLayoutEffect(() => {
    const el = current.current!,
      prior = old.current!;
    const from = previous.current;
    previous.current = label;
    if (reduced || document.hidden || from === label) return;
    const a = incoming.getHandle(),
      b = outgoing.getHandle();
    bindEtchMask(el, a);
    if (from) {
      prior.textContent = from;
      bindEtchMask(prior, b);
    }
    function clear() {
      clearMistEtchStyles(el);
      clearMistEtchStyles(prior);
      prior.textContent = '';
    }
    const stop = animateEtch(
      from ? MIST_SWITCH_DURATION_MS : MIST_RETURN_DURATION_MS,
      (t) => {
        if (from) applyMistEtchDissolve(prior, b, clamp01(t / 0.62), true, 'text', 'switch');
        applyMistEtchDissolve(
          el,
          a,
          from ? clamp01((t - 0.14) / 0.86) : t,
          false,
          'text',
          from ? 'switch' : 'state',
        );
      },
      clear,
    );
    return () => {
      stop();
      clear();
    };
  }, [label, reduced, incoming, outgoing]);
  return (
    <>
      <EtchMaskDefs masks={[incoming, outgoing]} />
      <span className={styles.label} aria-hidden="true">
        <span ref={old} />
        <span ref={current}>{label}</span>
      </span>
    </>
  );
}

export function DetailDemoPreview({
  sceneRef,
  slug,
  title,
  reduced,
  example,
  actionTarget,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const mask = useEtchMaskHandle('demo-' + useId().replace(/:/g, ''), 28, 16, 317);
  const [phase, setPhase] = useState<
    'waiting' | 'loading' | 'ready' | 'closing' | 'stopped' | 'timeout'
  >('waiting');
  const [visible, setVisible] = useState(false);
  const running = phase === 'loading' || phase === 'ready';
  const closing = phase === 'closing';
  const progress = useRef(0);

  useLayoutEffect(() => {
    const node = root.current!;
    const matrix = new Matrix4(),
      previous = new Matrix4().multiplyScalar(0);
    let raf = 0,
      shown = false;
    let parkedFrames = 0;
    function follow() {
      const scene = sceneRef.current;
      const group = scene?.detailCoverGroup;
      // 就位标记允许镜头还剩少量行程。等位移与注视点都收敛，并让最后一帧先上屏。
      if (parkedFrames < 2) {
        const parked =
          scene &&
          scene.container.dataset.detailSettled === 'true' &&
          scene.detail === 1 &&
          (!scene.motion.detailTransition ||
            (scene.detailCameraMove.value >= 0.999 && scene.detailCameraAimMove.value >= 0.999));
        if (!parked || !scene.targetDetail || scene.dragging || document.hidden) {
          parkedFrames = 0;
          raf = requestAnimationFrame(follow);
          return;
        }
      }
      const show = !!(
        scene &&
        scene.targetDetail &&
        group?.visible &&
        scene.detailCoverBoundIndex === scene.selectedIndex &&
        scene.data.records[scene.selectedIndex]?.id === slug &&
        scene.detailCoverDissolveMode === 'visible' &&
        projectCover(
          matrix,
          scene.container.clientWidth,
          scene.container.clientHeight,
          scene.camera.projectionMatrix,
          scene.camera.matrixWorldInverse,
          group.matrixWorld,
        )
      );
      if (parkedFrames < 2) {
        parkedFrames = show ? parkedFrames + 1 : 0;
        if (parkedFrames === 2) setPhase('stopped');
      }
      if (show !== shown) {
        shown = show;
        setVisible(show);
      }
      if (show && !previous.equals(matrix)) {
        node.style.transform = 'matrix3d(' + matrix.elements.join(',') + ')';
        previous.copy(matrix);
      }
      raf = requestAnimationFrame(follow);
    }
    follow();
    return () => cancelAnimationFrame(raf);
  }, [sceneRef, slug]);

  useEffect(() => {
    if (phase !== 'loading') return;
    const timer = setTimeout(() => setPhase('timeout'), 20000);
    return () => clearTimeout(timer);
  }, [phase]);

  useLayoutEffect(() => {
    const loading = phase === 'loading';
    const el = loading ? line.current : surface.current;
    if (!el) return;
    el.inert = closing;
    const finish = () => {
      clearMistEtchStyles(el);
      progress.current = closing || loading ? 0 : 1;
      if (closing) setPhase('stopped');
    };
    if (!visible || reduced || document.hidden) {
      finish();
      return;
    }
    const handle = mask.getHandle();
    bindEtchMask(el, handle);
    const start = loading ? 0 : progress.current;
    const distance = closing ? start : 1 - start;
    if (!distance) {
      finish();
      return;
    }
    const stop = animateEtch(
      distance *
        (loading
          ? MIST_RETURN_DURATION_MS
          : closing
            ? MIST_HIDE_DURATION_MS
            : MIST_SWITCH_DURATION_MS),
      (t) => {
        const value = closing ? start * (1 - t) : start + distance * t;
        if (!loading) progress.current = value;
        applyMistEtchDissolve(
          el,
          handle,
          closing ? 1 - value : value,
          closing,
          'cover',
          loading || closing ? 'state' : 'switch',
        );
      },
      finish,
    );
    return () => {
      stop();
      clearMistEtchStyles(el);
    };
  }, [phase, visible, reduced, mask, closing]);

  const label = running ? '收起预览' : phase === 'timeout' ? '重试预览' : '显示预览';
  const action = (
    <GhostButton
      className={styles.toggle}
      aria-expanded={running}
      aria-label={label}
      onClick={() =>
        setPhase(
          closing ? 'ready' : phase === 'ready' ? 'closing' : running ? 'stopped' : 'loading',
        )
      }
    >
      <PreviewLabel label={label + (running ? ' ↑' : ' ↓')} reduced={reduced} />
    </GhostButton>
  );
  return (
    <div
      ref={root}
      className={styles.root}
      style={{ width: frameWidth, height: frameHeight, visibility: visible ? 'visible' : 'hidden' }}
      data-reduced={reduced}
    >
      <EtchMaskDefs masks={[mask]} />
      {phase !== 'waiting' && (actionTarget ? createPortal(action, actionTarget) : action)}
      {phase === 'timeout' && (
        <span className="sr-only" role="status">
          预览加载超时
        </span>
      )}
      {(running || closing) && (
        <div className={styles.clip}>
          {phase === 'loading' && (
            <div ref={line} role="status" aria-label="正在加载作品" className={styles.loading}>
              <span />
            </div>
          )}
          <div
            ref={surface}
            className={styles.surface}
            style={{
              visibility: (phase === 'ready' || closing) && visible ? 'inherit' : 'hidden',
              pointerEvents: closing ? 'none' : undefined,
            }}
          >
            <iframe
              title={title + ' 交互预览'}
              src={example ? undefined : '/preview/' + encodeURIComponent(slug) + '/'}
              srcDoc={example ? examplePage : undefined}
              sandbox="allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock"
              allowFullScreen
              onLoad={() => setPhase((current) => (current === 'loading' ? 'ready' : current))}
            />
          </div>
        </div>
      )}
    </div>
  );
}
