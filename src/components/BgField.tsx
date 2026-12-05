/**
 * 【2026-12-05 移植自 astralseek-portal portal/components/bg-field.tsx，与 astralseek.bio 统一】
 * 适配：去 "use client"（Vite）；bgRhythm 改相对路径；去 chat-has-content 内容态逻辑
 * （billboard 无会话态，恒显示）；主题检测 data-theme="light" 与本站一致零改动。
 * 原注释保留如下——
 * R7 项1（2026-10-26 15:1x 用户拍板**方案 B**，取代光斑穿场方案）：黑金背景 = 自写 WebGL2
 * 噪声场（思路参照 deepseek.com 实测拆解：Ashima simplex 噪声 + fbm + 域扭曲 + 缓速旋涡；
 * Ashima snoise 是 MIT 公版技法、域扭曲是公开图形学公式——着色器逐行自写，配色/参数全部自定，
 * 不抄 DS chunk）。配色只用 token 换算值：gold-mist (216,198,150) / gold (201,180,144) /
 * 烬金 (170,120,64)，alpha:true 叠在 --bg #0a0908 上（globals.css「R7 项1 背景层」段：
 * html 持底色 + body 透明 + .bgField fixed/inset:0/z-index:-1/pointer-events:none）。
 *
 * 纪律五条（用户拍板，守卫锁源码）：
 *  ① powerPreference:"low-power" + maxDpr 1.5 封顶；
 *  ② document.hidden → cancelAnimationFrame 停帧（visibilitychange 恢复）；
 *  ③ prefers-reduced-motion → 只渲首帧（无 rAF 循环）；
 *  ④ **内容态**不显示：空态门户（/ 无消息）显示；进入**有消息的会话**后隐藏并停帧
 *     （R7 Bug C 修正：旧实现按 pathname==="/" 整页排除，连空态门户也看不到，与既定口径不符）；
 *  ⑤ WebGL2 不可用 → 静默不渲染（纯黑底，无兜底层）。
 *
 * R14（2026-10-27 尚博「极光冷调」）：在既有黑金三色**之后**追加一层极淡的冷调
 * （克莱因蓝 #002FA7 + 同族低饱和紫 #5B4FA8），形成类极光帘幕。冷调只在场强**低密度区
 * ∩ 外围带**出现（第二条低频噪声作包络，与 goldField 解耦），alpha 增量 ≤0.05；
 * 既有 alpha 剖面（暗区透明/天光带/poleCore/负形椭圆 mask/uBreath/出口 ×0.35）与三色
 * token 混色顺序**逐位不动**。档位开关 AURORA_LEVEL（1=A 微微默认 / 2=B 稍显 / 0=关）。
 *
 * R14c2（2026-10-27 尚博换参考图拍板，**C2 由「环带帘幕」改为「巨环弧光」**）：
 * 参考图 = 一个被视口裁切的巨大椭圆环（圆心 0.50/0.56、rx 0.33W / ry 0.32H、px 宽高比 ≈1.65），
 * 可见只有下半弧 + 左右两侧升起段；弧缘极细亮芯 + mid + halo 三层高斯柔光（无硬边）；
 * **沿弧走色**：左端蓝紫 #5B3FD0 → 品红 → 正下方暖白黄 #FFE9A8（最亮点），环内品红偏紫柔弥散，
 * 环外右侧一层极淡暗红雾 #5A1418。参考图**无可见噪声/条纹**，故本层**不采样任何噪声**（纯平滑渐变 + 泛光），
 * 与既有金场/冷调噪声完全解耦。两套色相变体（V1 黑金谐调 / V2 参考原色）只换色相表，
 * 几何与包络共用；档位 AURORA_LEVEL=3 承载 C2（默认仍 1），uArcGain=0 时整段跳过 ⇒
 * 0/1/2 档逐字节等价 R14。所有强度仍走 `auroraEnv × uAurora` 单一出口。
 *
 * R14c3（2026-10-27 尚博拍板「不要圆弧」）：4 档 = **噪声场整体换色**——fbm/域扭曲/漂移/
 * 呼吸/四重门控/出口 ×0.35 与 alpha 剖面**全不动**，只把「黑→金」单色场按 V1 色相表
 * 重新着色，并**逐像素保持 Rec.709 luma**（lumaKeep：按目标亮度缩放色相色，越界时向
 * 同亮度中性色去饱和 ⇒ luma 严格不变）；变的是色相与饱和，不是明暗，故可读性/卡片
 * 对比度/既有验收天然不受影响。色相表 2026-11-03 经 QA-2026-104 修订（克莱因蓝
 * #002FA7 最冷/最暗锚 + 红/橙桥 #B5443C 绯修绿漂移），2026-11-04 再经 QA-2026-107
 * 「噪声场去金」重开改锁：V1 双表撤全部金停靠点——#D9A441/#FFE9A8/品红偏金 0.6 混/
 * 暖金目标全撤，冷端=克莱因蓝主调、暖端=绯/猩红主调（#B5443C 桥 / #E0384A 暖端），
 * 最亮改浅玫瑰暖白 #FFD9D9（非金），全程任一插值点 G 不主导。
 * 两套映射（uHueMap）：M1 空间映射＝以星轨极点方位角 θ 取色（左缘克莱因蓝 / 右绯猩红 / 下暖绯）；
 * M2 强度映射＝按场强取色（暗克莱因蓝 / 中品红 / 暖猩红 / 最亮浅玫瑰暖白）。**零新增噪声采样**。
 *
 * QA-2026-131（2026-11-04 裁定「light 版噪声场怎么消失了」）：**星昼独立参数化场**——
 * 同一套噪声基（goldField / n / sw，零新增采样组）在 `uLight > 0.5` 分支里重取包络与配色：
 * 奶白基底 + 蓝雾（克莱因蓝 #002FA7 极低 alpha）+ 金色暖点（#C9A24B→#D9A441，稀疏高带）、
 * **无红**（色相两端只在「蓝→金」区间）、强度低于星夜（LIGHT_* 常量单点标定）。
 * QA-2026-155（2026-11-05 v148 热修复核 🟠P1）：金蓝比例**再对调回金主导**——
 * QA-148 的对调被裁定推翻：星昼必须「金色大于蓝色」。金暖点回升为主调
 * （峰值取回 0.08）、蓝雾降为衬（峰值 0.04，仍可见）；星夜（uLight=0）时
 * 该分支整段跳过 ⇒ 既有 (col, a) 全部计算与输出**逐字节零变化**（证据：
 * _progress_log/qa130-140_theme_evidence 的 pre/post 星夜对拍，canvas FNV 指纹
 * c4275968:1080000 前后一致）。
 */
