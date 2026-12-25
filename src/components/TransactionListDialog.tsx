import { useEffect, useRef } from 'react';
import { ChevronRight, Landmark } from 'lucide-react';
import { dealDateLabel, themeLabel, type Deal } from '../lib/universe';
import { eventStatusLabel } from '../lib/workbench';

const dmy = (iso: string) => iso.slice(5).replace('-', '/');

export default function TransactionListDialog({ title, deals, onSelect, onClose }: {
  title: string;
  deals: Deal[];
  onSelect: (deal: Deal) => void;
  onClose: () => void;
}) {
  const modalRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const modal = modalRef.current;
    const focusable = () => Array.from(modal?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])') ?? []);
    focusable()[0]?.focus({ preventScroll: true });
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', trap, true);
    return () => {
      document.removeEventListener('keydown', trap, true);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div className="modal-mask weekly-report-mask" onClick={onClose}>
      <article
        ref={modalRef}
        className="modal weekly-report-modal articles-archive-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="transaction-list-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-head weekly-report-head articles-archive-head">
          <span id="transaction-list-title" className="modal-title">{title} · {deals.length} 笔</span>
          <button type="button" className="modal-close" onClick={onClose} aria-label={`关闭${title}列表`}>✕</button>
        </div>
        <div className="modal-body articles-archive-body">
          {deals.length === 0 ? <p className="articles-archive-empty">当前条件下暂无进程中项目</p> : (
            <ol className="articles-archive-list">
              {deals.map((deal) => (
                <li key={deal.id}>
                  <button type="button" className="articles-archive-row" onClick={() => onSelect(deal)}
                    aria-label={`${deal.co}，${eventStatusLabel(deal)}，查看交易详情`}>
                    <span className="articles-archive-row-top">
                      <span className="article-kind-chip"><Landmark size={13} />{eventStatusLabel(deal)}</span>
                      <span className="articles-archive-range">{dmy(dealDateLabel(deal))}</span>
                    </span>
                    <span className="articles-archive-row-title">{deal.co}</span>
                    <span className="articles-archive-row-dek">
                      {themeLabel(deal)} · {[deal.exchange, deal.ticker].filter(Boolean).join(' / ') || '交易所与代码待披露'}
                    </span>
                    <ChevronRight className="articles-archive-chev" size={17} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      </article>
    </div>
  );
}
