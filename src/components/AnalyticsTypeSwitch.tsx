import type { DealEventType } from '../lib/universe';

const OPTIONS = [
  ['financing', '股权融资'],
  ['ipo', 'IPO'],
  ['ma', '收并购'],
] as const;

/** ANALYTICS 的局部类型切换；与 SUMMARY 共用同一事件状态，但不含“总览”。 */
export default function AnalyticsTypeSwitch({ view, onChange }: {
  view: DealEventType;
  onChange: (view: DealEventType) => void;
}) {
  return (
    <nav className="workbench-nav analytics-type-switch" aria-label="ANALYTICS 交易类型">
      {OPTIONS.map(([key, label]) => (
        <button
          key={key}
          type="button"
          className={`workbench-tab${view === key ? ' workbench-tab-on' : ''}`}
          aria-pressed={view === key}
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}
