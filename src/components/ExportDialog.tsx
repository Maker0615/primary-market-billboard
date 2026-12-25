import { useEffect, useRef, useState } from 'react';
import { Check, Download, FileJson, FileSpreadsheet, Link, X } from 'lucide-react';
import {
  buildDealsCsv,
  buildDealsJson,
  downloadTextFile,
  researchSearch,
  type ResearchFilters,
} from '../lib/research';
import { DATA_ASOF, formatMoney, type Deal } from '../lib/universe';
import { amountStatus, certainPaymentUSDm, countedAmount, eventAmountUSDm, statisticDeals } from '../lib/stats';
import { WORKBENCH_LABELS, type WorkbenchView } from '../lib/workbench';
import { eventAmountDisplay } from '../lib/eventDisplay';

type ExportFormat = 'csv' | 'json';
type AmountStatus = ReturnType<typeof amountStatus>;
type Toast = { kind: 'success' | 'error'; message: string };

const STATUS_LABELS: Record<AmountStatus, string> = {
  disclosed: '已披露',
  estimated: '估算',
  undisclosed: '未披露',
};

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function ExportDialog({ rows, filters, view, onClose }: {
  rows: Deal[];
  filters: ResearchFilters;
  view: WorkbenchView;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(
    typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null,
  );
  const [format, setFormat] = useState<ExportFormat>('csv');
  const [toast, setToast] = useState<Toast | null>(null);

  const statusCounts = rows.reduce<Record<AmountStatus, number>>((counts, row) => {
    counts[amountStatus(row)] += 1;
    return counts;
  }, { disclosed: 0, estimated: 0, undisclosed: 0 });
  const totalAmount = view === 'ipo'
    ? rows.filter((row) => row.status === 'priced' || row.status === 'listed').reduce((sum, row) => sum + eventAmountUSDm(row), 0)
    : view === 'ma' ? rows.filter((row) => row.status !== 'terminated' && (row.eventSubtype === 'company_acquisition' || row.eventSubtype === 'merger')).reduce((sum, row) => sum + certainPaymentUSDm(row), 0)
      : statisticDeals(rows).reduce((sum, row) => sum + countedAmount(row), 0);
  const maAssetAmount = rows.filter((row) => row.status !== 'terminated' && !['company_acquisition', 'merger'].includes(row.eventSubtype ?? ''))
    .reduce((sum, row) => sum + certainPaymentUSDm(row), 0);
  const amountLabel = view === 'overview' ? '股权融资部分金额（其他类型见分列字段）' : view === 'ipo' ? '正式 IPO 发行募资' : view === 'ma' ? '公司并购公告对价' : '可计融资金额';

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const target = previouslyFocused.current;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
      if (target?.isConnected) target.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const focusIsOutside = !dialog.contains(active);
      if (event.shiftKey && (active === first || focusIsOutside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || focusIsOutside)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  useEffect(() => {
    if (toast?.kind !== 'success') return;
    const timer = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function copyFilterLink() {
    const search = researchSearch(filters);
    const target = new URL(`${window.location.origin}${window.location.pathname}${search}#deals`);
    const url = target.toString();
    try {
      await navigator.clipboard.writeText(url);
      setToast({ kind: 'success', message: '已复制当前筛选链接' });
    } catch {
      setToast({ kind: 'error', message: '复制失败，请检查浏览器剪贴板权限后重试' });
    }
  }

  function downloadResults() {
    const filename = `astralseek-${view}-${DATA_ASOF}.${format}`;
    if (format === 'csv') {
      downloadTextFile(filename, buildDealsCsv(rows, filters, DATA_ASOF), 'text/csv;charset=utf-8');
    } else {
      downloadTextFile(filename, buildDealsJson(rows, filters, DATA_ASOF), 'application/json;charset=utf-8');
    }
  }

  return (
    <div
      className="export-mask"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="export-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-dialog-title"
        aria-describedby="export-dialog-summary"
      >
        <div className="export-head">
          <div>
            <h2 id="export-dialog-title">导出研究结果</h2>
            <span className="export-head-note">完整结果 · 当前筛选</span>
          </div>
          <button type="button" className="export-close" onClick={onClose} aria-label="关闭导出弹窗" autoFocus>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="export-summary" id="export-dialog-summary">
          <div className="export-summary-count">
            <strong>{rows.length}</strong>
            <span>笔完整结果</span>
          </div>
          <div className="export-summary-meta">
            <span>{WORKBENCH_LABELS[view]} · {amountLabel} {formatMoney(`$${totalAmount.toFixed(1)}M`)}</span>
            {view === 'ma' && <span>资产 / BD 确定付款 {formatMoney(`$${maAssetAmount.toFixed(1)}M`)}（另列）</span>}
            <span>
              金额状态：已披露 {statusCounts.disclosed} · 估算 {statusCounts.estimated} · 未披露 {statusCounts.undisclosed}
            </span>
            <span>截至 {DATA_ASOF}</span>
          </div>
        </div>

        <div className="export-format" role="group" aria-label="导出格式">
          <button
            type="button"
            className={format === 'csv' ? 'export-format-active' : 'export-format-option'}
            onClick={() => setFormat('csv')}
            aria-pressed={format === 'csv'}
          >
            <FileSpreadsheet size={17} aria-hidden="true" />
            CSV
          </button>
          <button
            type="button"
            className={format === 'json' ? 'export-format-active' : 'export-format-option'}
            onClick={() => setFormat('json')}
            aria-pressed={format === 'json'}
          >
            <FileJson size={17} aria-hidden="true" />
            JSON
          </button>
        </div>

        <div className="export-preview">
          <div className="export-preview-title">
            <span>前 5 笔预览</span>
            <span>下载将包含全部 {rows.length} 笔</span>
          </div>
          <div className="export-preview-scroll">
            <table className="export-preview-table">
              <thead>
                <tr>
                  <th scope="col">日期</th>
                  <th scope="col">公司</th>
                  <th scope="col">轮次</th>
                  <th scope="col">金额</th>
                  <th scope="col">状态</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td className="export-preview-empty" colSpan={5}>暂无符合条件的交易</td>
                  </tr>
                ) : rows.slice(0, 5).map((deal) => {
                  const status = amountStatus(deal);
                  return (
                    <tr key={deal.id}>
                      <td>{deal.datePrecision === 'month' ? deal.date.slice(0, 7) : deal.date}</td>
                      <td>
                        <span className="export-preview-company">{deal.co}</span>
                        <span className="export-preview-market">{deal.mkt}</span>
                      </td>
                      <td>{deal.round}</td>
                      <td>{eventAmountDisplay(deal).text}</td>
                      <td>
                        <span className={`export-status export-status-${status}`}>{STATUS_LABELS[status]}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="export-actions">
          <button type="button" className="export-secondary" onClick={copyFilterLink}>
            {toast?.kind === 'success' ? <Check size={16} aria-hidden="true" /> : <Link size={16} aria-hidden="true" />}
            复制当前筛选链接
          </button>
          <button type="button" className="export-primary" onClick={downloadResults}>
            <Download size={16} aria-hidden="true" />
            下载完整 {format.toUpperCase()}
          </button>
        </div>

        {toast && (
          <div
            className={`export-toast${toast.kind === 'error' ? ' export-toast-error' : ''}`}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            aria-atomic="true"
          >
            {toast.kind === 'success' && <Check size={15} aria-hidden="true" />}
            {toast.message}
          </div>
        )}
      </div>
    </div>
  );
}

export default ExportDialog;
