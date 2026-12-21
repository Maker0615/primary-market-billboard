// 一周速览 · 文章弹窗：交易观察 / 监管动态 / 资金流向共用同一套“正文 + 关键声音 + 来源”版式。
import { ArrowUpRight, Landmark, Megaphone, Share2, Waves } from 'lucide-react';
import type { WeeklyArticleEntry, WeeklyMarket } from '../lib/weekly';

const dmy = (iso: string) => iso.slice(5).replace('-', '/');
const safeHttp = (url: string) => (/^https?:\/\//i.test(url) ? url : undefined);
const KIND_ICONS = { trade: Megaphone, exchange: Landmark, funding: Waves };
const MARKET_LABEL: Record<WeeklyMarket, string> = { CN: '中国', US: '美国', HK: '香港' };

export default function WeeklyArticleDialog({ article, onClose, onShare, onOpenArchive }: {
  article: WeeklyArticleEntry;
  onClose: () => void;
  onShare: () => void;
  onOpenArchive: () => void;
}) {
  const voices = article.voices ?? [];
  const sources = article.sources ?? [];
  const KindIcon = KIND_ICONS[article.kind] ?? Megaphone;
  const titleId = `weekly-report-title-${article.id}`;
  const dekId = `weekly-report-dek-${article.id}`;
  return (
    <div className="modal-mask weekly-report-mask" onClick={onClose}>
      <article
        className={`modal weekly-report-modal article-modal article-modal-${article.kind}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={dekId}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head weekly-report-head article-head">
          <span className={`modal-title article-kind article-kind-${article.kind}`}>
            <KindIcon size={16} strokeWidth={1.9} aria-hidden="true" />
            {article.label}
          </span>
          <span className="weekly-report-date">{dmy(article.weekStart)}–{dmy(article.weekEnd)}</span>
          <button type="button" className="modal-share article-share-btn" onClick={onShare} aria-label="分享这篇文章" title="分享文章">
            <Share2 size={13} strokeWidth={1.8} aria-hidden="true" />
            <span>分享</span>
          </button>
          <button type="button" className="modal-close" onClick={onClose} aria-label="关闭文章" autoFocus>✕</button>
        </div>
        <div className="modal-body weekly-report-body">
          <header className="weekly-report-header">
            <h2 id={titleId} className="weekly-report-headline">
              <KindIcon className="weekly-report-horn" size={30} strokeWidth={2} aria-hidden="true" />
              <span>{article.headline}</span>
            </h2>
            <p id={dekId} className="weekly-report-dek">{article.dek}</p>
            <div className="weekly-report-byline">
              <span>Primary Market Billboard</span>
            </div>
          </header>
          <div className="weekly-report-content">
            {article.body.map((paragraph, i) => (
              <p key={i}>{paragraph}</p>
            ))}
          </div>
          {voices.length > 0 && (
            <section className="weekly-report-voices" aria-labelledby={`${titleId}-voices`}>
              <h3 id={`${titleId}-voices`} className="weekly-report-section-title">{article.voicesTitle || '关键声音'}</h3>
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
                      {s.market && <span className="weekly-report-source-mkt">{MARKET_LABEL[s.market]}</span>}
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
            {article.kind === 'trade' ? (
              <>
                <span>口径：公开披露融资额折算为美元；部分为估算或合并轮次金额。</span>
                <span>本文由系统基于本周项目库与公开报道整理，仅作数据观察。</span>
              </>
            ) : (
              <span>本文由系统基于本周公开报道整理，仅作信息交流，不构成投资建议。</span>
            )}
          </footer>
          <button type="button" className="weekly-report-more" onClick={onOpenArchive}>
            查看全部行业动态 <ArrowUpRight size={14} strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>
      </article>
    </div>
  );
}
