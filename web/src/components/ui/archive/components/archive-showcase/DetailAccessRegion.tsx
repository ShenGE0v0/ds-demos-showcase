import { forwardRef, useImperativeHandle, useRef } from 'react';
import { GhostButton } from '../ui';

export interface DetailAccessRegionHandle {
  focusToggle: () => void;
  containsActiveElement: () => boolean;
}

export interface DetailAccessRegionProps {
  visible: boolean;
  open: boolean;
  contentId: string;
  onToggle: () => void;
  onFocusIn: () => void;
}

export const DetailAccessRegion = forwardRef<DetailAccessRegionHandle, DetailAccessRegionProps>(
  function DetailAccessRegion({ visible, open, contentId, onToggle, onFocusIn }, ref) {
    const rootRef = useRef<HTMLDivElement | null>(null);
    const toggleRef = useRef<HTMLButtonElement | null>(null);

    useImperativeHandle(
      ref,
      () => ({
        focusToggle: () => {
          toggleRef.current?.focus({ preventScroll: true });
        },
        containsActiveElement: () => Boolean(rootRef.current?.contains(document.activeElement)),
      }),
      [],
    );

    return (
      <div
        id="detail-access"
        ref={rootRef}
        className="detail-access"
        hidden={!visible}
        onFocus={onFocusIn}
      >
        <GhostButton
          id="detail-access-toggle"
          ref={toggleRef}
          aria-expanded={visible && open}
          aria-controls={contentId}
          onClick={onToggle}
        >
          {visible && open ? '收起详情' : '查看详情'}
        </GhostButton>
      </div>
    );
  },
);
