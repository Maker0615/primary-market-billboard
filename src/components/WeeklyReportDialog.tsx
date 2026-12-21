// 一周速览 · 周报弹窗：每周更新时生成的媒体文风综述，让用户读一篇就知道本周市场冷暖。
import { useMemo } from 'react';
import { Flame, Megaphone } from 'lucide-react';
import { weekGlance } from '../lib/stats';
import { buildFallbackWeeklyReport, weeklyReportFor } from '../lib/weekly';

const dmy = (iso: string) => iso.slice(5).replace('-', '/');

export default function WeeklyReportDialog({ onClose }: { onClose: () => void }) {
  const g = useMemo(() => weekGlance(), []);
  // 当前周已有生成的周报就用它；周报缺失或跨周时退回由本周数据实时拼出的兜底综述。
  const report = useMemo(() => weeklyReportFor(g) ?? buildFallbackWeeklyReport(g), [g]);
  const voices = report.voices ?? [];
  const sources = report.sources ?? [];
  const safeHttp = (url: string) => (/^https?:\/\//i.test(url) ? url : undefined);

  return (
    <div className="modal-mask weekly-report-mask" onClick={onClose}>
      <article
        className="modal weekly-report-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="weekly-report-title"
        aria-describedby="weekly-report-dek"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head weekly-report-head">
          <span className="modal-title">一周速览</span>
          <span className="weekly-report-date">{dmy(report.weekStart)}–{dmy(report.weekEnd)}</span>
          <button type="button" className="modal-close" onClick={onClose} aria-label="关闭本周综述" autoFocus>✕</button>
        </div>
        <div className="modal-body weekly-report-body">
          <header className="weekly-report-header">
            <div className="weekly-report-meta">
              <Flame size={15} strokeWidth={1.8} fill="currentColor" aria-hidden="true" />
              <span>本周融资观察</span>
            </div>
            <h2 id="weekly-report-title" className="weekly-report-headline">
              <Megaphone className="weekly-report-horn" size={30} strokeWidth={2} aria-hidden="true" />
              <span>{report.headline}</span>
            </h2>
            <p id="weekly-report-dek" className="weekly-report-dek">{report.dek}</p>
            <div className="weekly-report-byline">
              <span>Primary Market Billboard</span>
              <span>数据截至 {dmy(report.asOf)}</span>
            </div>
          </header>
          <div className="weekly-report-content">
            {report.body.map((paragraph, i) => (
              <p key={i}>{paragraph}</p>
            ))}
          </div>
          {voices.length > 0 && (
            <section className="weekly-report-voices" aria-labelledby="weekly-report-voices-title">
              <h3 id="weekly-report-voices-title" className="weekly-report-section-title">投资人与产业观点</h3>
              <div className="weekly-report-voice-grid">
                {voices.map((v, i) => {
                  const href = safeHttp(v.url);
                  return (
                    <figure key={`${v.name}-${i}`} className="weekly-report-voice">
                      <blockquote className="weekly-report-voice-quote">“{v.view}”</blockquote>
                      {v.context && <div className="weekly-report-voice-context">{v.context}</div>}
                      <figcaption className="weekly-report-voice-by">
                        <span className="weekly-report-voice-name">{v.name}</span>
                        <span className="weekly-report-voice-title">{v.title}</span>
                      </figcaption>
                      {href ? (
                        <a className="weekly-report-voice-source" href={href} target="_blank" rel="noopener noreferrer">
                          {v.sourceLabel}{v.date ? ` · ${dmy(v.date)}` : ''}{v.note ? ` · ${v.note}` : ''} ↗
                        </a>
                      ) : (
                        <span className="weekly-report-voice-source">
                          {v.sourceLabel}{v.date ? ` · ${dmy(v.date)}` : ''}{v.note ? ` · ${v.note}` : ''}
                        </span>
                      )}
                    </figure>
                  );
                })}
              </div>
            </section>
          )}
          {sources.length > 0 && (
            <section className="weekly-report-sources" aria-label="公开报道来源">
              <h3 className="weekly-report-section-title">公开报道来源</h3>
              <ol className="weekly-report-source-list">
                {sources.map((s, i) => {
                  const href = safeHttp(s.url);
                  return (
                    <li key={`${s.url}-${i}`}>
                      {href ? (
                        <a href={href} target="_blank" rel="noopener noreferrer">{s.label}</a>
                      ) : (
                        <span>{s.label}</span>
                      )}
                      {s.date && <span className="weekly-report-source-date"> · {dmy(s.date)}</span>}
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
          <footer className="weekly-report-foot">
            <span>口径：公开披露融资额折算为美元；部分为估算或合并轮次金额。</span>
            <span>本文由系统基于本周项目库与公开报道整理，仅作数据观察。</span>
          </footer>
        </div>
      </article>
    </div>
  );
}
