// ── 交易卡片分享：预览 + 导出同款卡片图（PNG）+ 可点击来源的深链 ─────────────
import { useEffect, useRef, useState } from 'react';
import { Check, Download, Image as ImageIcon, Link2, Share2, X } from 'lucide-react';
import { dealValuation, formatMoney, themeLabel, type Deal } from '../lib/universe';

const POSTER_CSS = `
.share-poster {
  width: 600px; box-sizing: border-box; background: #faf8f4; color: #1c1a17;
  border: 1px solid rgba(179, 148, 104, 0.35); border-radius: 16px; overflow: hidden;
  /* 导出 PNG 时 foreignObject 若引用页面加载的 Google Web Font 会污染 canvas，这里统一用本地无衬线字体栈 */
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;
  text-align: left;
}
.share-poster * { box-sizing: border-box; }
.sp-brand {
  display: flex; align-items: center; gap: 8px; padding: 16px 24px 12px;
  border-bottom: 1px solid rgba(28, 26, 23, 0.08);
}
.sp-star { width: 15px; height: 15px; flex-shrink: 0; }
.sp-brand-name { font-family: inherit; font-size: 13px; letter-spacing: 0.06em; color: #8a6b35; font-weight: 700; }
.sp-brand-url { margin-left: auto; font-family: inherit; font-size: 11px; color: #7d6132; font-weight: 500; letter-spacing: 0.02em; }
.sp-body { padding: 18px 24px 16px; }
.sp-co { font-family: inherit; font-size: 28px; font-weight: 800; line-height: 1.25; color: #1c1a17; letter-spacing: -0.01em; }
.sp-meta { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 6px; font-family: inherit; font-size: 12px; color: #7a756e; letter-spacing: 0.02em; }
.sp-meta i { color: rgba(179, 148, 104, 0.6); font-style: normal; }
.sp-figs { display: flex; gap: 36px; margin: 16px 0 4px; }
.sp-fig-label { font-size: 12px; letter-spacing: 0.02em; color: #8a857e; }
.sp-fig-val { font-family: inherit; font-size: 26px; font-weight: 700; letter-spacing: -0.01em; color: #1c1a17; margin-top: 3px; line-height: 1.2; }
.sp-fig-val.gold { color: #8a6b35; }
.sp-fig-val-bold { font-weight: 700; }
.sp-fig-sub { font-family: inherit; font-size: 11px; color: #8a857e; margin-top: 3px; }
.sp-sec { border-top: 1px solid rgba(28, 26, 23, 0.09); padding: 10px 0 2px; margin-top: 10px; }
.sp-sec-label { font-size: 12px; letter-spacing: 0.02em; color: #7d6132; margin-bottom: 5px; }
.sp-sec-body { font-size: 13.5px; line-height: 1.7; color: #403c36; }
.sp-links { margin-top: 8px; font-size: 12.5px; line-height: 1.8; color: #7d6132; }
.sp-links div { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sp-links a { color: #7d6132; text-decoration: none; border-bottom: 1px dotted rgba(125, 97, 50, 0.45); }
.sp-cta {
  display: flex; align-items: center; gap: 8px; padding: 12px 24px;
  background: rgba(179, 148, 104, 0.12); border-top: 1px solid rgba(179, 148, 104, 0.22);
  font-size: 12px; color: #6d5226; letter-spacing: 0.03em;
}
.sp-cta-url { margin-left: auto; font-family: inherit; font-size: 11px; font-weight: 500; opacity: 0.85; }
`;

function Star() {
  return (
    <svg className="sp-star" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M32 12l5.7 14.3L52 32l-14.3 5.7L32 52l-5.7-14.3L12 32l14.3-5.7z" fill="#b39468" />
    </svg>
  );
}

