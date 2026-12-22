import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { useIsMobile } from '../lib/useIsMobile';
import { shieldNextClick } from '../lib/overlayDismiss';

type SelectOption = readonly [string, string];
type MenuStyle = CSSProperties & { up: boolean };

/** 桌面保留紧凑原生选择器；手机统一使用交易节奏同款浮层和荧光绿选中态。 */
export default function ResponsiveSelect({ label, value, options, onChange, desktopVariant = 'filter', className = '' }: {
  label: string;
  value: string;
  options: ReadonlyArray<SelectOption>;
  onChange: (value: string) => void;
  desktopVariant?: 'filter' | 'range';
  className?: string;
}) {
  const isMobile = useIsMobile();
  const [menu, setMenu] = useState<MenuStyle | null>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const selectedLabel = options.find(([key]) => key === value)?.[1] ?? value;

  useEffect(() => {
    if (!menu) return;
    const onDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (anchorRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return;
      setMenu(null);
      shieldNextClick();
    };
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      setMenu(null);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(null); };
    const close = () => setMenu(null);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [menu]);

  if (!isMobile) {
    const select = (
      <select
        className={desktopVariant === 'range' ? `q-range-select ${className}` : undefined}
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    );
    if (desktopVariant === 'range') return select;
    return (
      <label className={`deal-filter-select ${className}`}>
        <span className="sr-only">{label}</span>
        {select}
        <ChevronDown size={12} aria-hidden="true" />
      </label>
    );
  }

  const toggleMenu = () => {
    if (menu) { setMenu(null); return; }
    const rect = anchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const below = vh - rect.bottom;
    const up = below - 21 < 400 && rect.top > below;
    const maxHeight = Math.max(160, Math.min(400, up ? rect.top - 21 : below - 21));
    const width = Math.min(240, vw - 24);
    const right = Math.max(12, Math.min(vw - rect.right, vw - width - 12));
    setMenu(up
      ? { position: 'fixed', left: 'auto', right, bottom: vh - rect.top + 9, top: 'auto', up: true, maxHeight }
      : { position: 'fixed', left: 'auto', right, top: rect.bottom + 9, bottom: 'auto', up: false, maxHeight });
  };

  return (
    <>
      <div className={`q-range-anchor responsive-select responsive-select-${desktopVariant} ${className}`} ref={anchorRef}>
        <button
          type="button"
          className="q-range-trigger responsive-select-trigger"
          aria-label={`${label}，当前 ${selectedLabel}`}
          aria-expanded={menu !== null}
          aria-controls={id}
          aria-haspopup="dialog"
          onClick={toggleMenu}
        >
          <span>{selectedLabel}</span>
          <ChevronDown size={12} strokeWidth={2} className={menu ? 'q-range-chev-open' : ''} aria-hidden="true" />
        </button>
      </div>
      {menu && createPortal(
        <div
          ref={menuRef}
          id={id}
          className={`q-range-pop responsive-select-pop${menu.up ? ' q-range-pop-up' : ''}`}
          role="dialog"
          aria-label={label}
          style={{ position: 'fixed', left: 'auto', right: menu.right, top: menu.top, bottom: menu.bottom, maxHeight: menu.maxHeight }}
        >
          <div className="q-range-pop-head"><span className="q-range-pop-title">{label}</span></div>
          <div className="q-range-list">
            {options.map(([key, text]) => (
              <button
                key={key}
                type="button"
                className={`q-range-opt${value === key ? ' q-range-opt-on' : ''}`}
                aria-pressed={value === key}
                onClick={() => { onChange(key); setMenu(null); }}
              >
                <span>{text}</span>
              </button>
            ))}
          </div>
        </div>, document.body,
      )}
    </>
  );
}
