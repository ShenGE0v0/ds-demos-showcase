import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getPublicStats, getVisitStats } from '@/api';
import {
  MIST_HIDE_DURATION_MS,
  MIST_RETURN_DURATION_MS,
  MIST_SVG_NS,
  MIST_SWITCH_DURATION_MS,
  MistDissolveSurface,
  applyMistEtchDissolve,
  bindEtchMask,
  clamp01,
  clearMistEtchStyles,
  createEtchMask,
  easeMistReveal,
  easeOutQuad,
  type EtchMaskHandle,
} from '@/components/ui/mist-dissolve';

const STATS_LINE_FONT = "'MiSans', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

interface MistLaneTextProps {
  text: string;
  active: boolean;
}

/** 当前列标签切换时沿用 text/switch（520ms）的双向微粒互溶，避免整行重播或跳闪。 */
function MistLaneText({ text, active }: MistLaneTextProps) {
  const rawId = useId().replace(/:/g, '');
  const defsHostRef = useRef<HTMLSpanElement | null>(null);
  const outRef = useRef<HTMLSpanElement | null>(null);
  const inRef = useRef<HTMLSpanElement | null>(null);
  const outMaskRef = useRef<EtchMaskHandle | undefined>(undefined);
  const inMaskRef = useRef<EtchMaskHandle | undefined>(undefined);

  const activeTextRef = useRef(text);
  const rafRef = useRef(0);
  const outActiveRef = useRef(false);
  const inActiveRef = useRef(false);
  const outStartRef = useRef(0);
  const inStartRef = useRef(0);

  const outDurationMs = Math.round(MIST_SWITCH_DURATION_MS * 0.62);
  const inDelayMs = Math.round(MIST_SWITCH_DURATION_MS * 0.14);
  const inDurationMs = MIST_SWITCH_DURATION_MS - inDelayMs;

  const stopSwitch = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    outActiveRef.current = false;
    inActiveRef.current = false;
    clearMistEtchStyles(outRef.current ?? undefined);
    clearMistEtchStyles(inRef.current ?? undefined);
    if (outRef.current) {
      outRef.current.hidden = true;
      outRef.current.textContent = '';
    }
  }, []);

  useLayoutEffect(() => {
    const host = defsHostRef.current;
    if (!host) return;
    const svg = document.createElementNS(MIST_SVG_NS, 'svg');
    svg.setAttribute('class', 'clean-dissolve-defs pointer-events-none absolute h-0 w-0 overflow-hidden');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');

    const defs = document.createElementNS(MIST_SVG_NS, 'defs');
    const outMask = createEtchMask(`stats-lane-out-mist-${rawId}`, 10, 4, 293);
    const inMask = createEtchMask(`stats-lane-in-mist-${rawId}`, 10, 4, 263);
    defs.append(outMask.mask, inMask.mask);
    svg.append(defs);
    host.prepend(svg);
    outMaskRef.current = outMask;
    inMaskRef.current = inMask;

    return () => {
      stopSwitch();
      svg.remove();
      outMaskRef.current = undefined;
      inMaskRef.current = undefined;
    };
  }, [rawId, stopSwitch]);

  useEffect(() => {
    if (!active) return;
    if (activeTextRef.current === text) return;
    const prevText = activeTextRef.current;
    activeTextRef.current = text;

    const outEl = outRef.current;
    const inEl = inRef.current;
    const outMask = outMaskRef.current;
    const inMask = inMaskRef.current;
    if (!outEl || !inEl || !outMask || !inMask || prefersReducedMotion() || document.hidden) {
      stopSwitch();
      return;
    }

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }

    const now = performance.now();
    outEl.textContent = prevText;
    outEl.hidden = false;
    bindEtchMask(outEl, outMask, true);
    applyMistEtchDissolve(outEl, outMask, 0, true, 'text', 'switch');
    outActiveRef.current = true;
    outStartRef.current = now;

    bindEtchMask(inEl, inMask, false);
    applyMistEtchDissolve(inEl, inMask, 0, false, 'text', 'switch');
    inActiveRef.current = true;
    inStartRef.current = now;

    const step = (ts: number) => {
      rafRef.current = 0;
      if (outActiveRef.current) {
        const rawOut = clamp01((ts - outStartRef.current) / outDurationMs);
        applyMistEtchDissolve(outEl, outMask, easeOutQuad(rawOut), true, 'text', 'switch');
        if (rawOut >= 1) {
          outActiveRef.current = false;
          clearMistEtchStyles(outEl);
          outEl.hidden = true;
          outEl.textContent = '';
        }
      }
      if (inActiveRef.current) {
        const elapsed = ts - inStartRef.current - inDelayMs;
        const rawIn = elapsed <= 0 ? 0 : clamp01(elapsed / inDurationMs);
        applyMistEtchDissolve(inEl, inMask, easeMistReveal(rawIn), false, 'text', 'switch');
        if (rawIn >= 1) {
          inActiveRef.current = false;
          clearMistEtchStyles(inEl);
        }
      }
      if (outActiveRef.current || inActiveRef.current) {
        rafRef.current = requestAnimationFrame(step);
      }
    };

    rafRef.current = requestAnimationFrame(step);
  }, [active, inDelayMs, inDurationMs, outDurationMs, stopSwitch, text]);

  return (
    <span ref={defsHostRef} className="relative inline-grid items-center text-[#a5762f]">
      <span ref={outRef} className="col-start-1 row-start-1" aria-hidden="true" hidden />
      <span ref={inRef} className="col-start-1 row-start-1">
        {text}
      </span>
    </span>
  );
}