import { useEffect, useRef } from "react";
import { SKY_POLE, breathNow } from "../lib/bgRhythm";

/** 顶点：全屏三角形（三次顶点调用，无 VBO 属性表之外的任何几何） */
const BG_VERT = `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }
`;

/** 片元：simplex 3D（Ashima MIT 公版规范化书写）→ 二阶 fbm → 双层域扭曲 → 黑金三色调。
 *  输出 alpha=场强（暗区全透明露出 --bg 实底），顶部天光加权 + 边缘暗角。 */
const BG_FRAG = `#version 300 es
precision mediump float;

uniform vec2 uResolution;
uniform float uTime;
// R11 D3/D4：极点（shader 空间 y 已翻转）与共享慢呼吸系数（绝对时间相位）
uniform vec2 uPole;
uniform float uBreath;
// R14：极光冷调 alpha 增量（档位常量单源，见 TS 侧 AURORA_LEVEL；上限 0.05）
uniform float uAurora;
// R14c2：C2「巨环弧光」——峰值增益（0 = A/B/0 档整层关闭；≈16.4 = C2 档，把 uAurora 的 0.05
// 口径放大到 C2 峰值）与色相变体（0 = V1 黑金谐调 / 1 = V2 参考原色）
uniform float uArcGain;
uniform float uArcVariant;
// R14c3：噪声场整体换色——开关（0 = 0/1/2/3 档整段跳过；1 = 4 档）与映射方式（0 = M1 空间 / 1 = M2 强度）
uniform float uHueMix;
uniform float uHueMap;
// QA-2026-131：星昼场开关（0 = 星夜，本分支整段跳过 ⇒ 星夜逐字节零变化；1 = 星昼）
uniform float uLight;
out vec4 fragColor;

vec3 mod289v3(vec3 x){ return x - floor(x * (1.0/289.0)) * 289.0; }
vec4 mod289v4(vec4 x){ return x - floor(x * (1.0/289.0)) * 289.0; }
vec4 permute289(vec4 x){ return mod289v4((x * 34.0 + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r){ return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289v3(i);
  vec4 p = permute289(permute289(permute289(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float nInv = 1.0/7.0;
  vec3 ns = nInv * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

// 单阶 fbm（与 DS 同款 1-octave 口径：黑金场是低频大形，高频 octave 看不见但吃 GPU 预算；
// 叠加 BG_RENDER_SCALE 半分辨率渲染——SwiftShader/集显低功耗档实测帧耗即此两级阀门）
float fbm(vec3 p){
  return snoise(p);
}

// 域扭曲：噪声扭曲噪声坐标、连扭两层（iq 公开公式 fbm(p+fbm(p+fbm(p))) 结构）
float goldField(vec2 uv, float t){
  vec2 q = vec2(
    fbm(vec3(uv * 0.9, t * 0.055)),
    fbm(vec3(uv * 0.9 + vec2(5.2, 1.7), t * 0.055 + 2.6)));
  vec2 r = vec2(
    fbm(vec3((uv + 1.7 * q) * 0.8 + vec2(2.4, 8.1), t * 0.045 + 0.9)),
    fbm(vec3((uv + 1.7 * q) * 0.8 + vec2(8.3, 2.8), t * 0.045 + 5.1)));
  return fbm(vec3((uv + 1.9 * r) * 0.6, t * 0.04));
}

// R14（2026-10-27 尚博「极光冷调」）：**第二条低频噪声**——与 goldField 完全解耦
// （独立尺度/相位/漂移速率：t*0.012 / t*0.008，比金场 t*0.04~0.055 慢 3~5 倍 ⇒ 「慢速漂移」；
//  x 压扁、y 拉伸 ⇒ 横向帘幕走向，读作极光而非第二层金雾）。只作冷调包络，
// 不参与黑金场的 f / n / sw 任何计算（红注入：把它的参数改回 goldField 的 0.9/0.8/0.6 即红）。
float auroraField(vec2 uv, float t){
  float b0 = fbm(vec3(uv.x * 0.55 + 11.3, uv.y * 1.25 + 4.1, t * 0.012));
  float b1 = fbm(vec3(uv.x * 0.31 + 3.7, uv.y * 0.78 + 9.4, t * 0.008 + 21.0));
  return b0 * 0.62 + b1 * 0.38;
}

// ── R14c3（2026-10-27 尚博拍板「不要圆弧」）：噪声场整体换色的三个纯查表函数（零噪声采样）──

// 亮度守恒：把色相色 c 按目标亮度 L（Rec.709 luma）缩放；若缩放后越界（>1），
// 向**同亮度**中性色 vec3(L) 去饱和 —— luma 是线性加权，mix 两端的 luma 都等于 L ⇒ 结果 luma 严格 = L。
// （直接 clamp 会吃掉 B 通道的过冲、把亮度改小，故必须先等价去饱和再返回。）
vec3 lumaKeep(vec3 c, float L){
  float lc = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 s = c * (L / max(lc, 1e-4));
  float mx = max(max(s.r, s.g), s.b);
  s = mix(s, vec3(L), clamp((mx - 1.0) / max(mx - L, 1e-4), 0.0, 1.0));
  return clamp(s, 0.0, 1.0);
}

// M1 空间色相：t = θ/180（0 = 右 / 1 = 左），warmW = 下方暖端权（屏幕下部 + 极点附近取大）。
// QA-2026-104（2026-11-03 裁定席追加「噪声场加克莱因蓝＋修绿漂移」）：
//  - 最左端（t→1 冷端）克莱因蓝 #002FA7 锚（最冷/最暗），原靛蓝 #2B2470 降为中冷过渡；
//  - 暖端走红/橙桥绯 #B5443C。
// QA-2026-107（2026-11-04 裁定席「噪声场去金」重开）：V1 双表**撤全部金停靠点**——
//  原 t=0「#8E2F86→#B5443C→#D9A441 桥接 0.6 混」与 goldW 目标 #D9A441（暖金）一并作废：
//  暖端改绯/猩红主调（t=0=猩红 #E0384A、warmW 目标=绯 #B5443C），最亮档不再出现金/暖白黄。
//  冷端维持克莱因蓝主调。映射结构/smoothstep 段距/lumaKeep/alpha 逐字不动。
// 端点纪律（107 扩锁）：#002FA7/#5B3FD0/#2B2470/#8E2F86/#B5443C/#E0384A 全部 G 不主导，
//  且两表函数体内不得再出现任何金停靠点（#D9A441/#FFE9A8 及其换算值）。
vec3 hueSpatial(float t, float warmW){
  vec3 c = vec3(0.878, 0.220, 0.290);                                // 0.00 猩红 #E0384A（暖端——107 撤金）
  c = mix(c, vec3(0.557, 0.184, 0.525), smoothstep(0.00, 0.30, t));  // #8E2F86 品红
  c = mix(c, vec3(0.357, 0.247, 0.816), smoothstep(0.30, 0.55, t));  // #5B3FD0 蓝紫
  c = mix(c, vec3(0.169, 0.141, 0.439), smoothstep(0.55, 0.80, t));  // #2B2470 靛蓝（中冷过渡）
  c = mix(c, vec3(0.000, 0.184, 0.655), smoothstep(0.80, 1.00, t));  // #002FA7 克莱因蓝（最冷/最暗锚）
  return mix(c, vec3(0.710, 0.267, 0.235), clamp(warmW, 0.0, 1.0));  // 下暖 → 绯 #B5443C（107：原暖金目标撤销）
}

// M2 强度色相：t = 场强（原 col 亮度单调映射）。QA-2026-104：最暗端克莱因蓝 #002FA7
// （原 #5B3FD0 蓝紫降为中暗过渡），品红→暖过渡走红/橙桥 #B5443C 绯。
// QA-2026-107（去金）：亮部 #D9A441 改猩红 #E0384A（暖端），高光 #FFE9A8（暖白黄）改
//  浅玫瑰暖白 #FFD9D9——非金；全程 G 不主导（新段验算：绯→猩红 G<R 恒真；猩红→浅玫瑰
//  G≥R 需 t≥1.29 不存在，端点 t=1 处 G=B=0.851<R=1.0）。lumaKeep 逐像素守恒不动。
// 停靠点亮度（Rec.709 luma）：0.179→0.312→0.288→0.358→0.342→0.872——亮度序由 lumaKeep
// 逐像素守恒、输出亮度不受影响（段距/smoothstep 逐字不动）。
vec3 hueIntensity(float t){
  vec3 c = vec3(0.000, 0.184, 0.655);                                // #002FA7 克莱因蓝（最暗锚）
  c = mix(c, vec3(0.357, 0.247, 0.816), smoothstep(0.00, 0.20, t));  // #5B3FD0 蓝紫（中暗过渡）
  c = mix(c, vec3(0.557, 0.184, 0.525), smoothstep(0.20, 0.42, t));  // #8E2F86 品红（中调）
  c = mix(c, vec3(0.710, 0.267, 0.235), smoothstep(0.42, 0.64, t));  // #B5443C 绯（红/橙桥——修绿漂移）
  c = mix(c, vec3(0.878, 0.220, 0.290), smoothstep(0.64, 0.86, t));  // #E0384A 猩红（暖端——107 撤金）
  c = mix(c, vec3(1.000, 0.851, 0.851), smoothstep(0.86, 1.00, t));  // #FFD9D9 浅玫瑰暖白（最亮——非金）
  return c;
}

// R14c2（2026-10-27 参考图改版）：C2「巨环弧光」**沿弧色相表**。
// θ 单位=度，从 +x 轴逆时针、**y 向下**量角：0=右 / 70=右下 / 90=正下 / 130=左下 / 180=左 / 200=左上。
// 两套变体共用同一几何与包络，只换这张表（uArcVariant：0=V1「黑金谐调」/ 1=V2「参考原色」）：
//  V1 冷端蓝紫 #5B3FD0 → 中段压饱和品红 #8E2F86 → 暖端=本站金 #D9A441（与卡片金线同源，风险最低）；
//  V2 参考原色：蓝紫 #5B3FD0 → 品红 #C2189A → 猩红 #E0384A → 暖白黄 #FFE9A8。
// 两套共用 90° 的暖白黄峰值 #FFE9A8（参考图正下方最亮点）。
// 色彩纪律：所有端点 G 通道都不主导（G 同时 ≥R 与 ≥B 的绿相一个都没有）⇒ 不会把黑金调脏。
vec3 arcHue(float thDeg, float vv){
  // 7 个停靠点（V1, V2 成对）：0° / 40° / 70° / 90° / 130° / 180° / 200°
  vec3 c0   = mix(vec3(0.420, 0.290, 0.090), vec3(0.353, 0.078, 0.094), vv); // 暗金褐 / #5A1418
  vec3 c40  = mix(vec3(0.610, 0.440, 0.140), vec3(0.627, 0.141, 0.282), vv); // 深金   / 深绯
  vec3 c70  = mix(vec3(0.851, 0.643, 0.255), vec3(0.878, 0.220, 0.290), vv); // #D9A441 / #E0384A
  vec3 c90  = vec3(1.000, 0.914, 0.659);                                      // #FFE9A8（两套共用）
  vec3 c130 = mix(vec3(0.557, 0.184, 0.525), vec3(0.761, 0.094, 0.604), vv); // #8E2F86 / #C2189A
  vec3 c180 = vec3(0.357, 0.247, 0.816);                                      // #5B3FD0（两套共用）
  vec3 c200 = vec3(0.169, 0.141, 0.439);                                      // #2B2470 靛蓝（左上冷端，共用）
  // 左上弧（θ<−90°，左上升段越过水平线）折回 360+θ 落到靛蓝端：否则落到 c0 的暗金端点、把左上弧染成琥珀色；
  // 右上弧（−90°<θ<0°）保持负角 ⇒ 仍取 c0 暖端（参考图右端是暗红/暗金，不是靛蓝）。
  thDeg = thDeg < -90.0 ? thDeg + 360.0 : thDeg;
  vec3 c = c0;
  c = mix(c, c40,  smoothstep(0.0, 40.0, thDeg));
  c = mix(c, c70,  smoothstep(40.0, 70.0, thDeg));
  c = mix(c, c90,  smoothstep(70.0, 90.0, thDeg));
  c = mix(c, c130, smoothstep(90.0, 130.0, thDeg));
  c = mix(c, c180, smoothstep(130.0, 180.0, thDeg));
  c = mix(c, c200, smoothstep(180.0, 200.0, thDeg));
  return c;
}

// QA-2026-131：星昼场强度常量（**唯一标定入口**；改动即改「比星夜更淡 / 可见」两条验收）。
// 标定口径：雾峰值 ≈0.055、暖点峰值 ≈0.085、总 alpha 硬上限 0.12 —— 星昼实测 mean|Δ|
// （对纯奶白底）低于星夜场实测值，且逐像素可辨（见 _progress_log/qa130-140_theme_evidence）。
// QA-2026-155（2026-11-05 v148 热修复核 🟠P1）：金蓝比例**再对调回金主导**——
// 金暖点峰值取回 0.08（主调）、蓝雾峰值 0.04（可见作衬）；金:蓝 alpha 比 2:1（>1.5:1 裁定线）。
// LIGHT_ALPHA_MAX 不变。全部改动只在 uLight>0.5 分支内 ⇒ 星夜路径逐字节零变化
// （canvas 指纹 pre/post 对拍实证）。
const float LIGHT_MIST_A = 0.04;
const float LIGHT_WARM_A = 0.08;
const float LIGHT_ALPHA_MAX = 0.12;

void main(){
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 p = vec2(uv.x * aspect, uv.y) * 1.0;
  float t = uTime;
  float f = goldField(p, t);
  float n = f * 0.5 + 0.5;
  // 缓速旋涡量（噪声随场缓移），比 DS 更慢更沉
  float sw = snoise(vec3(p * 0.7 + f * 1.3, t * 0.03)) * 0.5 + 0.5;
  // 黑金三色（token 换算值）：烬金 (170,120,64) / gold (201,180,144) / gold-mist (216,198,150)
  vec3 ember = vec3(170.0, 120.0, 64.0) / 255.0;
  vec3 gold = vec3(201.0, 180.0, 144.0) / 255.0;
  vec3 mist = vec3(216.0, 198.0, 150.0) / 255.0;
  vec3 col = ember;
  col = mix(col, gold, smoothstep(0.42, 0.72, n + sw * 0.18));
  col = mix(col, mist, smoothstep(0.62, 0.9, sw * n));
  // ── R14（2026-10-27 尚博「极光冷调」）：黑金三色混完之后，再叠一层极淡冷调 ──────────
  // 冷调 token：克莱因蓝 #002FA7 = (0,47,167)（尚博指定）；紫取**同族低饱和** #5B4FA8 =
  // (91,79,168)——H251°（Klein H223°+28°，同一冷调族）、S36%；不用 #6B4CFF 的 S100%
  // 是因为后者在黑底低 alpha 下容易泛霓虹/赛博味，与「黑金仍是主调」相冲。
  vec3 klein = vec3(0.0, 47.0, 167.0) / 255.0;
  vec3 violet = vec3(91.0, 79.0, 168.0) / 255.0;
  // 冷调包络 = ①冷噪声高带（稀疏帘幕）∩ ②金的**低密度区** ∩ ③**外围带** ∩ ④顶部天光保金：
  //   ② 复用金场同一判据口径 n + sw·0.18（与上面三色混色同式），只取低端 ⇒ 金核零染色；
  //   ③ 与 R10 D2 负形椭圆 mask 同轴心（length(uv-0.5)），等价于「椭圆之外」——
  //      中间安静区不染色，冷调只挂在外围（不另立第二套几何）；
  //   ④ 顶部天光带（v>0.80 起收）不叠冷 ⇒ 屏顶那层薄金雾仍是纯金。
  // 四者相乘（非相加）⇒ 冷调不会整屏铺蓝，也不改变金的亮度分布。
  float aur = auroraField(p, t) * 0.5 + 0.5;
  float auroraBand = smoothstep(0.36, 0.78, aur);
  float auroraLowGold = 1.0 - smoothstep(0.50, 0.76, n + sw * 0.18);
  float auroraOuter = smoothstep(0.22, 0.54, length(uv - 0.5));
  // ④ 顶部天光带**保金**：v>0.74 起收掉冷调（throat 0.74→0.88，天光带 v>0.9 全金），顶部薄金雾不被染蓝。
  float auroraTopGuard = 1.0 - smoothstep(0.74, 0.88, uv.y);
  float auroraEnv = auroraBand * auroraLowGold * auroraOuter * auroraTopGuard;
  // 冷调色相：蓝为主，紫只在冷带核心（≤40% 混入）⇒ 族内蓝→蓝紫渐变，不出洋红/青。
  vec3 auroraCol = mix(klein, violet, smoothstep(0.55, 0.95, aur) * 0.40);
  // ── R14c2（2026-10-27 参考图改版，尚博拍板）：C2「巨环弧光」────────────────────────────
  // 几何按参考图量化解剖：**被视口裁切的巨大椭圆环**，圆心 (0.50,0.56)（屏幕坐标、y 向下），
  // 横半径 0.33W / 纵半径 0.32H（px 宽高比 ≈1.65，非正圆）；可见部分只有下半弧 + 左右两侧
  // 升起段，上半弧由纵向包络 vEnv 归零（参考图上半弧被裁掉/几乎不可见）。
  // 弧缘三层高斯柔光（**无硬边**）：芯 σ=0.0032（≈2px@2560 / ≈4px@1280）/ mid ≈20px / halo σ≈0.05W（≈120~200px@2560）。
  // 参考图是纯平滑渐变 + 泛光、无可见噪声 ⇒ 本层**不采样任何噪声**（0 新增采样组）。
  // uArcGain=0（A/B/0 档）时整段跳过 ⇒ 那三档逐字节等价 R14。
  if (uArcGain > 0.5) {
    float sy = 1.0 - uv.y;                              // 屏幕纵向（0 顶 / 1 底）
    vec2 sd = vec2(uv.x - 0.50, sy - 0.56);             // 相对椭圆圆心
    vec2 q = sd / vec2(0.33, 0.32);                     // 椭圆归一化（rx=0.33W / ry=0.32H）
    float er = length(q);                               // 1 = 弧缘
    float d = (er - 1.0) * 0.33;                        // 到弧缘的近似距离（视口宽归一化；d<0 弧内）
    // 半径极缓潮汐（±0.005W ≈ ±6px@1280）：弧光整体起伏（动效取证的像素位移来源之一）
    float dT = d + 0.005 * sin(t * 0.13 + 0.4);
    // 亮芯 σ：内部缓冲只有 CSS 的 0.5 倍（BG_RENDER_SCALE），σ 窄于 1 内部像素会「串珠」锯齿，
    // 故取 0.0032（≈2 内部像素 / ≈4px@1280）——仍远细于环半径 0.33W，观感仍是「极细亮芯」。
    float kc = dT / 0.0032;
    float km = dT / 0.018;                              // mid σ（≈20px）
    float kh = dT / 0.062;                              // halo σ（≈0.05W）
    float rimA = exp(-kc * kc) * 0.92 + exp(-km * km) * 0.36 + exp(-kh * kh) * 0.13;
    float thDeg = degrees(atan(sd.y, sd.x));            // 0=右 / 90=正下 / 180=左
    vec3 rimCol = arcHue(thDeg, uArcVariant);
    // 纵向包络：下半视口权重 1、上半视口 →0（上半弧裁掉；顶部天光带 v>0.88 零污染）
    float vEnv = smoothstep(0.34, 0.52, sy);
    // 环内柔弥散：品红偏紫，靠下弧内侧最亮、向上迅速衰减到近黑（不压正文对比度）
    float fillIn = 1.0 - smoothstep(0.40, 1.0, er);
    float fillV = smoothstep(0.68, 0.99, sy);
    float fillWarm = smoothstep(0.72, 0.95, sy);
    vec3 fillCol = mix(mix(vec3(0.42, 0.24, 0.12), vec3(0.47, 0.09, 0.33), 1.0 - uArcVariant), rimCol, 0.55 * fillWarm);
    float fillA = fillIn * fillV * 0.15;
    // 环外右侧暗红雾（≈#5A1418 极低 α）；左上冷靛近黑，不另加（避免抬顶部天光带）
    float fogOut = smoothstep(0.98, 1.10, er) * smoothstep(0.58, 0.86, uv.x) * smoothstep(0.40, 0.62, sy);
    float fogA = fogOut * 0.014;
    // 三层同屏：按 alpha 加权求「一个」代表色 —— 冷层始终只有一个 alpha 项，交既有 source-over 合成
    float aRim = rimA * vEnv;
    float aSum = aRim + fillA + fogA + 1e-5;
    vec3 cSum = (rimCol * aRim + fillCol * fillA + vec3(0.353, 0.078, 0.094) * fogA) / aSum;
    // 慢呼吸（自有时钟：t*0.18 × BG_SPEED 0.35 ⇒ ω≈0.063 rad/s ≈ 100s 周期、±8%）：
    // 弧光是活体不是死图；与既有 uBreath 正交（不改既有剖面）
    float arcPulse = 1.0 + 0.08 * sin(t * 0.18 + 0.7);
    // uArcGain = C2 峰值 / uAurora（见 TS 侧 arcGainOf）：uAurora 被 A/B「微微」口径钳在 0.05，
    // 这里把 0..1 的包络映到 C2 峰值；uAurora=0（0 档 / 降级）时冷层仍恒为 0。
    auroraEnv = clamp(aSum, 0.0, 1.0) * arcPulse * uArcGain;
    auroraCol = cSum;
  }
  // R14c3（2026-10-27 尚博拍板）：4 档**不叠任何额外 alpha**（换色只改 col）——
  // 旧全局冷层在这里就关掉（必须在 auroraCold 之前生效），0/1/2/3 档 uHueMix=0 ⇒ 逐字节乘 1.0 不变。
  auroraEnv *= (1.0 - uHueMix);
  // 冷调 alpha 增量：上限 = uAurora（A 档/AURORA_ALPHA_A，B 档 ×2，硬上限 0.05）。
  // 它**不乘** mask/天光/暗角/呼吸/出口 0.35——既有 alpha 剖面逐位不动，冷调自带包络收边。
  float auroraCold = auroraEnv * uAurora;
  // 强度 = 场强（暗区全透明露出 --bg 实底）；稀疏场：多数区域沉底、少数亮核泛光——
  // 氛围层口径（不抢内容）；另加一条与场无关的**顶部天光**微亮带（1−smoothstep(0,0.42,uv.y)），
  // 让屏顶恒有一层薄金雾（验收口径的顶部带由它托底）
  float a = 0.025 + smoothstep(0.40, 0.84, n) * 0.15 + smoothstep(0.60, 0.94, n + sw * 0.18) * 0.07;
  // R10 D2（2026-10-26 用户：「中间安静、边缘活」）：**负形椭圆软衰减**——
  // 以视口中心 (0.5,0.5) 为心，椭圆直径 = 视口宽 55% × 高 60%（半轴 0.275 / 0.30），
  // 椭圆内场强压到 30%，椭圆外保持现状；过渡带用 smoothstep(1.0→1.40) 软过渡
  // （半径归一到椭圆边界，**无硬边界**）。叠加顺序（务必遵守）：
  //   ① 场强三色/基础强度 → ② **本负形 mask（只作用在「场」上）** →
  //   ③ R11 D3 极点微核（R11c-2 起加强到可感知：≤0.06 增量，叠加在 mask 之后＝极点处不被负形压掉；
  //      极点位于底边外 2%，本就落在椭圆之外）→
  //   ④ 顶部天光带（不受 mask 影响，屏顶薄金雾保留）→ ⑤ 顶部加权 + 边缘暗角 →
  //   ⑥ R11 D4 共享慢呼吸（R11c-3 起 ±25%）→ ⑦ R9-11/R11c-1 的出口 ×0.35。
  vec2 maskUV = (uv - 0.5) / vec2(0.275, 0.30);
  float maskR = length(maskUV);
  float maskSoft = smoothstep(1.0, 1.40, maskR); // 0=椭圆内，1=椭圆外
  a *= mix(0.30, 1.0, maskSoft);
  // R11 D3（规则一·同核）：以**星轨极点**（与 Starfield 共享同一常量 SKY_POLE）为心的
  // 微亮核——R11c-2（用户 2026-10-26：D3「加强到可感知」）中心增量上限 **0.06**
  // （×0.35 出口后 ≤0.021；R11 初版 0.03 为"有，但说不出哪来"级别，已加倍），
  // 向外用 smoothstep 平滑衰减到 0（无硬边界）。
  vec2 poleDelta = (uv - uPole) * vec2(aspect, 1.0);
  float poleD = length(poleDelta);
  float poleCore = 1.0 - smoothstep(0.0, 0.55, poleD);
  a += poleCore * poleCore * 0.06;
  a += smoothstep(0.58, 1.0, uv.y) * 0.13;
  // 顶部天光加权（光从上方来）+ 边缘暗角
  a *= 0.5 + 0.5 * smoothstep(-0.05, 0.75, uv.y);
  a *= 0.72 + 0.28 * (1.0 - smoothstep(0.42, 0.86, length(uv - 0.5)));
  // R11 D4（规则二·同时钟）：共享 ~90s 慢呼吸 —— uBreath = 0.85 + 0.25·sin(2π·epoch/90)，
  // epoch 取绝对时间（Date.now()/1000），与 Starfield 星弧同相；幅度硬上限 ±25%
  // （R11c-3，用户 2026-10-26：D4「加强到可感知」，0.15→0.25）。
  a *= uBreath;
  // R9-11（用户 2026-10-26「动态背景调暗一半」）+ R11c-1（用户 2026-10-26「再暗 30%」）：
  // 只在**出口对 alpha 乘 0.35**（=0.5×0.7，在 R9-11 减半基础上再 ×0.7）降强度——
  // 色相/三色 token/亮度分布/节奏公式全不动（col 原样，仅不透明度再降）；--bg 实底不变。
  a *= 0.35;
  // ── R14c3（2026-10-27 尚博拍板「不要圆弧」）：噪声场整体换色（V1 色相表）──────────────
  // 只换 col 的色相/饱和：Rec.709 luma 由原噪声场决定、换色后逐像素相等；alpha 一个字节不动
  // （下面前三行只读 col/a，不写 a）⇒ 可读性 / 卡片对比度 / 既有全部视觉验收天然不受影响。
  // uHueMix=0（0/1/2/3 档）⇒ 整段跳过，那几档逐字节等价 R14c2。
  if (uHueMix > 0.5) {
    float L0 = dot(col, vec3(0.2126, 0.7152, 0.0722));   // 原有逐像素亮度（守恒目标）
    vec3 hueCol;
    if (uHueMap < 0.5) {
      // M1 空间映射：以星轨极点 uPole 为原点按方位角取 V1 色相（左=克莱因蓝 / 右=猩红）
      vec2 hd = (uv - uPole) * vec2(aspect, 1.0);
      float th = degrees(atan(hd.y, hd.x));              // 屏幕 y 向上：0=右 / 90=正上 / 180=左
      // 「下=暖」：屏幕下部与极点附近两路取大（极点就在底边中点外侧）——QA-2026-107 起
      // 暖端目标=绯 #B5443C（原暖金 goldW 撤销，变量同名换义 warmW，权重公式逐字不动）
      float warmW = max(1.0 - smoothstep(0.10, 0.55, length(hd)), smoothstep(0.62, 0.99, 1.0 - uv.y) * 0.8);
      hueCol = hueSpatial(clamp(th / 180.0, 0.0, 1.0), warmW);
    } else {
      // M2 强度映射：场强 = 出口后的最终 alpha（a，本 shader 的「场强」就是输出 alpha）⇒
      // 暗部（低 alpha）克莱因蓝 → 蓝紫 → 品红 → 绯桥 → 猩红 → 最亮浅玫瑰暖白 ⇒ 黑金骨架保留度最高。
      hueCol = hueIntensity(smoothstep(0.010, 0.115, a));
    }
    // uAurora 是唯一总开关：=0（0 档 / 任何降级）⇒ hueOn=0 ⇒ 回到原黑金场
    float hueOn = step(0.000001, uAurora) * uHueMix;
    col = mix(col, lumaKeep(hueCol, L0), hueOn);
  }
  // R14：冷层以 **source-over** 叠在既有结果上——底层 (col, a) 一个字节都不改，
  // 只把 auroraCold 这层半透明冷光压上去（纯增光、不会把金底吃掉/压暗，蓝紫只在低密度外围带）。
  float aOut = a + auroraCold * (1.0 - a);
  col = (col * a + auroraCol * auroraCold * (1.0 - a)) / max(aOut, 1e-4);
  a = aOut;
  // ── QA-2026-131：**星昼独立参数化噪声场**（2026-11-04 裁定 §11.299「light 版噪声场怎么消失了」）
  // 批准色板 = 奶白基底 + 蓝雾 + 金色暖点、**无红**；强度克制于星夜（实测更淡，见证据）。
  // 结构：同一套噪声基（goldField / n / sw，**零新增采样组**）在本分支里重取包络与配色——
  //   · 蓝雾  = 低频大形（n 中低带，QA-2026-148 起为主调）→ 克莱因蓝 #002FA7 极低
  //     alpha（在奶白底上读作冷雾）；带面拓宽 ⇒ 全屏冷雾铺底；
  //   · 金暖点= 稀疏高带（n 与旋涡量混合，QA-2026-148 起阈值上移收窄）→ 金 #D9A441/
  //     #C9A24B，峰值对调收敛 ⇒ 只留亮核点缀；
  //   · 无红  = 两条色相端点都在「蓝 → 金」区间，R 从不主导（暖点 R 高是金，不是红）。
  // 开关 uLight=0（星夜）时本段整段跳过：上面所有 (col, a) 计算逐位不动 ⇒ 像素字节零变化。
  // 星夜既有 alpha 剖面（含出口 ×0.35）不参与本分支，本分支自带独立强度常量。
  if (uLight > 0.5) {
    // 蓝雾：大面积低频（QA-2026-155：降为衬——峰值 0.04，仍全屏可见作底）
    float mistM = smoothstep(0.34, 0.80, n);
    // 金色暖点（QA-2026-155：主调——峰值 0.08、带面 smoothstep(0.46,0.88)：
    // 实测噪声分布 n*0.70+sw*0.30 均值 ≈0.5，QA-131 的 0.72 高带只覆盖 ~1% 像素
    // （Σ金/Σ蓝仅 0.07），峰值对调必须配带面下扩才能「金显著大于蓝」；
    // 0.44 起带实测 Σ金/Σ蓝 >1.5、金族像素 > 蓝族，蓝退为低密度区冷衬）
    float warmM = smoothstep(0.44, 0.87, n * 0.70 + sw * 0.30);
    float topW = 0.75 + 0.25 * (1.0 - smoothstep(0.0, 0.55, uv.y));
    float aMist = mistM * LIGHT_MIST_A * topW * uBreath * uLight;
    float aWarm = warmM * LIGHT_WARM_A * uBreath * uLight;
    vec3 kleinMist = vec3(0.0, 47.0, 167.0) / 255.0;          // #002FA7 克莱因蓝（雾）
    vec3 goldWarm = mix(vec3(0.788, 0.635, 0.294),            // #C9A24B 金
                        vec3(0.851, 0.643, 0.255), warmM);    // → #D9A441 亮金
    float aT = aMist + aWarm;
    // 同屏两色按 alpha 加权求一个代表色（不叠第二层 alpha，避免叠色发脏）
    vec3 cT = (kleinMist * aMist + goldWarm * aWarm) / max(aT, 1e-4);
    fragColor = vec4(cT, clamp(aT, 0.0, LIGHT_ALPHA_MAX));
    return;
  }
  fragColor = vec4(col, clamp(a, 0.0, 1.0));
}
`;

