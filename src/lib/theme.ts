// ── 「星昼 / 星夜」双主题（对齐 astralseek.bio 门户口径） ────────────────────
// 偏好键与门户同键同值（astralseek.theme = 'light' | 'dark'），跨站一致；
// 默认 = 星昼 light（门户 QA-137 裁定口径）；index.html 的 boot 脚本在首帧前
// 已把 data-theme 与首帧钉色写好，这里负责运行期切换。

export const THEME_KEY = 'astralseek.theme';

export type Theme = 'light' | 'dark';

/** 主题三件套钉色表（与 index.html boot 脚本共用同一份字面量，不得漂移） */
export const THEME_PINS: Record<Theme, { bg: string; colorScheme: string; themeColor: string }> = {
  light: { bg: '#ffffff', colorScheme: 'light', themeColor: '#FFFFFF' },
  dark: { bg: '#000000', colorScheme: 'dark', themeColor: '#000000' },
};

/** 当前主题：以 boot 脚本写到 <html data-theme> 上的为准 */
export function getTheme(): Theme {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

/** 应用主题：属性 + 首帧钉色 + meta 三件套 + 图标（透明底、两种主题都用荧光亮绿）同进退（不写 localStorage） */
export function applyTheme(t: Theme): void {
  const pin = THEME_PINS[t];
  const de = document.documentElement;
  de.setAttribute('data-theme', t);
  de.style.setProperty('background-color', pin.bg);
  de.style.setProperty('color-scheme', pin.colorScheme);
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', pin.themeColor);
  const fav = document.getElementById('favicon');
  if (fav) fav.setAttribute('href', t === 'dark' ? './favicon.svg?v=0.0.11' : './favicon-light.svg?v=0.0.11');
}

/** 持久化 + 应用（切换按钮入口） */
export function setTheme(t: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    // 隐私模式等：仅本页生效
  }
  applyTheme(t);
}
