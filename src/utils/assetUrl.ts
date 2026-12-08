export function assetUrl(relPath: string): string {
  const base = import.meta.env.BASE_URL || './'
  const cleanRel = relPath.replace(/^\/+/, '')
  return `${base}${cleanRel}`
}