/** dpr 封顶 1.5（纪律①；2x 屏不翻倍渲） */
const BG_MAX_DPR = 1.5;
/** 内部渲染分辨率系数（0.5=半分辨率上屏——低频连续场双线性放大无损观感；
 *  low-power/软件渲染档的帧耗阀门，SwiftShader 实测主因） */
const BG_RENDER_SCALE = 0.5;
/** 节奏：elapsed 秒 × **0.35**（R9-11 用户 2026-10-26：「运动速度慢一半」——原 0.7 减半；
 *  与 R9-9 的 uTime 起点偏移正交：偏移只挪时间原点，本常量只改推进速率，互不影响） */
const BG_SPEED = 0.35;
/** R9-9 收尾（2026-10-26，第 4 次部署）：uTime **起点偏移**。
 *  时间线：① 本常量首发于第 2 次部署（fa6e1b0f），当时「背景先亮后暗」的主因是
 *  **星空轨迹层每帧盖黑**（Starfield.tsx），盖布一遮，本画布的切片差异被埋掉 ⇒ 当时
 *  判「偏移无效」并回滚（第 3 次 d2c6b340 修真根因 destination-out）。
 *  ② 盖布修好后做对照组归因：关星空层（只剩本画布）仍 29.63→25.92、关本画布（只剩
 *  星空层）11.14→11.17 恒定 ⇒ 残余 −2.87 **全部**是本画布 uTime=0 切片偏亮所致。
 *  ③ 实测本画布合成亮度：uTime=0 为 19.56，长期均值 13.87；T=84 处首帧 14.13、
 *  4.2 单位内峰谷 **0.82**、非单调下降 ⇒ 加回本偏移后页面亮度波动才落进 ±1。
 *  稳态视觉零改动：颜色/强度/节奏公式未动，只把时间原点平移（uTime 仍按 BG_SPEED 走）。 */
