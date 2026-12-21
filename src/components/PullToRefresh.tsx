// 移动端下拉刷新：仅在页面顶端、无弹窗且单指下拉时接管手势；其它情况不拦截正常滚动/点击。
import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';

const THRESHOLD = 64;
const MAX_DISTANCE = 96;

export default function PullToRefresh() {
  const [distance, setDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const track = useRef({ startY: 0, active: false });
  const distanceRef = useRef(0);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const begin = (e: TouchEvent) => {
      if (!mq.matches || e.touches.length !== 1 || window.scrollY > 0) return;
      if (document.body.style.overflow === 'hidden' || document.querySelector('.modal-mask,.share-mask')) return;
      track.current = { startY: e.touches[0].clientY, active: true };
    };
    const move = (e: TouchEvent) => {
      if (!track.current.active) return;
      if (window.scrollY > 0 || e.touches.length !== 1) {
        track.current.active = false;
        distanceRef.current = 0;
        setDistance(0);
        return;
      }
      const dy = e.touches[0].clientY - track.current.startY;
      if (dy <= 0) {
        if (distanceRef.current !== 0) {
          distanceRef.current = 0;
          setDistance(0);
        }
        return;
      }
      if (e.cancelable) e.preventDefault();
      const next = Math.min(MAX_DISTANCE, dy * 0.5);
      distanceRef.current = next;
      setDistance(next);
    };
    const end = () => {
      if (!track.current.active) return;
      track.current.active = false;
      const pulled = distanceRef.current;
      distanceRef.current = 0;
      if (pulled >= THRESHOLD) {
        setRefreshing(true);
        setDistance(THRESHOLD);
        window.setTimeout(() => window.location.reload(), 180);
      } else {
        setDistance(0);
      }
    };
    window.addEventListener('touchstart', begin, { passive: true });
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
    return () => {
      window.removeEventListener('touchstart', begin);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', end);
    };
  }, []);

  const visible = distance > 0 || refreshing;
  return (
    <div
      className={`pull-refresh${visible ? ' is-visible' : ''}${refreshing ? ' is-refreshing' : ''}`}
      role="status"
      aria-live="polite"
      aria-hidden={!visible}
      style={{
        transform: `translate(-50%, ${visible ? Math.min(distance - 44, 28) : -52}px)`,
        opacity: visible ? 1 : 0,
      }}
    >
      <RefreshCw
        size={14}
        strokeWidth={2}
        aria-hidden="true"
        style={{ transform: `rotate(${Math.min(distance * 3, 270)}deg)` }}
      />
      <span>{refreshing ? '正在刷新…' : distance >= THRESHOLD ? '松开刷新' : '下拉刷新'}</span>
    </div>
  );
}
