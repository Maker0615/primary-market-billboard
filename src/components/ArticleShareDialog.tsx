// 分享一篇行业动态：可复制直达链接；也可生成并保存/系统分享当前主题的 PNG 分享图。
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, DollarSign, Download, Landmark, Link2, Megaphone, Share2 } from 'lucide-react';
import type { WeeklyArticleEntry } from '../lib/weekly';
import { getTheme } from '../lib/theme';
import BrandMark from './BrandMark';

const dmy = (iso: string) => iso.slice(5).replace('-', '/');
const KIND_LABELS = { trade: '交易观察', exchange: '监管动态', funding: '资金流向' } as const;
const KIND_ICONS = { trade: Megaphone, exchange: Landmark, funding: DollarSign } as const;

// 导出 PNG 时 foreignObject 无法加载页面 CSS / Web Font，所以分享图自持一套样式并用本地字体栈。
const ARTICLE_POSTER_CSS = `
.article-poster {
  width: 600px; box-sizing: border-box; padding: 24px 26px 22px;
  overflow: hidden; border-radius: 16px; border: 1px solid var(--ap-border);
  background: var(--ap-bg); color: var(--ap-ink); text-align: left;
  --ap-bg: #ffffff; --ap-ink: #000000; --ap-body: #383838; --ap-muted: #5b5b5b;
  --ap-line: #e6e6e6; --ap-accent: #2b6d17; --ap-dot: rgba(43, 109, 23, 0.45);
  --ap-border: rgba(43, 109, 23, 0.28);
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;
}
.article-poster.ap-dark {
  --ap-bg: #111111; --ap-ink: #ffffff; --ap-body: rgba(255, 255, 255, 0.78);
  --ap-muted: rgba(255, 255, 255, 0.56); --ap-line: rgba(255, 255, 255, 0.14);
  --ap-accent: #bcff2f; --ap-dot: rgba(188, 255, 47, 0.48);
  --ap-border: rgba(188, 255, 47, 0.36);
}
.article-poster * { box-sizing: border-box; }
.ap-brand { display: flex; align-items: center; gap: 8px; }
.ap-mark { width: 18px; height: 18px; flex-shrink: 0; color: var(--ap-accent); }
.ap-brand-name { color: var(--ap-accent); font-size: 12px; font-weight: 800; letter-spacing: 0.09em; }
.ap-brand-url { margin-left: auto; color: var(--ap-muted); font-size: 11px; letter-spacing: 0.02em; }
.ap-meta { display: flex; align-items: center; gap: 8px; margin-top: 24px; color: var(--ap-muted); font-size: 12px; line-height: 1.5; letter-spacing: 0.02em; }
.ap-kind { display: inline-flex; align-items: center; gap: 5px; color: var(--ap-accent); font-weight: 700; letter-spacing: 0.04em; }
.ap-kind svg { width: 13px; height: 13px; flex-shrink: 0; }
.ap-headline { margin: 10px 0 12px; color: var(--ap-ink); font-size: 30px; line-height: 1.38; font-weight: 800; letter-spacing: -0.02em; text-wrap: balance; }
.ap-dek { margin: 0; color: var(--ap-body); font-size: 14.5px; line-height: 1.82; letter-spacing: 0.01em; }
.ap-rule { height: 1px; margin: 20px 0 12px; background: var(--ap-line); }
.ap-foot { display: flex; align-items: flex-end; gap: 14px; color: var(--ap-muted); font-size: 11px; line-height: 1.55; letter-spacing: 0.01em; }
.ap-foot-label { color: var(--ap-accent); font-weight: 600; white-space: nowrap; }
.ap-foot-url { margin-left: auto; max-width: 430px; color: var(--ap-accent); font-size: 11px; line-height: 1.55; text-align: right; overflow-wrap: anywhere; }
`;

