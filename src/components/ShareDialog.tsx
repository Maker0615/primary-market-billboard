// ── 交易卡片分享：预览 + 导出同款卡片图（PNG）+ 可点击来源的深链 ─────────────
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Check, Download, Image as ImageIcon, Link2, Share2, X } from 'lucide-react';
import { dealDateLabel, dealEventType, dealValuation, formatMoney, histValuation, priorHistory, themeLabel, type Deal } from '../lib/universe';
import { getTheme } from '../lib/theme';
import BrandMark from './BrandMark';
import { eventAmountDisplay } from '../lib/eventDisplay';

const POSTER_CSS = `
.share-poster {
  width: 600px; box-sizing: border-box; background: var(--sp-bg); color: var(--sp-ink);
  border: 1px solid var(--sp-border); border-radius: 16px; overflow: hidden;
  --sp-bg: #ffffff; --sp-ink: #000000; --sp-ink-soft: #383838; --sp-muted: #5b5b5b;
  --sp-line: rgba(0, 0, 0, 0.08); --sp-line-strong: rgba(0, 0, 0, 0.09); --sp-border: rgba(43, 109, 23, 0.3);
  --sp-accent: #2b6d17; --sp-accent-strong: #557f00; --sp-accent-line: rgba(85, 127, 0, 0.5);
  --sp-dot-rule: rgba(43, 109, 23, 0.35); --sp-sep: rgba(0, 0, 0, 0.35);
  /* 导出 PNG 时 foreignObject 若引用页面加载的 Google Web Font 会污染 canvas，这里统一用本地无衬线字体栈 */
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;
  text-align: left;
}
.share-poster.sp-dark {
  --sp-bg: #111111; --sp-ink: #ffffff; --sp-ink-soft: rgba(255, 255, 255, 0.78); --sp-muted: rgba(255, 255, 255, 0.56);
  --sp-line: rgba(255, 255, 255, 0.12); --sp-line-strong: rgba(255, 255, 255, 0.15); --sp-border: rgba(188, 255, 47, 0.36);
  --sp-accent: #bcff2f; --sp-accent-strong: #bcff2f; --sp-accent-line: rgba(188, 255, 47, 0.5);
  --sp-dot-rule: rgba(188, 255, 47, 0.45); --sp-sep: rgba(255, 255, 255, 0.35);
}
.share-poster * { box-sizing: border-box; }
.sp-brand {
  display: flex; align-items: center; gap: 8px; padding: 16px 24px 12px;
  border-bottom: 1px solid var(--sp-line);
}
.sp-star { width: 15px; height: 15px; flex-shrink: 0; color: var(--sp-accent-strong); }
.sp-brand-name { font-family: inherit; font-size: 13px; letter-spacing: 0.06em; color: var(--sp-accent); font-weight: 700; }
.sp-brand-url { margin-left: auto; font-family: inherit; font-size: 11px; color: var(--sp-accent-strong); font-weight: 500; letter-spacing: 0.02em; }
.sp-body { padding: 18px 24px 16px; }
.sp-co { font-family: inherit; font-size: 28px; font-weight: 800; line-height: 1.25; color: var(--sp-ink); letter-spacing: -0.01em; }
.sp-meta { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 6px; font-family: inherit; font-size: 12px; color: var(--sp-muted); letter-spacing: 0.02em; }
.sp-meta i { color: var(--sp-accent-line); font-style: normal; }
.sp-figs { display: flex; gap: 36px; margin: 16px 0 4px; }
.sp-fig-label { font-size: 12px; letter-spacing: 0.02em; color: var(--sp-muted); }
.sp-fig-val { font-family: inherit; font-size: 26px; font-weight: 700; letter-spacing: -0.01em; color: var(--sp-ink); margin-top: 3px; line-height: 1.2; }
.sp-fig-val.gold { color: var(--sp-accent); }
.sp-fig-val-bold { font-weight: 700; }
.sp-fig-sub { font-family: inherit; font-size: 11px; color: var(--sp-muted); margin-top: 3px; }
.sp-sec { border-top: 1px solid var(--sp-line-strong); padding: 10px 0 2px; margin-top: 10px; }
.sp-sec-label { font-size: 12px; letter-spacing: 0.02em; color: var(--sp-accent); margin-bottom: 5px; }
.sp-sec-body { font-size: 13.5px; line-height: 1.7; color: var(--sp-ink-soft); }
.sp-hist-list { margin-top: 1px; }
.sp-hist-item {
  display: flex; align-items: flex-start; gap: 8px;
  font-size: 12.5px; line-height: 1.75; color: var(--sp-ink-soft); padding: 2px 0;
}
.sp-hist-dot {
  width: 6px; height: 6px; border-radius: 50%; background: var(--sp-accent-strong);
  flex-shrink: 0; margin-top: 0.64em;
}
.sp-hist-body { min-width: 0; }
.sp-hist-date { font-size: 12px; color: var(--sp-muted); margin-right: 8px; white-space: nowrap; }
.sp-hist-round { color: var(--sp-accent); font-weight: 600; margin-right: 6px; text-decoration: none; border-bottom: 1px dotted var(--sp-dot-rule); }
.sp-hist-val { color: var(--sp-ink); font-weight: 600; white-space: nowrap; }
.sp-hist-sep { margin: 0 4px; color: var(--sp-sep); }
.sp-hist-inv { color: var(--sp-ink-soft); }
.sp-hist-empty { font-size: 12.5px; line-height: 1.7; color: var(--sp-muted); }
.sp-links { margin-top: 8px; font-size: 12.5px; line-height: 1.8; color: var(--sp-accent); }
.sp-links div { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sp-links a { color: var(--sp-accent); text-decoration: none; border-bottom: 1px dotted var(--sp-dot-rule); }
.sp-cta {
  display: flex; align-items: center; gap: 8px; padding: 12px 24px;
  background: #bcff2f; border-top: 1px solid #bcff2f;
  font-size: 12px; color: #000000; letter-spacing: 0.03em;
}
.sp-cta-url { margin-left: auto; font-family: inherit; font-size: 11px; font-weight: 500; opacity: 0.85; }
.sp-cta .sp-star { color: #557f00; }

/* 手机端专用版式：360px 原稿（不再把 600px 桌面稿缩到 56%）。
   字号/内边距按手机阅读距离重排，导出时再高倍率栅格化。 */
.share-poster.sp-mobile { width: 360px; border: 0; border-radius: 0; }
.sp-mobile .sp-brand { padding: 8px 18px; gap: 6px; min-height: 44px; }
.sp-mobile .sp-star { width: 12px; height: 12px; }
.sp-mobile .sp-brand-name { font-size: 10.5px; letter-spacing: 0.04em; }
.sp-mobile .sp-brand-url { display: none; }
.sp-mobile .sp-body { padding: 14px 18px 12px; }
.sp-mobile .sp-co { font-size: 22px; line-height: 1.3; }
.sp-mobile .sp-meta { font-size: 11.5px; gap: 5px; margin-top: 5px; }
.sp-mobile .sp-figs { gap: 20px; margin: 12px 0 2px; flex-wrap: wrap; row-gap: 6px; }
.sp-mobile .sp-fig-label { font-size: 11.5px; }
.sp-mobile .sp-fig-val { font-size: 24px; }
.sp-mobile .sp-fig-sub { font-size: 10.5px; }
.sp-mobile .sp-sec { padding: 9px 0 2px; margin-top: 8px; }
.sp-mobile .sp-sec-label { font-size: 11.5px; margin-bottom: 4px; }
.sp-mobile .sp-sec-body { font-size: 14px; line-height: 1.68; }
.sp-mobile .sp-hist-item { gap: 6px; font-size: 11.5px; line-height: 1.68; padding: 1px 0; }
.sp-mobile .sp-hist-dot { width: 5px; height: 5px; margin-top: 0.66em; }
.sp-mobile .sp-hist-date { font-size: 10.5px; margin-right: 6px; }
.sp-mobile .sp-hist-round { margin-right: 5px; }
.sp-mobile .sp-hist-empty { font-size: 12px; }
.sp-mobile .sp-links { font-size: 12.5px; line-height: 1.8; }
.sp-mobile .sp-cta { display: block; padding: 10px 18px 12px; font-size: 11px; line-height: 1.5; }
.sp-mobile .sp-cta > .sp-star { display: inline-block; vertical-align: -1px; margin-right: 6px; }
.sp-mobile .sp-cta-url { margin-left: 18px; font-size: 10.5px; white-space: nowrap; opacity: 1; }
`;

