/** 轻提示 / 注释气泡的统一停留时长。 */
export const AUTO_HIDE_MS = 2000;

let releaseShield: (() => void) | null = null;

/**
 * 点空白收起浮层时，只吞掉这一次 pointerdown 对应的 click。
 * 必须在 pointerdown 的捕获阶段调用，避免背景按钮、链接和交易行同时响应。
 */
export function shieldNextClick(): void {
  if (releaseShield) return;

  let upTimer = 0;
  const swallow = (ev: MouseEvent) => {
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();
    cleanup();
  };
  const onUp = () => {
    // click 紧跟 pointerup 派发；留一点余量兼容触屏的合成 click。
    upTimer = window.setTimeout(cleanup, 400);
  };
  const onCancel = () => cleanup();
  const fallback = window.setTimeout(cleanup, 1200);

  function cleanup() {
    document.removeEventListener('click', swallow, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', onCancel, true);
    window.clearTimeout(upTimer);
    window.clearTimeout(fallback);
    if (releaseShield === cleanup) releaseShield = null;
  }

  document.addEventListener('click', swallow, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onCancel, true);
  releaseShield = cleanup;
}
