import { useState } from 'react'
import { assetUrl } from '../utils/assetUrl'

interface GameIconProps {
  src: string
  alt: string
  size?: number
  className?: string
  slot?: boolean
  slotClassName?: string
}

/** 游戏贴图图标组件：自带本地资源路径拼接与缺图兜底占位 */
export function GameIcon({
  src,
  alt,
  size = 48,
  className = '',
  slot = false,
  slotClassName = '',
}: GameIconProps) {
  const [failed, setFailed] = useState(false)

  const imgEl = failed ? (
    <span
      className="inline-flex items-center justify-center rounded font-display font-bold text-[#4a3520] bg-[#dfd0b1] select-none"
      style={{ width: size, height: size, fontSize: Math.max(12, size * 0.38) }}
      title={alt}
    >
      {alt.slice(0, 1)}
    </span>
  ) : (
    <img
      src={assetUrl(src)}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`object-contain select-none drop-shadow-[0_2px_2px_rgba(0,0,0,0.35)] ${className}`}
      style={{ width: size, height: size }}
    />
  )

  if (!slot) return imgEl

  return (
    <span
      className={`dst-slot inline-flex items-center justify-center rounded-lg shrink-0 ${slotClassName}`}
      style={{ width: size + 12, height: size + 12 }}
    >
      {imgEl}
    </span>
  )
}
