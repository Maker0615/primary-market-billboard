// 分享一篇行业动态：可复制直达链接；支持系统分享（Web Share）的浏览器同时提供原生分享入口。
import { useMemo, useState } from 'react';
import { Check, Link2, Share2 } from 'lucide-react';
import type { WeeklyArticleEntry } from '../lib/weekly';

const dmy = (iso: string) => iso.slice(5).replace('-', '/');
const KIND_LABELS = { trade: '交易观察', exchange: '监管动态', funding: '资金流向' };

export default function ArticleShareDialog({ article, onClose }: {
  article: WeeklyArticleEntry;
  onClose: () => void;
}) {
  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}${window.location.pathname}?article=${encodeURIComponent(article.id)}`;
  }, [article.id]);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [canNativeShare] = useState(() => typeof navigator !== 'undefined' && typeof navigator.share === 'function');

  async function copyLink() {
    setError('');
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const input = document.getElementById('article-share-link') as HTMLInputElement | null;
        input?.select();
        if (!document.execCommand('copy')) throw new Error('copy unavailable');
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('复制失败，请选中上方链接后手动复制');
    }
  }

  async function nativeShare() {
    setError('');
    try {
      await navigator.share({ title: article.headline, text: `${article.label}｜${article.headline}`, url: shareUrl });
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setError('系统分享暂不可用，可复制上方链接分享');
    }
  }

  return (
    <div className="share-mask article-share-mask" onClick={onClose}>
      <div
        className="share-dialog article-share-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="article-share-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="share-head">
          <span id="article-share-title">分享文章</span>
          <button type="button" className="modal-close" onClick={onClose} aria-label="关闭分享">✕</button>
        </div>
        <div className="article-share-body">
          <div className={`article-share-card article-share-card-${article.kind}`}>
            <span className="article-share-brand">PRIMARY MARKET BILLBOARD</span>
            <div className="article-share-meta">
              <span className={`article-kind-chip article-kind-chip-${article.kind}`}>{KIND_LABELS[article.kind] ?? article.label}</span>
              <span>{dmy(article.weekStart)}–{dmy(article.weekEnd)}</span>
            </div>
            <h3>{article.headline}</h3>
            <p>{article.dek}</p>
            <span className="article-share-domain">astralseek.ai</span>
          </div>
          <label className="article-share-label" htmlFor="article-share-link">文章链接</label>
          <div className="article-share-link">
            <input
              id="article-share-link"
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="文章链接"
            />
            <button type="button" onClick={copyLink} aria-label={copied ? '已复制文章链接' : '复制文章链接'} title="复制文章链接">
              {copied ? <Check size={15} strokeWidth={2} /> : <Link2 size={15} strokeWidth={1.8} />}
            </button>
          </div>
          <p className="article-share-hint">打开链接会直达这篇文章；链接末尾的编号对应当前时间区间。</p>
          {error && <p className="article-share-error" role="alert">{error}</p>}
        </div>
        <div className="share-foot article-share-foot">
          {canNativeShare && (
            <button type="button" className="fnkey" onClick={nativeShare}>
              <Share2 size={12} strokeWidth={1.8} aria-hidden="true" /> 系统分享
            </button>
          )}
          <button type="button" className="fnkey fnkey-primary" onClick={copyLink}>
            {copied ? <Check size={12} strokeWidth={2} aria-hidden="true" /> : <Link2 size={12} strokeWidth={1.8} aria-hidden="true" />}
            {copied ? '已复制链接' : '复制文章链接'}
          </button>
        </div>
      </div>
    </div>
  );
}