export function useSiteStatsLine(enabled: boolean) {
  const publicQuery = useQuery({
    queryKey: ['public-stats', 'archive-stats-line'],
    queryFn: () => getPublicStats({ credentials: 'omit' }),
    enabled,
    staleTime: 60_000,
    retry: false,
  });

  const visitQuery = useQuery({
    queryKey: ['visit-stats', 'archive-stats-line'],
    queryFn: () => getVisitStats({ credentials: 'omit' }),
    enabled,
    staleTime: 60_000,
    retry: false,
  });

  return useMemo(() => {
    const pub = publicQuery.data?.status === 200 ? publicQuery.data.data : null;
    const visit = visitQuery.data?.status === 200 ? visitQuery.data.data : null;
    if (!pub) return null;
    return {
      demoTotal: pub.demoTotal,
      classificationTotal: pub.classificationTotal,
      recentDemoTotal: pub.recentDemoTotal,
      activeSources: visit?.onlineSources?.count ?? 0,
    };
  }, [publicQuery.data, visitQuery.data]);
}

export interface ArchiveStatsLineProps {
  currentLane: string | null;
  active: boolean;
}

/** 首页底部站点概况条（当前列高亮 + 全站统计，复用封装微粒消散引擎）。 */
export function ArchiveStatsLine({ currentLane, active }: ArchiveStatsLineProps) {
  const [mounted, setMounted] = useState(active);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const lineRef = useRef<HTMLParagraphElement | null>(null);
  const surfaceRef = useRef<MistDissolveSurface | null>(null);
  const heldLaneRef = useRef(currentLane ?? '精选');

  if (active) {
    heldLaneRef.current = currentLane ?? '精选';
    if (!mounted) {
      setMounted(true);
    }
  }

  const stats = useSiteStatsLine(active || mounted);
  const hasStats = stats !== null;

  useLayoutEffect(() => {
    if (!mounted || !hasStats) return;
    const hostEl = hostRef.current;
    const lineEl = lineRef.current;
    if (!hostEl || !lineEl) return;

    const surface = new MistDissolveSurface({
      svgHost: hostEl,
      blocks: [
        {
          el: lineEl,
          variant: 'text',
          cols: 10,
          rows: 4,
          delay: 0,
          span: 1,
          hideDelay: 0,
          hideSpan: 1,
        },
      ],
      revealDuration: MIST_RETURN_DURATION_MS,
      hideDuration: MIST_HIDE_DURATION_MS,
      mode: 'state',
    });
    surfaceRef.current = surface;

    return () => {
      surface.dispose();
      surfaceRef.current = null;
    };
  }, [hasStats, mounted]);

  useLayoutEffect(() => {
    if (!mounted || !hasStats) return;
    const surface = surfaceRef.current;
    const lineEl = lineRef.current;
    if (!surface || !lineEl) return;

    const animated = !prefersReducedMotion();
    if (active) {
      lineEl.style.removeProperty('opacity');
      surface.reveal(animated);
      return;
    }

    surface.hide(animated, () => {
      if (lineRef.current) {
        lineRef.current.style.opacity = '0';
      }
      setMounted(false);
    });
  }, [active, hasStats, mounted]);

  if (!mounted || !stats) return null;

  const laneLabel = active ? (currentLane ?? '精选') : heldLaneRef.current;
  const summaryParts = [
    `${stats.demoTotal} Demo`,
    `${stats.classificationTotal} 标签值`,
    `${stats.recentDemoTotal} 近 7 天`,
    `${stats.activeSources} 活跃来源`,
  ];

  return (
    <div
      ref={hostRef}
      className="pointer-events-none absolute bottom-4 left-1/2 z-20 hidden -translate-x-1/2 md:block"
    >
      <p
        ref={lineRef}
        data-testid="archive-stats-line"
        aria-label="站点概况"
        className="m-0 flex items-center gap-2 whitespace-nowrap text-base font-bold tracking-[0.04em] text-[#171410]"
        style={{ fontFamily: STATS_LINE_FONT }}
      >
        <MistLaneText text={laneLabel} active={active} />
        {summaryParts.map((part) => (
          <span key={part} className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="text-[#c9c0b4]">
              |
            </span>
            <span>{part}</span>
          </span>
        ))}
      </p>
    </div>
  );
}