const BG_TIME_OFFSET = 84;
/** R14（2026-10-27 尚博「极光冷调」）：冷调档位开关。v1.3.56 起默认 4（M2 场换色，尚博拍板）。
 *  1 = A 档「微微」（R14 默认，现降为对照档）；2 = B 档「稍显」（≈2.0×A，仅拍板对照）；
 *  3 = C2 档「巨环弧光」（R14c2：参考图改版后的主体，几何/色相见 AURORA_ARC_* 常量；R14c3 起留档、不默认）；
 *  **4 = R14c3「噪声场整体换色」（v1.3.56 起默认；V1 色相表 + 逐像素亮度守恒；M1/M2 见 AURORA_HUE_MAP）**；
 *  0 = 关（等价改动前基线，只用于同协议像素统计对照，不得上产）。
 *  切换方式：改这一个数字（shader 只认 uAurora + uArcGain + uHueMix/uHueMap；各档共用包络与出口）。 */
const AURORA_LEVEL: 0 | 1 | 2 | 3 | 4 = 4;
/** A 档冷调 alpha 增量（整屏包络峰值；B 档 = 2.0×A，落在 1.8–2.2 倍口径内） */
const AURORA_ALPHA_A = 0.024;
const AURORA_ALPHA_B = 0.048;
/** 冷调 alpha 增量**硬上限**（尚博口径 ≤0.05；守卫锁：任一同档超限即红） */
const AURORA_ALPHA_MAX = 0.05;
/** 档位 → uniform 值：再夹一道上限，防手改常量越界（0 档 = 0 ⇒ 基线等价）。
 *  3 档（C2）取到 A/B 口径上限 0.05，峰值由 AURORA_ARC_GAIN 在 shader 里放大（见下）。 */