export default function ArticleShareDialog({ article, onClose }: {
  article: WeeklyArticleEntry;
  onClose: () => void;
}) {
  const isDark = getTheme() === 'dark';
  const posterRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ scale: 1, height: 0 });
  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}${window.location.pathname}?article=${encodeURIComponent(article.id)}`;
  }, [article.id]);
  const displayUrl = shareUrl.replace(/^https?:\/\//, '');
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [canNativeShare] = useState(() => typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  const [canNativeImageShare] = useState(() => {
    if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false;
    const probe = new File([new Blob([''], { type: 'image/png' })], 'probe.png', { type: 'image/png' });
    return Boolean(navigator.canShare({ files: [probe] }));
  });
  const KindIcon = KIND_ICONS[article.kind] ?? Megaphone;

  // 600px 原稿按弹窗可用宽度等比预览；导出时始终按 600px 原稿栅格化，各端得到同一张图。
  useEffect(() => {
    const pv = previewRef.current;
    const po = posterRef.current;
    if (!pv || !po) return;
    let alive = true;
    const update = () => {
      if (!alive) return;
      const scale = Math.min(1, Math.max(0.2, pv.clientWidth / 600));
      const height = po.offsetHeight;
      setFit((f) => (Math.abs(f.scale - scale) < 0.001 && f.height === height ? f : { scale, height }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(pv);
    ro.observe(po);
    window.addEventListener('resize', update);
    if (document.fonts?.ready) document.fonts.ready.then(update).catch(() => {});
    return () => {
      alive = false;
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [article.id]);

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

  async function renderPngBlob(): Promise<Blob> {
    const src = posterRef.current;
    if (!src) throw new Error('分享图尚未就绪');
    if (document.fonts?.ready) await document.fonts.ready;
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-9999px;top:0;pointer-events:none;';
    const clone = src.cloneNode(true) as HTMLDivElement;
    clone.querySelectorAll('[code-path]').forEach((el) => el.removeAttribute('code-path'));
    host.appendChild(clone);
    document.body.appendChild(host);
    try {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const poster = clone.querySelector('.article-poster') as HTMLElement;
      const w = Math.round(poster.getBoundingClientRect().width);
      const h = Math.ceil(poster.getBoundingClientRect().height);
      const dpr = window.devicePixelRatio || 1;
      const scale = Math.max(2, Math.min(3, Math.ceil(dpr)));
      const pw = Math.round(w * scale), ph = Math.round(h * scale);
      const xhtml = new XMLSerializer().serializeToString(clone);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${pw}" height="${ph}" viewBox="0 0 ${w} ${h}"><foreignObject width="100%" height="100%">${xhtml}</foreignObject></svg>`;
      const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('分享图渲染失败'));
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = pw;
      canvas.height = ph;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = getTheme() === 'dark' ? '#111111' : '#ffffff';
      ctx.fillRect(0, 0, pw, ph);
      ctx.drawImage(img, 0, 0, pw, ph);
      return await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('导出 PNG 失败'))), 'image/png');
      });
    } finally {
      document.body.removeChild(host);
    }
  }

  function downloadBlob(blob: Blob) {
    const a = document.createElement('a');
    const u = URL.createObjectURL(blob);
    a.href = u;
    a.download = `astralseek-${article.id}.png`;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(u), 5000);
  }

  async function saveImage() {
    setBusy(true);
    setError('');
    try {
      const blob = await renderPngBlob();
      downloadBlob(blob);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成分享图失败');
    } finally {
      setBusy(false);
    }
  }

  async function nativeShare() {
    setError('');
    setBusy(true);
    try {
      if (canNativeImageShare) {
        const blob = await renderPngBlob();
        const file = new File([blob], `astralseek-${article.id}.png`, { type: 'image/png' });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: article.headline, text: `${article.label}｜${article.headline}`, url: shareUrl });
          return;
        }
      }
      await navigator.share({ title: article.headline, text: `${article.label}｜${article.headline}`, url: shareUrl });
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setError('系统分享暂不可用，可保存图片或复制上方链接分享');
    } finally {
      setBusy(false);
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
          <div className="article-share-preview" ref={previewRef}>
            <div className="article-share-stage" style={{ width: 600 * fit.scale, height: fit.height * fit.scale }}>
              <div className="article-share-scaler" style={{ transform: `scale(${fit.scale})` }}>
                <div ref={posterRef}>
                  <style>{ARTICLE_POSTER_CSS}</style>
                  <div className={`article-poster${isDark ? ' ap-dark' : ''}`}>
                    <div className="ap-brand">
                      <BrandMark variant="coin" className="ap-mark" />
                      <span className="ap-brand-name">PRIMARY MARKET BILLBOARD</span>
                      <span className="ap-brand-url">astralseek.ai</span>
                    </div>
                    <div className="ap-meta">
                      <span className="ap-kind"><KindIcon aria-hidden="true" />{KIND_LABELS[article.kind] ?? article.label}</span>
                      <span>{dmy(article.weekStart)}–{dmy(article.weekEnd)}</span>
                    </div>
                    <h3 className="ap-headline">{article.headline}</h3>
                    <p className="ap-dek">{article.dek}</p>
                    <div className="ap-rule" />
                    <div className="ap-foot">
                      <span className="ap-foot-label">阅读全文</span>
                      <span className="ap-foot-url">{displayUrl}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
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
          <p className="article-share-hint">打开链接会直达这篇文章。</p>
          {error && <p className="article-share-error" role="alert">{error}</p>}
        </div>
        <div className="share-foot article-share-foot">
          {canNativeShare && (
            <button type="button" className="fnkey" onClick={nativeShare} disabled={busy}>
              <Share2 size={12} strokeWidth={1.8} aria-hidden="true" /> 系统分享
            </button>
          )}
          <button type="button" className="fnkey" onClick={saveImage} disabled={busy} title="保存当前主题的 PNG 分享图">
            {saved ? <Check size={12} strokeWidth={2} aria-hidden="true" /> : <Download size={12} strokeWidth={1.8} aria-hidden="true" />}
            {saved ? '已保存图片' : '保存图片'}
          </button>
          <button type="button" className="fnkey fnkey-primary" onClick={copyLink}>
            {copied ? <Check size={12} strokeWidth={2} aria-hidden="true" /> : <Link2 size={12} strokeWidth={1.8} aria-hidden="true" />}
            {copied ? '已复制链接' : '复制文章链接'}
          </button>
        </div>
      </div>
    </div>
  );
}