function readShareViewport() {
  if (typeof window === 'undefined') return { w: 360, h: 780 };
  return {
    w: Math.max(1, Math.round(window.innerWidth || document.documentElement.clientWidth || 360)),
    h: Math.max(1, Math.round(window.visualViewport?.height || window.innerHeight || 780)),
  };
}

export default function ShareDialog({ deal, onClose }: { deal: Deal; onClose: () => void }) {
  const isDark = getTheme() === 'dark';
  const posterRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ scale: 1, height: 0 });
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<'image' | 'link' | null>(null);
  const [error, setError] = useState('');
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches);
  const [mobileShot, setMobileShot] = useState<{ url: string; blob: Blob } | null>(null);
  const [mobileBusy, setMobileBusy] = useState(false);
  const [genNonce, setGenNonce] = useState(0);
  const [shareVp, setShareVp] = useState(readShareViewport);
  const [canNativeShare] = useState(() => {
    if (typeof navigator === 'undefined' || !navigator.canShare) return false;
    const probe = new File([new Blob([''], { type: 'image/png' })], 'probe.png', { type: 'image/png' });
    return Boolean(navigator.canShare({ files: [probe] }));
  });
  const v = dealValuation(deal);
  const eventType = dealEventType(deal);
  const displayRound = eventType === 'ipo' ? 'IPO' : deal.round;
  const amountDisplay = eventAmountDisplay(deal);
  const shareTarget = new URL(window.location.origin);
  shareTarget.searchParams.set('eventType', eventType);
  shareTarget.searchParams.set('deal', String(deal.id));
  const shareParams = shareTarget.searchParams;
  const shareUrl = `${window.location.origin}/?${shareParams.toString()}`;
  const primaryLabel = eventType === 'ipo' ? 'IPO 发行募资' : eventType === 'ma' ? '公告对价 / 确定付款' : '融资金额';
  const secondaryLabel = eventType === 'ipo' ? '发行价格' : eventType === 'ma' ? '潜在总额（非确定付款）' : '本轮估值';
  const secondaryValue = eventType === 'ipo' ? deal.offerPrice ?? '未披露' : eventType === 'ma'
    ? deal.potentialTotalUSDm === undefined ? '未披露' : formatMoney(`$${deal.potentialTotalUSDm.toFixed(1)}M`) : v.short;
  const links = deal.links.slice(0, 3);
  // 与详情页同一份历史融资口径，桌面和手机卡片都完整展示（无记录也保留空状态）。
  const history = priorHistory(deal);
  // 手机端卡片以 360px 为设计宽，显示宽随手机屏幕（最高 480px）等比放大。
  // 高度完全由内容决定：卡片在最后一行分享链接（CTA）处收尾，绝不为凑屏幕高度加空白。
  const mobileDisplayW = Math.min(shareVp.w, 480);
  const mobileScale = Math.max(1, mobileDisplayW / 360);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  // 桌面端：600px 卡片原稿按可用宽度等比缩放显示（手机端走下面的 360px 专用版式）
  useEffect(() => {
    if (isMobile) return;
    const pv = previewRef.current;
    const po = posterRef.current;
    if (!pv || !po) return;
    const update = () => {
      const cs = getComputedStyle(pv);
      const avail = pv.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const scale = Math.min(1, Math.max(0.2, avail / 600));
      const height = po.offsetHeight;
      setFit((f) => (Math.abs(f.scale - scale) < 0.001 && f.height === height ? f : { scale, height }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(pv);
    ro.observe(po);
    return () => ro.disconnect();
  }, [deal.id, isMobile]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const onChange = () => setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // 屏幕宽度变化（旋屏等）时更新悬浮按钮的等比尺寸。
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

  // 手机端：打开弹窗即离屏生成高清 PNG，主预览直接是可长按保存/转发的 <img>。
  // 换交易/重试时才清空旧图；可视高度变化（地址栏收起等）静默重生成，不闪加载态。
  useEffect(() => {
    if (!isMobile) { setMobileShot(null); setMobileBusy(false); return; }
    setMobileShot(null);
    setMobileBusy(false);
    setError('');
  }, [isMobile, deal.id, genNonce]);

  useEffect(() => {
    if (!isMobile) return;
    let cancelled = false;
    setMobileBusy(true);
    setError('');
    const timer = window.setTimeout(async () => {
      try {
        if (document.fonts?.ready) await document.fonts.ready;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const blob = await renderPngBlob();
        if (cancelled) return;
        // 用 data URL 作为 <img> 的 src：微信/Safari 内置浏览器的长按「保存图片 / 发送给朋友」最稳。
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
  }, [isMobile, deal.id, genNonce, shareVp.w]);

  async function renderPngBlob(): Promise<Blob> {
    const src = posterRef.current;
    if (!src) throw new Error('卡片尚未就绪');
    // 离屏按当前版式原稿渲染并序列化（桌面 600px / 手机 360px；内联样式，无外部图片/字体，canvas 不会被污染）
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-9999px;top:0;pointer-events:none;';
    const clone = src.cloneNode(true) as HTMLDivElement;
    // 导出前去掉调试插件附加的 code-path 属性，保持 SVG 干净、各端生成同一张图。
    clone.querySelectorAll('[code-path]').forEach((el) => el.removeAttribute('code-path'));
    host.appendChild(clone);
    document.body.appendChild(host);
    try {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const poster = clone.querySelector('.share-poster') as HTMLElement;
      const w = Math.round(poster.getBoundingClientRect().width);
      const h = Math.ceil(poster.getBoundingClientRect().height);
      if (isMobile) {
        // SVG 栅格化的行高与页面 DOM 可能有约 2px/行 的差异（我们实测约 11–12px）。
        // 量完高度后把 CTA 底色再向下多铺 16px，由 viewBox 裁掉，避免最底部露出一条
        // 海报底色的细白边；这不会改变文字位置，也不会把卡片撑长。
        const cta = poster.querySelector('.sp-cta') as HTMLElement | null;
        if (cta) cta.style.paddingBottom = '28px';
      }
      // 清晰度拉满：手机按设备 DPR 做 4–6× 超采样（约 1200 万像素以内），桌面 2×；PNG 无损。
      const dpr = window.devicePixelRatio || 1;
      const want = isMobile ? Math.max(4, Math.min(6, Math.ceil(dpr * 2))) : 2;
      const scale = Math.max(1, Math.min(want, Math.sqrt(12_000_000 / (w * h))));
      const pw = Math.round(w * scale), ph = Math.round(h * scale);
      const xhtml = new XMLSerializer().serializeToString(clone);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${pw}" height="${ph}" viewBox="0 0 ${w} ${h}"><foreignObject width="100%" height="100%">${xhtml}</foreignObject></svg>`;
      const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('卡片图渲染失败'));
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = pw;
      canvas.height = ph;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = isDark ? '#111111' : '#ffffff';
      ctx.fillRect(0, 0, pw, ph);
      ctx.drawImage(img, 0, 0, pw, ph);
      return await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('导出 PNG 失败'))), 'image/png');
      });
    } finally {
      document.body.removeChild(host);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied('link');
      setTimeout(() => setCopied(null), 2000);
    } catch {
      window.prompt('复制链接：', shareUrl);
    }
  }

  async function copyImage() {
    setBusy(true); setError('');
    try {
      const blob = await renderPngBlob();
      let ok = false;
      if (navigator.clipboard && 'ClipboardItem' in window) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          ok = true;
        } catch { /* 无权限 / 不支持图片剪贴板：走降级 */ }
      }
      if (ok) {
        setCopied('image');
        setTimeout(() => setCopied(null), 2000);
      } else {
        downloadBlob(blob);
        setError('当前浏览器不支持直接复制图片，已为你下载 PNG 卡片');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成卡片失败');
    } finally {
      setBusy(false);
    }
  }

  function downloadBlob(blob: Blob) {
    const a = document.createElement('a');
    const u = URL.createObjectURL(blob);
    a.href = u;
    a.download = `astralseek-${deal.co}-${deal.id}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
  }

  async function saveImage() {
    setBusy(true); setError('');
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
    setBusy(true); setError('');
    try {
      const blob = isMobile && mobileShot ? mobileShot.blob : await renderPngBlob();
      const file = new File([blob], `astralseek-${deal.id}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `${deal.co} · ${displayRound}`, text: `${deal.co} ${displayRound} ${formatMoney(deal.amt)}`, url: shareUrl });
      }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setError(isMobile ? '系统分享已取消或不可用，可长按图片保存或复制链接' : '系统分享已取消或不可用，可复制链接或保存图片');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="share-mask" onClick={onClose}>
      <div
        className="share-dialog"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="分享交易卡片"
        style={isMobile ? ({ '--share-k': mobileScale } as CSSProperties) : undefined}
      >
        {isMobile ? (
          <div className="share-mobile-top">
            <span className="share-mobile-title modal-title">分享卡片</span>
            <div className="share-mobile-actions">
              {canNativeShare && (
                <button
                  type="button"
                  className="share-mobile-pill"
                  onClick={nativeShare}
                  disabled={busy || mobileBusy || !mobileShot}
                  aria-label="分享卡片与链接"
                >
                  <Share2 size={12} strokeWidth={1.6} /> 分享
                </button>
              )}
              <button
                type="button"
                className="share-mobile-copybtn"
                onClick={copyLink}
                aria-label={copied === 'link' ? '已复制链接' : '复制卡片链接'}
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
            <span>分享交易卡片</span>
            <button className="modal-close" onClick={onClose} aria-label="关闭"><X size={14} /></button>
          </div>
        )}
        <div className="share-preview" ref={previewRef}>
          {isMobile && (
            <div className="share-mobile">
              {mobileShot ? (
                <img className="share-mobile-img" src={mobileShot.url} alt={`${deal.co} 分享卡片`} draggable={false} />
              ) : (
                <div className="share-mobile-loading" role="status">
                  {error ? '卡片生成失败' : '正在生成高清卡片…'}
                  {error && (
                    <button type="button" className="fnkey" onClick={() => setGenNonce((n) => n + 1)}>重新生成</button>
                  )}
                </div>
              )}
            </div>
          )}
          <div
            className="share-stage"
            aria-hidden={isMobile || undefined}
            style={isMobile ? { display: 'none' } : { width: 600 * fit.scale, height: fit.height * fit.scale }}
          >
            <div className="share-scaler" style={{ transform: `scale(${fit.scale})` }}>
              <div ref={posterRef}>
                <style>{POSTER_CSS}</style>
                <div className={`share-poster${isMobile ? ' sp-mobile' : ''}${isDark ? ' sp-dark' : ''}`}>
              <div className="sp-brand">
                <BrandMark variant="coin" className="sp-star" />
                <span className="sp-brand-name">PRIMARY MARKET BILLBOARD</span>
                {!isMobile && <span className="sp-brand-url">astralseek.ai</span>}
              </div>
              <div className="sp-body">
                <div className="sp-co">{deal.co}</div>
                <div className="sp-meta">
                  <span>{deal.mkt}</span><i>·</i><span>{themeLabel(deal)}</span><i>·</i>
                  <span>{dealDateLabel(deal)}</span><i>·</i><span>{displayRound}</span>
                </div>
                <div className="sp-figs">
                  <div>
                    <div className="sp-fig-label">{primaryLabel}</div>
                    <div className="sp-fig-val">{amountDisplay.text}</div>
                    {amountDisplay.usdM !== null && <div className="sp-fig-sub">≈${amountDisplay.usdM}M</div>}
                  </div>
                  <div>
                    <div className="sp-fig-label">{secondaryLabel}</div>
                    <div className={`sp-fig-val ${eventType === 'financing' && v.estimated ? '' : 'gold'} sp-fig-val-bold`}>{secondaryValue}</div>
                  </div>
                </div>
                {deal.investors && (
                  <div className="sp-sec">
                    <div className="sp-sec-label">{eventType === 'financing' ? '本轮参与机构' : eventType === 'ipo' ? '发行与上市说明' : '交易方与条款说明'}</div>
                    <div className="sp-sec-body">{eventType === 'ma' ? [deal.counterparty, deal.investors].filter(Boolean).join(' · ') : deal.investors}</div>
                  </div>
                )}
                {deal.progress && (
                  <div className="sp-sec">
                    <div className="sp-sec-label">项目发展情况</div>
                    <div className="sp-sec-body">{deal.progress}</div>
                  </div>
                )}
                <div className="sp-sec sp-hist">
                  <div className="sp-sec-label">历史融资</div>
                  {history.length === 0 ? (
                    <div className="sp-hist-empty">暂无更早公开融资记录</div>
                  ) : (
                    <div className="sp-hist-list">
                      {history.map((h, i) => {
                        const hv = histValuation(h);
                        return (
                          <div key={`${h.date}-${h.round}-${i}`} className="sp-hist-item">
                            <span className="sp-hist-dot" />
                            <div className="sp-hist-body">
                              <span className="sp-hist-date">{h.date}</span>
                              {h.url ? (
                                <a className="sp-hist-round" href={h.url} target="_blank" rel="noreferrer">{h.round}</a>
                              ) : (
                                <span className="sp-hist-round">{h.round}</span>
                              )}
                              <span className="sp-hist-val">{hv.text}</span>
                              <span className="sp-hist-sep">·</span>
                              <span className="sp-hist-inv">{h.investors}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                {links.length > 0 && (
                  <div className="sp-sec sp-links">
                    <div className="sp-sec-label">数据来源（打开链接可点击）</div>
                    {links.map((l) => (
                      <div key={l.url}>▸ <a href={l.url} target="_blank" rel="noreferrer">{l.label}</a></div>
                    ))}
                  </div>
                )}
              </div>
                  <div className="sp-cta">
                    <BrandMark variant="core" className="sp-star sp-star-core" />
                    <span>打开卡片链接，查看可点击来源与完整详情 ↗</span>
                    {isMobile && <br />}
                    <span className="sp-cta-url">{shareUrl.replace(/^https?:\/\//, '')}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        {isMobile ? (
          mobileShot && <p className="share-mobile-hint">长按图片可保存到相册或发送给朋友</p>
        ) : (
          <div className="share-foot">
            {canNativeShare && (
              <button className="fnkey fnkey-primary" onClick={nativeShare} disabled={busy}>
                <Share2 size={12} /> 分享卡片与链接
              </button>
            )}
            <>
              <button className="fnkey" onClick={copyImage} disabled={busy}>
                {copied === 'image' ? <Check size={12} /> : <ImageIcon size={12} />} {copied === 'image' ? '已复制图' : '复制卡片图'}
              </button>
              <button className="fnkey" onClick={saveImage} disabled={busy}>
                <Download size={12} /> 保存图片
              </button>
            </>
            <button className="fnkey fnkey-primary" onClick={copyLink}>
              {copied === 'link' ? <Check size={12} /> : <Link2 size={12} />} {copied === 'link' ? '已复制链接' : '复制卡片链接'}
            </button>
          </div>
        )}
        {error && <div className="share-tip">{error}</div>}
      </div>
    </div>
  );
}
