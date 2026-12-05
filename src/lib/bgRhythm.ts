/**
 * R11 视觉同源单源模块（规则一/规则二）——**bg-field 与 Starfield 共用同一份常数**，
 * 禁止两处各写一份（守卫按 import + 常量名断言）。
 *
 * 1) `SKY_POLE`：星轨极点的画布分数坐标（x 向右、y 向下，[0.5, 1.02] = 底边中点略出屏）。
 *    Starfield sky 模式用它当圆心；bg-field 用它当「极淡微亮核」的引力中心
 *    （shader 里 y 轴翻转：uv.y = 1 − pole.y）。
 * 2) `breathAt`：~90s 周期的慢呼吸（0.85 ± 0.25，**幅度硬上限 ±25%**；
 *    R11c-3 用户 2026-10-26「加强到可感知」由 ±0.15 提升）。
 *    以**绝对时间**（`Date.now()/1000`）取相位 ⇒ 两组件不管谁先挂载都同相。
 */

export const SKY_POLE = [0.5, 1.02] as const;

/** 慢呼吸周期（秒） */
export const BREATH_PERIOD_S = 90;
/** 幅度（±0.25 = ±25%，R11c-3 用户口径「加强到可感知」；原 ±0.15 已作废，禁超 ±25%） */
export const BREATH_AMP = 0.25;

/** 绝对时间 → 呼吸系数（0.60 ~ 1.10） */
export function breathAt(epochSeconds: number): number {
	return 0.85 + BREATH_AMP * Math.sin((2 * Math.PI * epochSeconds) / BREATH_PERIOD_S);
}

/** 面板用：当前呼吸系数（两组件同一调用口径） */
export function breathNow(): number {
	return breathAt(Date.now() / 1000);
}