function auroraAlphaOf(level: 0 | 1 | 2 | 3 | 4): number {
	if (level === 4) return AURORA_ALPHA_MAX; // 4 档只把 uAurora 当总开关，不叠任何额外 alpha
	if (level === 3) return AURORA_ALPHA_MAX;
	if (level === 2) return AURORA_ALPHA_B;
	if (level === 1) return AURORA_ALPHA_A;
	return 0;
}
const AURORA_ALPHA = Math.min(auroraAlphaOf(AURORA_LEVEL), AURORA_ALPHA_MAX);

/** R14c2（2026-10-27 参考图改版）：C2「巨环弧光」弧芯峰值 alpha。
 *  参考图的高光是**极细亮芯 + 三层柔光**，不是整屏提亮；本值只作用于弧缘（≈2px 芯 / 20px mid /
 *  σ≈0.05W halo）。与 A/B 档「微微」（≤0.05）**分属两条口径**：C2 要「自然亮度下一眼看出巨大弧光」，
 *  故峰值远高于 A/B；全屏平均亮度增量仍由包络（只在下半视口、只有环带）压住（见施工报告实测）。 */
const AURORA_ARC_PEAK = 0.82;
/** C2 色相变体：0 = V1「黑金谐调」（暖端=本站金 #D9A441，冷端 #5B3FD0，中段 #8E2F86）；
 *  1 = V2「参考原色」（蓝紫 #5B3FD0 → 品红 #C2189A → 猩红 #E0384A → 暖白黄 #FFE9A8）。
 *  两套共用同一几何/包络，只换 shader 里的色相表（arcHue 内 vv 混合）。 */