export default function ShareDialog({ deal, onClose }: { deal: Deal; onClose: () => void }) {
  const posterRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ scale: 1, height: 0 });
  const [result, setResult] = useState<{ url: string; hint: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<'image' | 'link' | null>(null);
  const [error, setError] = useState('');
  const [canNativeShare] = useState(() => {
    if (typeof navigator === 'undefined' || !navigator.canShare) return false;
    const probe = new File([new Blob([''], { type: 'image/png' })], 'probe.png', { type: 'image/png' });
    return Boolean(navigator.canShare({ files: [probe] }));
  });
  const v = dealValuation(deal);
  const shareUrl = `${window.location.origin}/?deal=${deal.id}`;
  const links = deal.links.slice(0, 3);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  // 移动端窗口窄：600px 卡片原稿按可用宽度等比缩放显示（导出仍用 600px 原稿）
  useEffect(() => {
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
  }, [deal.id]);

  function isMobileView() {
    return window.matchMedia('(max-width: 900px)').matches;
  }

  // 手机上 copy / download 都可能被内置浏览器拦住：把 PNG 变成可直接长按的 <img>，
  // 走「长按保存图片 / 发送给朋友」这条真·可用的路。
  async function showResult(blob: Blob, hint: string) {
    const url = await new Promise<string>((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.onerror = () => reject(new Error('图片读取失败'));
      fr.readAsDataURL(blob);
    });
    setResult({ url, hint });
  }

  async function renderPngBlob(): Promise<Blob> {
    const src = posterRef.current;
    if (!src) throw new Error('卡片尚未就绪');
    // 离屏按 600px 原尺寸渲染并序列化（内联样式，无外部图片/字体，canvas 不会被污染）
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-9999px;top:0;width:600px;pointer-events:none;';
    const clone = src.cloneNode(true) as HTMLDivElement;
    host.appendChild(clone);
    document.body.appendChild(host);
    try {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const w = 600;
      const h = Math.ceil(clone.getBoundingClientRect().height);
      const xhtml = new XMLSerializer().serializeToString(clone);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><foreignObject width="100%" height="100%">${xhtml}</foreignObject></svg>`;
      const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('卡片图渲染失败'));
        img.src = url;
      });
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = w * scale;
      canvas.height = h * scale;
      const ctx = canvas.getContext('2d')!;
      ctx.scale(scale, scale);
      ctx.fillStyle = '#faf8f4';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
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
      } else if (isMobileView()) {
        await showResult(blob, '当前浏览器不支持直接复制图片，请长按图片保存或发送给朋友');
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
      if (isMobileView()) {
        await showResult(blob, '长按图片可保存到相册或发送给朋友');
      } else {
        downloadBlob(blob);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成卡片失败');
    } finally {
      setBusy(false);
    }
  }

  async function nativeShare() {
    setBusy(true); setError('');
    try {
      const blob = await renderPngBlob();
      const file = new File([blob], `astralseek-${deal.id}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `${deal.co} · ${deal.round}`, text: `${deal.co} ${deal.round} 融资 ${formatMoney(deal.amt)}`, url: shareUrl });
      }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setError('系统分享已取消或不可用，可复制链接或保存图片');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="share-mask" onClick={onClose}>
      <div className="share-dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="分享交易卡片">
        <div className="share-head">
          <span>分享交易卡片</span>
          <button className="modal-close" onClick={onClose} aria-label="关闭"><X size={14} /></button>
        </div>
        <div className="share-preview" ref={previewRef}>
          <div className="share-stage" style={{ width: 600 * fit.scale, height: fit.height * fit.scale }}>
            <div className="share-scaler" style={{ transform: `scale(${fit.scale})` }}>
              <div ref={posterRef}>
                <style>{POSTER_CSS}</style>
                <div className="share-poster">
              <div className="sp-brand">
                <Star />
                <span className="sp-brand-name">PRIMARY MARKET BILLBOARD</span>
                <span className="sp-brand-url">astralseek.ai</span>
              </div>
              <div className="sp-body">
                <div className="sp-co">{deal.co}</div>
                <div className="sp-meta">
                  <span>{deal.mkt}</span><i>·</i><span>{themeLabel(deal)}</span><i>·</i>
                  <span>{deal.date}</span><i>·</i><span>{deal.round}</span>
                </div>
                <div className="sp-figs">
                  <div>
                    <div className="sp-fig-label">融资金额</div>
                    <div className="sp-fig-val">{formatMoney(deal.amt)}</div>
                    <div className="sp-fig-sub">≈${deal.amtUSDm}M</div>
                  </div>
                  <div>
                    <div className="sp-fig-label">本轮估值</div>
                    <div className={`sp-fig-val ${v.estimated ? '' : 'gold'} sp-fig-val-bold`}>{v.short}</div>
                  </div>
                </div>
                {deal.investors && (
                  <div className="sp-sec">
                    <div className="sp-sec-label">本轮参与机构</div>
                    <div className="sp-sec-body">{deal.investors}</div>
                  </div>
                )}
                {deal.progress && (
                  <div className="sp-sec">
                    <div className="sp-sec-label">项目发展情况</div>
                    <div className="sp-sec-body">{deal.progress}</div>
                  </div>
                )}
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
                    <Star />
                    <span>打开卡片链接，查看可点击来源与完整详情 ↗</span>
                    <span className="sp-cta-url">astralseek.ai/?deal={deal.id}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="share-foot">
          {canNativeShare && (
            <button className="fnkey fnkey-primary" onClick={nativeShare} disabled={busy}>
              <Share2 size={12} /> 分享卡片与链接
            </button>
          )}
          <button className="fnkey" onClick={copyImage} disabled={busy} title="复制卡片图片到剪贴板（不支持时自动下载）">
            {copied === 'image' ? <Check size={12} /> : <ImageIcon size={12} />} {copied === 'image' ? '已复制图' : '复制卡片图'}
          </button>
          <button className="fnkey" onClick={saveImage} disabled={busy} title="保存 PNG 卡片到本地">
            <Download size={12} /> 保存图片
          </button>
          <button className="fnkey fnkey-primary" onClick={copyLink} title="复制后对方打开即为 astralseek.ai 上的这张卡片，来源链接可点击">
            {copied === 'link' ? <Check size={12} /> : <Link2 size={12} />} {copied === 'link' ? '已复制链接' : '复制卡片链接'}
          </button>
        </div>
        {error && <div className="share-tip">{error}</div>}
        {result && (
          <div className="share-result" role="dialog" aria-label="图片已生成">
            <div className="share-result-head">
              <span>图片已生成</span>
              <button className="modal-close" onClick={() => setResult(null)} aria-label="返回"><X size={14} /></button>
            </div>
            <div className="share-result-body">
              <img className="share-result-img" src={result.url} alt={`${deal.co} 分享卡片`} />
              <p className="share-result-hint">{result.hint}</p>
            </div>
            <div className="share-result-foot">
              <a className="fnkey fnkey-primary" href={result.url} download={`astralseek-${deal.co}-${deal.id}.png`}>
                <Download size={12} /> 下载图片
              </a>
              <button className="fnkey" onClick={() => setResult(null)}><X size={12} /> 返回</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
