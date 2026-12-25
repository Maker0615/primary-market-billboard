import { WORKBENCH_LABELS, type WorkbenchView } from '../lib/workbench';

export function WorkbenchNav({ view, onChange }: { view: WorkbenchView; onChange: (view: WorkbenchView) => void }) {
  return (
    <nav className="workbench-nav summary-type-nav" aria-label="交易类型">
      {(Object.keys(WORKBENCH_LABELS) as WorkbenchView[]).map((key) => (
        <button
          key={key}
          type="button"
          className={`workbench-tab${view === key ? ' workbench-tab-on' : ''}`}
          aria-pressed={view === key}
          onClick={() => onChange(key)}
        >
          {WORKBENCH_LABELS[key]}
        </button>
      ))}
    </nav>
  );
}
