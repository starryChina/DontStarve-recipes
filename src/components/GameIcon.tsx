import { useState } from 'react'
import { assetUrl } from '../utils/assetUrl'

interface GameIconProps {
  src: string
  alt: string
  size?: number
  className?: string
  slot?: boolean
  slotClassName?: string
  priority?: boolean
  decorative?: boolean
}

/** 游戏贴图图标组件：内置本地资源路径拼接、固定宽高防布局偏移与缺图兜底 */
export function GameIcon({
  src,
  alt,
  size = 44,
  className = '',
  slot = false,
  slotClassName = '',
  priority = false,
  decorative = false,
}: GameIconProps) {
  const [failed, setFailed] = useState(false)

  const imgEl = failed ? (
    <span
      aria-hidden={decorative || undefined}
      className="inline-flex items-center justify-center rounded font-display font-bold select-none"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(12, Math.round(size * 0.38)),
        color: 'var(--ink-on-well)',
        backgroundColor: 'var(--bg-well)',
      }}
      title={decorative ? undefined : alt}
    >
      {alt.slice(0, 1)}
    </span>
  ) : (
    <img
      src={assetUrl(src)}
      alt={decorative ? '' : alt}
      aria-hidden={decorative || undefined}
      width={size}
      height={size}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      onError={() => setFailed(true)}
      className={`object-contain select-none ${className}`}
      style={{ width: size, height: size }}
    />
  )

  if (!slot) return imgEl

  return (
    <span
      className={`dst-well inline-flex items-center justify-center rounded-[6px] shrink-0 ${slotClassName}`}
      style={{ width: size + 10, height: size + 10 }}
    >
      {imgEl}
    </span>
  )
}
