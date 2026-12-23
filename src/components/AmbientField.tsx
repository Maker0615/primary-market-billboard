import { useEffect, useRef } from 'react';

type AmbientFieldProps = {
  disabled?: boolean;
};

/**
 * 全站环境光：固定的纯 CSS 背景层，不承载内容，也不参与文档流。
 * 指针只写 DOM transform；React 不随 pointermove 重渲染。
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
    let frame = 0;
    let lastFrame = 0;
    let active = false;
    let anchor = { x: window.innerWidth * 0.72, y: window.innerHeight * 0.3 };
    let current = { ...anchor };
    let destination = { ...anchor };

    const paint = () => {
      orb.style.transform = `translate3d(${current.x}px, ${current.y}px, 0) translate(-50%, -50%)`;
    };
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
      // 约 180ms 完成 96% 追随；只合成 transform，不读写布局。
      const ease = 1 - Math.exp(-elapsed / 55);
      current.x += (destination.x - current.x) * ease;
      current.y += (destination.y - current.y) * ease;
      const remaining = Math.hypot(destination.x - current.x, destination.y - current.y);
      if (remaining < 0.15) current = { ...destination };
      paint();
      if (remaining >= 0.15 && !document.hidden) schedule();
      else lastFrame = 0;
    };
    const moveToAnchor = (immediate = false) => {
      destination = { ...anchor };
      field.dataset.active = 'false';
      if (immediate || reducedMotion.matches) {
        stopFrame();
        current = { ...anchor };
        paint();
      } else {
        schedule();
      }
    };
    const syncMode = () => {
      const isStatic = reducedMotion.matches || !finePointer.matches;
      field.dataset.static = String(isStatic);
      active = false;
      moveToAnchor(true);
    };
    const syncViewport = () => {
      anchor = { x: window.innerWidth * 0.72, y: window.innerHeight * 0.3 };
      if (!active) moveToAnchor(true);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (document.hidden || reducedMotion.matches || !finePointer.matches) return;
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      destination = { x: event.clientX, y: event.clientY };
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
      else if (active) schedule();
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
      data-disabled={String(disabled)}
    >
      <div ref={orbRef} className="ambientField-orb" />
    </div>
  );
}
