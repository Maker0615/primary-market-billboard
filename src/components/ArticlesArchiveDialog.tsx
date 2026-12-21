// 行业动态 · 全部往期文章列表：按周区间倒序（最新在前），每周三篇固定为交易观察、监管动态、资金流向。
import { ChevronRight, Landmark, Megaphone, Waves } from 'lucide-react';
import type { WeeklyArticleEntry } from '../lib/weekly';

const dmy = (iso: string) => iso.slice(5).replace('-', '/');
const KIND_ICONS = { trade: Megaphone, exchange: Landmark, funding: Waves };

export default function ArticlesArchiveDialog({ articles, onSelect, onClose }: {
  articles: WeeklyArticleEntry[];
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="modal-mask weekly-report-mask" onClick={onClose}>
      <article
        className="modal weekly-report-modal articles-archive-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="articles-archive-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head weekly-report-head articles-archive-head">
          <span id="articles-archive-title" className="modal-title">行业动态</span>
          <span className="weekly-report-date">{articles.length} 篇 · 最新在前</span>
          <button type="button" className="modal-close" onClick={onClose} aria-label="关闭行业动态" autoFocus>✕</button>
        </div>
        <div className="modal-body articles-archive-body">
          <p className="articles-archive-lead">每周三篇：交易观察 · 监管动态 · 资金流向</p>
          {articles.length === 0 ? (
            <p className="articles-archive-empty">暂无往期文章</p>
          ) : (
            <ol className="articles-archive-list">
              {articles.map((article) => {
                const KindIcon = KIND_ICONS[article.kind] ?? Megaphone;
                return (
                  <li key={article.id} data-article-id={article.id}>
                    <button
                      type="button"
                      className={`articles-archive-row articles-archive-row-${article.kind}`}
                      onClick={() => onSelect(article.id)}
                      aria-label={`${article.label}，${dmy(article.weekStart)}至${dmy(article.weekEnd)}：${article.headline}`}
                    >
                      <span className="articles-archive-row-top">
                        <span className={`article-kind-chip article-kind-chip-${article.kind}`}>
                          <KindIcon size={13} strokeWidth={1.9} aria-hidden="true" />
                          {article.label}
                        </span>
                        <span className="articles-archive-range">{dmy(article.weekStart)}–{dmy(article.weekEnd)}</span>
                      </span>
                      <span className="articles-archive-row-title">{article.headline}</span>
                      <span className="articles-archive-row-dek">{article.dek}</span>
                      <ChevronRight className="articles-archive-chev" size={17} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </article>
    </div>
  );
}
