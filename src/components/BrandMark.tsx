/** The official Bilal Finance emerald wallet mark. */
export function BrandMark({ size = 26, className = '' }: { size?: number; className?: string }) {
  return (
    <img
      src="assets/logo.png"
      alt=""
      aria-hidden="true"
      className={`shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
      draggable={false}
    />
  )
}