const AURORA_ARC_VARIANT: 0 | 1 = 0;
/** 3 档把 uAurora 取到 A/B 口径上限 0.05，再乘本增益把 0..1 包络映到 AURORA_ARC_PEAK：
 *  C2 冷层 alpha = auroraEnv(= 包络 × 本增益) × uAurora ⇒ 峰值 = AURORA_ARC_PEAK；
 *  A/B/0 档 = 0（shader 整段跳过）⇒ 逐字节等价 R14。 */
function arcGainOf(level: 0 | 1 | 2 | 3 | 4): number {
	return level === 3 ? AURORA_ARC_PEAK / AURORA_ALPHA : 0;
}
const AURORA_ARC_GAIN = arcGainOf(AURORA_LEVEL);

/** R14c3（2026-10-27 尚博拍板「不要圆弧」）：4 档 = 噪声场整体换色（V1 色相表，逐像素亮度守恒）。
 *  M1 = 0 空间映射：以星轨极点方位角 θ 取色（左缘克莱因蓝 #002FA7 / 右猩红 #E0384A / 下暖绯 #B5443C）；
 *  M2 = 1 强度映射：按场强取色（最暗克莱因蓝 → 蓝紫 → 品红 → 绯桥 #B5443C → 猩红 #E0384A →
 *  最亮浅玫瑰暖白 #FFD9D9）。
 *  色相表 QA-2026-104（2026-11-03）——克莱因蓝最冷/最暗锚 + 红/橙桥修绿漂移；
 *  QA-2026-107（2026-11-04）去金重开——V1 双表撤全部金停靠点（#D9A441/#FFE9A8/暖金目标全撤），
 *  冷端=克莱因蓝主调、暖端=绯/猩红主调、最亮=浅玫瑰暖白（非金），全程 G 不主导。
 *  两套**共用同一张色相表与同一套亮度守恒实现**，只换查表驱动量（零新增噪声采样）。
 *  切换只改这一个数字（0 = M1 / 1 = M2），用于一次性拍板对比。 */
