// 分享一篇行业动态：与交易卡片同一套分享弹窗（预览、复制图/复制链接、系统分享、手机长按保存）。
// 分享图包含文章全文（导语 + 正文 + 关键声音 + 信息来源 + 口径脚注），明暗主题各一版。
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Check, DollarSign, Download, Image as ImageIcon, Landmark, Link2, Megaphone, Share2, X } from 'lucide-react';
import type { WeeklyArticleEntry } from '../lib/weekly';
import { getTheme } from '../lib/theme';
import BrandMark from './BrandMark';

const dmy = (iso: string) => iso.slice(5).replace('-', '/');
const KIND_LABELS = { trade: '交易观察', exchange: '监管动态', funding: '资金流向' } as const;
const KIND_ICONS = { trade: Megaphone, exchange: Landmark, funding: DollarSign } as const;

// 分享图自带样式和本地字体栈：foreignObject 栅格化时不依赖页面 CSS / Web Font。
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
.ap-body { margin-top: 16px; }
.ap-body p { margin: 0 0 13px; color: var(--ap-body); font-size: 14.5px; line-height: 1.86; letter-spacing: 0.01em; }
.ap-body p:first-child { color: var(--ap-ink); font-weight: 500; }
.ap-body p:last-child { margin-bottom: 0; }
.ap-section { margin-top: 22px; padding-top: 17px; border-top: 1px solid var(--ap-line); }
.ap-section-title { margin: 0 0 10px; color: var(--ap-accent); font-size: 13px; font-weight: 700; line-height: 1.5; letter-spacing: 0.04em; }
.ap-voice { display: flex; flex-direction: column; gap: 4px; padding: 10px 0; border-top: 1px solid var(--ap-line); }
.ap-voice:first-child { padding-top: 0; border-top: 0; }
.ap-voice:last-child { padding-bottom: 0; }
.ap-voice-quote { color: var(--ap-ink); font-size: 13.5px; line-height: 1.75; letter-spacing: 0.01em; }
.ap-voice-context { color: var(--ap-muted); font-size: 11px; line-height: 1.55; }
.ap-voice-by { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
.ap-voice-by strong { color: var(--ap-ink); font-size: 12px; font-weight: 700; }
.ap-voice-by span { color: var(--ap-body); font-size: 11px; line-height: 1.5; }
.ap-voice-source { align-self: flex-start; color: var(--ap-accent); font-size: 11px; line-height: 1.55; border-bottom: 1px dotted var(--ap-dot); }
.ap-source-list { display: flex; flex-direction: column; gap: 3px; }
.ap-source { display: flex; align-items: flex-start; gap: 5px; color: var(--ap-accent); font-size: 12px; line-height: 1.65; }
.ap-source-arrow { flex: 0 0 auto; }
.ap-source-text { border-bottom: 1px dotted var(--ap-dot); }
.ap-disclaimer { margin-top: 16px; color: var(--ap-muted); font-size: 10.5px; line-height: 1.65; letter-spacing: 0.01em; }
.ap-rule { height: 1px; margin: 18px 0 12px; background: var(--ap-line); }
.ap-foot { display: flex; align-items: flex-end; gap: 14px; color: var(--ap-muted); font-size: 11px; line-height: 1.55; letter-spacing: 0.01em; }
.ap-foot-label { color: var(--ap-accent); font-weight: 600; white-space: nowrap; }
.ap-foot-url { margin-left: auto; max-width: 430px; color: var(--ap-accent); font-size: 11px; line-height: 1.55; text-align: right; overflow-wrap: anywhere; }
`;

function readShareViewport() {
  if (typeof window === 'undefined') return { w: 360, h: 780 };
  return {
    w: Math.max(1, Math.round(window.innerWidth || document.documentElement.clientWidth || 360)),
    h: Math.max(1, Math.round(window.visualViewport?.height || window.innerHeight || 780)),
  };
}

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
  const [copied, setCopied] = useState<'image' | 'link' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches);
  const [mobileShot, setMobileShot] = useState<{ url: string; blob: Blob } | null>(null);
  const [mobileBusy, setMobileBusy] = useState(false);
  const [genNonce, setGenNonce] = useState(0);
  const [shareVp, setShareVp] = useState(readShareViewport);
  const [canNativeShare] = useState(() => typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  const [canNativeImageShare] = useState(() => {
    if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false;
    const probe = new File([new Blob([''], { type: 'image/png' })], 'probe.png', { type: 'image/png' });
    return Boolean(navigator.canShare({ files: [probe] }));
  });
  const KindIcon = KIND_ICONS[article.kind] ?? Megaphone;
  const voices = article.voices ?? [];
  const sources = article.sources ?? [];
  const mobileScale = Math.max(1, Math.min(shareVp.w, 480) / 360);
  // 手机端与交易卡片分享一致：打开即生成高清 PNG，直接以可长按的 <img> 展示。
  const showFullArticle = article.body.length > 0 || voices.length > 0 || sources.length > 0;

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const onChange = () => setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (isMobile) return;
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
  }, [article.id, isMobile]);

  useEffect(() => {
    const reset = window.setTimeout(() => {
      setMobileShot(null);
      setMobileBusy(false);
      setError('');
    }, 0);
    return () => window.clearTimeout(reset);
  }, [isMobile, article.id, genNonce]);

  useEffect(() => {
    if (!isMobile) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setMobileBusy(true);
      setError('');
      try {
        if (document.fonts?.ready) await document.fonts.ready;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const blob = await renderPngBlob();
        if (cancelled) return;
        const url = await new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result));
          fr.onerror = () => reject(new Error('图片读取失败'));
          fr.readAsDataURL(blob);
        });
        if (cancelled) return;
        setMobileShot({ url, blob });
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : '生成卡片失败');
      } finally {
        if (!cancelled) setMobileBusy(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isMobile, article.id, genNonce]);

  useEffect(() => {
    const onChange = () => {
      const next = readShareViewport();
      setShareVp((prev) => (prev.w === next.w && prev.h === next.h ? prev : next));
    };
    window.addEventListener('resize', onChange);
    window.addEventListener('orientationchange', onChange);
    window.visualViewport?.addEventListener('resize', onChange);
    return () => {
      window.removeEventListener('resize', onChange);
      window.removeEventListener('orientationchange', onChange);
      window.visualViewport?.removeEventListener('resize', onChange);
    };
  }, []);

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
      const rawScale = Math.max(2, Math.min(3, Math.ceil(dpr)));
      // Full articles are much taller than a deal card: cap the bitmap near 12MP for mobile canvas limits.
      const scale = Math.max(1.2, Math.min(rawScale, Math.sqrt(12_000_000 / Math.max(1, w * h))));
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

  async function copyLink() {
    setError('');
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        window.prompt('复制链接：', shareUrl);
      }
      setCopied('link');
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setError('复制失败，请稍后重试');
    }
  }

  async function copyImage() {
    setBusy(true);
    setError('');
    try {
      const blob = await renderPngBlob();
      let ok = false;
      if (navigator.clipboard && 'ClipboardItem' in window) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          ok = true;
        } catch { /* clipboard image permission unavailable: fall through to download */ }
      }
      if (ok) {
        setCopied('image');
        window.setTimeout(() => setCopied(null), 2000);
      } else {
        downloadBlob(blob);
        setError('当前浏览器不支持直接复制图片，已为你下载 PNG 分享图');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成卡片失败');
    } finally {
      setBusy(false);
    }
  }

  async function saveImage() {
    setBusy(true);
    setError('');
    try {
      const blob = await renderPngBlob();
      downloadBlob(blob);
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成卡片失败');
    } finally {
      setBusy(false);
    }
  }

  async function nativeShare() {
    setBusy(true);
    setError('');
    try {
      if (canNativeImageShare) {
        const blob = isMobile && mobileShot ? mobileShot.blob : await renderPngBlob();
        const file = new File([blob], `astralseek-${article.id}.png`, { type: 'image/png' });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: article.headline, text: `${article.label}｜${article.headline}`, url: shareUrl });
          return;
        }
      }
      await navigator.share({ title: article.headline, text: `${article.label}｜${article.headline}`, url: shareUrl });
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') {
        setError(isMobile ? '系统分享已取消或不可用，可长按图片保存或复制链接' : '系统分享已取消或不可用，可保存图片或复制链接');
      }
    } finally {
      setBusy(false);
    }
  }

  const poster = (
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
        {showFullArticle && (
          <>
            {article.body.length > 0 && (
              <div className="ap-body">
                {article.body.map((paragraph, i) => <p key={i}>{paragraph}</p>)}
              </div>
            )}
            {voices.length > 0 && (
              <section className="ap-section">
                <div className="ap-section-title">{article.voicesTitle || '关键声音'}</div>
                <div className="ap-voices">
                  {voices.map((v, i) => (
                    <div key={`${v.name}-${i}`} className="ap-voice">
                      <div className="ap-voice-quote">“{v.view}”</div>
                      {v.context && <div className="ap-voice-context">{v.context}</div>}
                      <div className="ap-voice-by"><strong>{v.name}</strong><span>{v.title}</span></div>
                      <div className="ap-voice-source">
                        {v.sourceLabel}{v.date ? ` · ${dmy(v.date)}` : ''}{v.note ? ` · ${v.note}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {sources.length > 0 && (
              <section className="ap-section ap-sources">
                <div className="ap-section-title ap-sources-title">信息来源</div>
                <div className="ap-source-list">
                  {sources.map((s, i) => (
                    <div key={`${s.url}-${i}`} className="ap-source">
                      <span className="ap-source-arrow" aria-hidden="true">▸</span>
                      <span className="ap-source-text">{s.label}{s.date ? ` ${s.date}` : ''}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
        <div className="ap-disclaimer">
          {article.kind === 'trade'
            ? '口径：公开披露融资额折算为美元；部分为估算或合并轮次金额。本文由系统基于本周项目库与公开报道整理，仅作数据观察。'
            : '本文由系统基于本周公开报道整理，仅作信息交流，不构成投资建议。'}
        </div>
        <div className="ap-rule" />
        <div className="ap-foot">
          <span className="ap-foot-label">原文链接</span>
          <span className="ap-foot-url">{displayUrl}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="share-mask article-share-mask" onClick={onClose}>
      <div
        className="share-dialog article-share-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="article-share-title"
        style={isMobile ? ({ '--share-k': mobileScale } as CSSProperties) : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        {isMobile ? (
          <div className="share-mobile-top">
            <span id="article-share-title" className="share-mobile-title modal-title">分享文章卡片</span>
            <div className="share-mobile-actions">
              {canNativeShare && (
                <button
                  type="button" className="share-mobile-pill" onClick={nativeShare}
                  disabled={busy || mobileBusy || !mobileShot} aria-label="分享文章卡片与链接"
                >
                  <Share2 size={12} strokeWidth={1.6} /> 分享
                </button>
              )}
              <button
                type="button" className="share-mobile-copybtn" onClick={copyLink}
                aria-label={copied === 'link' ? '已复制文章链接' : '复制文章链接'}
              >
                {copied === 'link' ? <Check /> : <Link2 />}
              </button>
              <button type="button" className="share-mobile-close" onClick={onClose} aria-label="关闭">
                <X />
              </button>
            </div>
          </div>
        ) : (
          <div className="share-head">
            <span id="article-share-title">分享文章卡片</span>
            <button type="button" className="modal-close" onClick={onClose} aria-label="关闭分享"><X size={14} /></button>
          </div>
        )}
        <div className="share-preview" ref={previewRef}>
          {isMobile ? (
            <div className="share-mobile">
              {mobileShot ? (
                <img className="share-mobile-img" src={mobileShot.url} alt={`${article.label} · ${article.headline} 分享图`} draggable={false} />
              ) : (
                <div className="share-mobile-loading" role="status">
                  {error ? '卡片生成失败' : '正在生成高清卡片…'}
                  {error && (
                    <button type="button" className="fnkey" onClick={() => setGenNonce((n) => n + 1)}>重新生成</button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="share-stage" style={{ width: 600 * fit.scale, height: fit.height * fit.scale }}>
              <div className="share-scaler" style={{ transform: `scale(${fit.scale})` }}>
                {poster}
              </div>
            </div>
          )}
          {isMobile && <div className="article-share-offscreen" aria-hidden="true">{poster}</div>}
        </div>
        {isMobile ? (
          mobileShot && <p className="share-mobile-hint">长按图片可保存到相册或发送给朋友</p>
        ) : (
          <div className="share-foot">
            {canNativeShare && (
              <button type="button" className="fnkey fnkey-primary" onClick={nativeShare} disabled={busy}>
                <Share2 size={12} strokeWidth={1.6} /> 分享卡片与链接
              </button>
            )}
            <button type="button" className="fnkey" onClick={copyImage} disabled={busy}>
              {copied === 'image' ? <Check size={12} /> : <ImageIcon size={12} />} {copied === 'image' ? '已复制图' : '复制卡片图'}
            </button>
            <button type="button" className="fnkey" onClick={saveImage} disabled={busy}>
              <Download size={12} /> 保存图片
            </button>
            <button type="button" className="fnkey fnkey-primary" onClick={copyLink}>
              {copied === 'link' ? <Check size={12} /> : <Link2 size={12} />} {copied === 'link' ? '已复制链接' : '复制文章链接'}
            </button>
          </div>
        )}
        {error && <div className="share-tip">{error}</div>}
      </div>
    </div>
  );
}
