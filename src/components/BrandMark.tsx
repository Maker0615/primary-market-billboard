// 钱币 × 星星品牌标记
// coin（A 星孔币）= 主标：页头、favicon、分享卡抬头
// core（D 星心币）= 辅标：页脚状态签、分享卡亮绿 CTA
const MARKS = {
  coin: 'M32 8 A24 24 0 1 1 32 56 A24 24 0 1 1 32 8 Z M32 15 L37.303 26.697 L49 32 L37.303 37.303 L32 49 L26.697 37.303 L15 32 L26.697 26.697 Z',
  core: 'M32 7 L39.778 24.222 L57 32 L39.778 39.778 L32 57 L24.222 39.778 L7 32 L24.222 24.222 Z M32 25.3 A6.7 6.7 0 1 1 32 38.7 A6.7 6.7 0 1 1 32 25.3 Z',
} as const;

export type BrandMarkVariant = keyof typeof MARKS;

export default function BrandMark({ variant, className }: { variant: BrandMarkVariant; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path fillRule="evenodd" fill="currentColor" d={MARKS[variant]} />
    </svg>
  );
}
