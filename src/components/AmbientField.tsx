import { useEffect, useRef } from 'react';

type AmbientFieldProps = {
  disabled?: boolean;
};

/**
 * 全站环境光：固定的纯 CSS 背景层，不承载内容，也不参与文档流。
 * 桌面指针写 DOM transform 与三个渐变变量，触屏只自动漂移；React 不随动画重渲染。
 */
export default function AmbientField({ disabled = false }: AmbientFieldProps) {
  const fieldRef = useRef<HTMLDivElement>(null);
  const orbRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const field = fieldRef.current;
    const orb = orbRef.current;
    if (!field || !orb || disabled) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    const autoDuration = 120_000;
    let frame = 0;
    let lastFrame = 0;
    let active = false;
    let automatic = false;
    let autoPhase = -Math.PI / 4;
    let breathScale = 1;
    let anchor = { x: window.innerWidth * 0.72, y: window.innerHeight * 0.3 };
    let current = { ...anchor };
    let destination = { ...anchor };
    const neutralGradient = { x: 0, y: 0, depth: 0 };
    let gradient = { ...neutralGradient };
    let gradientDestination = { ...neutralGradient };

    const paintGradient = () => {
      orb.style.setProperty('--ambient-gradient-x', gradient.x.toFixed(4));
      orb.style.setProperty('--ambient-gradient-y', gradient.y.toFixed(4));
      orb.style.setProperty('--ambient-gradient-depth', gradient.depth.toFixed(4));
    };
    const paint = () => {
      orb.style.transform = `translate3d(${current.x}px, ${current.y}px, 0) translate(-50%, -50%) scale(${breathScale})`;
      // 自动漂移沿用原有色彩分布；只有桌面指针模式重组渐变。
      if (!automatic) paintGradient();
    };
    const gradientAt = (x: number, y: number) => {
      const normalizedX = Math.max(0, Math.min(1, x / window.innerWidth));
      const normalizedY = Math.max(0, Math.min(1, y / window.innerHeight));
      return {
        x: normalizedX * 2 - 1,
        y: normalizedY * 2 - 1,
        depth: Math.min(1, Math.hypot(normalizedX - 0.5, normalizedY - 0.5) * 1.65),
      };
    };
    const autoPosition = () => ({
      // 光晕中心用 120 秒经过全屏；椭圆圆角轨迹没有折返或跳变。
      x: window.innerWidth * (0.5 + 0.44 * Math.cos(autoPhase)),
      y: window.innerHeight * (0.5 + 0.44 * Math.sin(autoPhase)),
    });
    const stopFrame = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      lastFrame = 0;
    };
    const schedule = () => {
      if (!frame && !document.hidden) frame = requestAnimationFrame(tick);
    };
    const tick = (now: number) => {
      frame = 0;
      const elapsed = lastFrame ? Math.min(50, now - lastFrame) : 16.67;
      lastFrame = now;
      if (automatic) {
        autoPhase = (autoPhase + elapsed / autoDuration * Math.PI * 2) % (Math.PI * 2);
        current = autoPosition();
        breathScale = 1 + Math.sin(autoPhase * 2) * 0.04;
        paint();
        if (!document.hidden) schedule();
        return;
      }
      // 约 180ms 完成 96% 追随；位置与渐变共用指数平滑，不读写布局。
      const ease = 1 - Math.exp(-elapsed / 55);
      current.x += (destination.x - current.x) * ease;
      current.y += (destination.y - current.y) * ease;
      gradient.x += (gradientDestination.x - gradient.x) * ease;
      gradient.y += (gradientDestination.y - gradient.y) * ease;
      gradient.depth += (gradientDestination.depth - gradient.depth) * ease;
      const remaining = Math.hypot(destination.x - current.x, destination.y - current.y);
      const gradientRemaining = Math.abs(gradientDestination.x - gradient.x)
        + Math.abs(gradientDestination.y - gradient.y)
        + Math.abs(gradientDestination.depth - gradient.depth);
      if (remaining < 0.15) current = { ...destination };
      if (gradientRemaining < 0.001) gradient = { ...gradientDestination };
      paint();
      if ((remaining >= 0.15 || gradientRemaining >= 0.001) && !document.hidden) schedule();
      else lastFrame = 0;
    };
    const moveToAnchor = (immediate = false) => {
      destination = { ...anchor };
      gradientDestination = { ...neutralGradient };
      field.dataset.active = 'false';
      if (automatic) {
        stopFrame();
        gradient = { ...neutralGradient };
        paintGradient();
        breathScale = 1 + Math.sin(autoPhase * 2) * 0.04;
        current = autoPosition();
        paint();
        schedule();
        return;
      }
      breathScale = 1;
      if (immediate || reducedMotion.matches) {
        stopFrame();
        current = { ...anchor };
        gradient = { ...neutralGradient };
        paint();
      } else {
        schedule();
      }
    };
    const syncMode = () => {
      const isStatic = reducedMotion.matches || !finePointer.matches;
      automatic = !reducedMotion.matches && !finePointer.matches;
      field.dataset.static = String(isStatic);
      field.dataset.auto = String(automatic);
      active = false;
      autoPhase = -Math.PI / 4;
      gradient = { ...neutralGradient };
      gradientDestination = { ...neutralGradient };
      paintGradient();
      moveToAnchor(true);
    };
    const syncViewport = () => {
      anchor = { x: window.innerWidth * 0.72, y: window.innerHeight * 0.3 };
      if (automatic || !active) moveToAnchor(true);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (document.hidden || reducedMotion.matches || !finePointer.matches) return;
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      destination = { x: event.clientX, y: event.clientY };
      gradientDestination = gradientAt(event.clientX, event.clientY);
      if (!active) {
        active = true;
        field.dataset.active = 'true';
      }
      schedule();
    };
    const onPointerLeave = () => {
      active = false;
      moveToAnchor();
    };
    const onKeyDown = () => {
      // 一旦转到键盘操作就回到静态锚点；后续鼠标移动可重新激活。
      active = false;
      moveToAnchor();
    };
    const onVisibility = () => {
      if (document.hidden) stopFrame();
      else if (automatic || active) schedule();
    };

    paint();
    syncMode();
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', onPointerLeave);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', syncViewport);
    document.addEventListener('visibilitychange', onVisibility);
    reducedMotion.addEventListener('change', syncMode);
    finePointer.addEventListener('change', syncMode);

    return () => {
      stopFrame();
      window.removeEventListener('pointermove', onPointerMove);
      document.documentElement.removeEventListener('mouseleave', onPointerLeave);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', syncViewport);
      document.removeEventListener('visibilitychange', onVisibility);
      reducedMotion.removeEventListener('change', syncMode);
      finePointer.removeEventListener('change', syncMode);
    };
  }, [disabled]);

  return (
    <div
      ref={fieldRef}
      className="ambientField"
      aria-hidden="true"
      data-active="false"
      data-static="false"
      data-auto="false"
      data-disabled={String(disabled)}
    >
      <div ref={orbRef} className="ambientField-orb" />
    </div>
  );
}
