// 口径说明：把长脚注收进 ⓘ，点按展开（默认收起）
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';
import { AUTO_HIDE_MS, shieldNextClick } from '../lib/overlayDismiss';

export function InfoTip({ label, children, up = false, small = false }: { label: string; children: ReactNode; up?: boolean; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLSpanElement>(null);

  // 桌面、触屏统一：点开后 2 秒自动消失；点空白先收起且不让背景同时响应。
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => setOpen(false), AUTO_HIDE_MS);
    const onDown = (ev: PointerEvent) => {
      if (ev.target instanceof Node && (btnRef.current?.contains(ev.target) || popRef.current?.contains(ev.target))) return;
      setOpen(false);
      shieldNextClick();
    };
    const close = () => setOpen(false);
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const place = () => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxWidth = Math.min(280, vw - 24);
    const left = Math.max(12, Math.min(r.left - 8, vw - maxWidth - 12));
    const above = vh - r.bottom < 132 && r.top > vh - r.bottom;
    setPos(above ? { left, bottom: vh - r.top + 8, maxWidth } : { left, top: r.bottom + 8, maxWidth });
  };

  return (
    <span className={`info-tip${up ? ' info-tip-up' : ''}${small ? ' info-tip-sm' : ''}`}>
      <button
        ref={btnRef}
        type="button"
        className="info-btn"
        aria-label={label}
        title={label}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          if (small && !open) place();
          setOpen((v) => !v);
        }}
      >
        <Info size={13} strokeWidth={1.8} aria-hidden="true" />
      </button>
      {open && (small
        ? createPortal(<span ref={popRef} className="info-pop info-pop-float" role="note" style={pos ?? undefined}>{children}</span>, document.body)
        : <span ref={popRef} className="info-pop" role="note">{children}</span>)}
    </span>
  );
}
