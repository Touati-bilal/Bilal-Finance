/** The Bilal Finance symbol: a ledger “B” with an emerald growth point. */
export function BrandMark({ size = 26, className = '' }: { size?: number; className?: string }) {
  return (
    <img
      src="logo/bilal-icon-dark.svg"
      alt=""
      aria-hidden="true"
      className={`shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
      draggable={false}
    />
  )
}