const AURORA_HUE_MAP: 0 | 1 = 1;
/** 4 档换色开关：0（0/1/2/3 档）⇒ shader 整段跳过；1（4 档）⇒ 全量换色 */
function hueMixOf(level: 0 | 1 | 2 | 3 | 4): number {
	return level === 4 ? 1 : 0;
}
const AURORA_HUE_MIX = hueMixOf(AURORA_LEVEL);

export default function BgField() {
	// 移植适配：billboard 无会话内容态，恒显示（门户的 chat-has-content 监听整段移除）
	const canvasRef = useRef<HTMLCanvasElement | null>(null);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const gl = canvas.getContext("webgl2", {
			alpha: true,
			premultipliedAlpha: false,
			powerPreference: "low-power",
		});
		// 纪律⑤：WebGL2 不可用 → 静默不渲染（保持纯黑底，不做兜底层）
		if (!gl) {
			canvas.style.display = "none";
			return;
		}
		const compile = (type: number, src: string): WebGLShader | null => {
			const sh = gl.createShader(type);
			if (!sh) return null;
			gl.shaderSource(sh, src);
			gl.compileShader(sh);
			if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
				gl.deleteShader(sh);
				return null;
			}
			return sh;
		};
		const vs = compile(gl.VERTEX_SHADER, BG_VERT);
		const fs = compile(gl.FRAGMENT_SHADER, BG_FRAG);
		if (!vs || !fs) {
			canvas.style.display = "none";
			return;
		}
		const prog = gl.createProgram();
		if (!prog) {
			canvas.style.display = "none";
			return;
		}
		gl.attachShader(prog, vs);
		gl.attachShader(prog, fs);
		gl.linkProgram(prog);
		if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
			canvas.style.display = "none";
			return;
		}
		gl.useProgram(prog);
		// 全屏三角形：(-1,-1) (3,-1) (-1,3)
		const buf = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buf);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		const aPos = gl.getAttribLocation(prog, "aPos");
		gl.enableVertexAttribArray(aPos);
		gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
		const uResolution = gl.getUniformLocation(prog, "uResolution");
		const uTime = gl.getUniformLocation(prog, "uTime");
		// R11 D3：极点（与 Starfield 同一常量 SKY_POLE）；shader uv.y 自下而上 ⇒ y 翻转为 1 − pole.y
		const uPole = gl.getUniformLocation(prog, "uPole");
		// R11 D4：共享慢呼吸系数（绝对时间相位，与 Starfield 同相）
		const uBreath = gl.getUniformLocation(prog, "uBreath");
		// R14：极光冷调强度（档位常量单源；一次性写入，shader 内只乘包络）
		const uAurora = gl.getUniformLocation(prog, "uAurora");
		gl.uniform1f(uAurora, AURORA_ALPHA);
		// R14c2：C2「巨环弧光」增益与色相变体（同样一次性写入；A/B/0 档增益 = 0 ⇒ shader 整段跳过）
		const uArcGain = gl.getUniformLocation(prog, "uArcGain");
		gl.uniform1f(uArcGain, AURORA_ARC_GAIN);
		const uArcVariant = gl.getUniformLocation(prog, "uArcVariant");
		gl.uniform1f(uArcVariant, AURORA_ARC_VARIANT);
		// R14c3：换色开关与映射方式（一次性写入；0/1/2/3 档 uHueMix=0 ⇒ shader 整段跳过）
		const uHueMix = gl.getUniformLocation(prog, "uHueMix");
		gl.uniform1f(uHueMix, AURORA_HUE_MIX);
		const uHueMap = gl.getUniformLocation(prog, "uHueMap");
		gl.uniform1f(uHueMap, AURORA_HUE_MAP);
		// QA-2026-131：星昼场开关（0 = 星夜 / 1 = 星昼）。主题切换只改这一个 uniform
		// （不重建 GL 上下文、不重编译着色器）；星夜数值路径与绘制调用逐位不变。
		const uLight = gl.getUniformLocation(prog, "uLight");
		const readLight = () => (document.documentElement.getAttribute("data-theme") === "light" ? 1 : 0);
		let lightOn = readLight();
		gl.uniform1f(uLight, lightOn);

		const resize = () => {
			const dpr = Math.min(window.devicePixelRatio || 1, BG_MAX_DPR);
			const w = Math.max(1, Math.round(canvas.clientWidth * dpr * BG_RENDER_SCALE));
			const h = Math.max(1, Math.round(canvas.clientHeight * dpr * BG_RENDER_SCALE));
			if (canvas.width !== w || canvas.height !== h) {
				canvas.width = w;
				canvas.height = h;
				gl.viewport(0, 0, w, h);
			}
		};
		resize();
		window.addEventListener("resize", resize);

		const t0 = performance.now();
		const draw = (now: number) => {
			gl.uniform2f(uResolution, canvas.width, canvas.height);
			// R9-9：时间原点前移 BG_TIME_OFFSET（跳过 uTime≈0 的偏亮切片；节奏/稳态视觉不变）
			gl.uniform1f(uTime, BG_TIME_OFFSET + ((now - t0) / 1000) * BG_SPEED);
			// R11 D3/D4：极点微核中心 + 共享慢呼吸（每帧取绝对时间相位，两组件同相）
			gl.uniform2f(uPole, SKY_POLE[0], 1 - SKY_POLE[1]);
			gl.uniform1f(uBreath, breathNow());
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};
		// 纪律③：prefers-reduced-motion → 只渲首帧（无 rAF 循环）
		const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
		// QA-2026-131：主题切换 ⇒ 场随主题换档（星昼场 / 星夜场）。只改 uniform 并立即补一帧
		// （reduced-motion 下没有 rAF 循环，也必须靠这一帧把新档画出来）。
		const themeMo = new MutationObserver(() => {
			const next = readLight();
			if (next === lightOn) return;
			lightOn = next;
			gl.uniform1f(uLight, lightOn);
			draw(performance.now());
		});
		themeMo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
		let raf = 0;
		const loop = (now: number) => {
			draw(now);
			raf = requestAnimationFrame(loop);
		};
		const start = () => {
			if (!raf) raf = requestAnimationFrame(loop);
		};
		const stop = () => {
			if (raf) cancelAnimationFrame(raf);
			raf = 0;
		};
		// 纪律②：页面隐藏 → 停帧；回显且非 reduced-motion → 恢复
		const onVis = () => {
			if (document.hidden) stop();
			else if (!mq.matches) start();
		};
		document.addEventListener("visibilitychange", onVis);
		if (mq.matches) {
			draw(t0);
		} else {
			start();
		}
		return () => {
			stop();
			themeMo.disconnect();
			document.removeEventListener("visibilitychange", onVis);
			window.removeEventListener("resize", resize);
			gl.deleteProgram(prog);
			gl.deleteShader(vs);
			gl.deleteShader(fs);
			gl.deleteBuffer(buf);
		};
	}, []);

	return <canvas ref={canvasRef} className="bgField" aria-hidden="true" />;
}
