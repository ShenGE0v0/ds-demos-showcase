import { useCallback, useMemo, useRef } from 'react';
import {
  buildCoverWellEtchMaskBuckets,
  buildEtchMaskBuckets,
  MIST_ETCH_STRATA,
  type EtchMaskHandle,
} from '../../mist-etch-dissolve';

export function categoryLabel(category: string | undefined): string {
  const name = (category ?? '').replace(/\s+/gu, ' ').trim();
  return name ? `分类 ${name}` : '';
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback to execCommand below when Clipboard API rejects.
  }
  const helper = document.createElement('textarea');
  const previousFocus = document.activeElement;
  helper.value = text;
  helper.readOnly = true;
  helper.style.position = 'fixed';
  helper.style.opacity = '0';
  document.body.append(helper);
  let copied = false;
  try {
    helper.select();
    copied = document.execCommand('copy');
  } catch {
    // Ignore unsupported execCommand environments.
  } finally {
    helper.remove();
    if (previousFocus instanceof HTMLElement) {
      previousFocus.focus({ preventScroll: true });
    }
  }
  return copied;
}

function useEtchMaskBucketsHandle(id: string, buckets: string[]) {
  const maskRef = useRef<SVGMaskElement | null>(null);
  const pathRefs = useRef<(SVGPathElement | null)[]>([]);
  const opacitiesRef = useRef<Float32Array>(new Float32Array(MIST_ETCH_STRATA).fill(1));

  const getHandle = useCallback((): EtchMaskHandle | undefined => {
    const mask = maskRef.current;
    if (!mask) return undefined;
    const paths: SVGPathElement[] = [];
    for (let i = 0; i < MIST_ETCH_STRATA; i++) {
      const p = pathRefs.current[i];
      if (!p) return undefined;
      paths.push(p);
    }
    return {
      id,
      mask,
      paths,
      opacities: opacitiesRef.current,
    };
  }, [id]);

  return useMemo(() => ({ id, buckets, maskRef, pathRefs, getHandle }), [id, buckets, getHandle]);
}

export function useEtchMaskHandle(id: string, cols: number, rows: number, seed: number) {
  const buckets = useMemo(() => buildEtchMaskBuckets(cols, rows, seed), [cols, rows, seed]);
  return useEtchMaskBucketsHandle(id, buckets);
}

/**
 * 构建与封面片着色器一致的 28×16 八层微蚀遮罩句柄，供详情阅读层与 `EtchMaskDefs` 共用。
 */
export function useCoverWellEtchMaskHandle(id: string) {
  const buckets = useMemo(() => buildCoverWellEtchMaskBuckets(), []);
  return useEtchMaskBucketsHandle(id, buckets);
}
