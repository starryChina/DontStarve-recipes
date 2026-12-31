import { INGREDIENT_MAP, INGREDIENTS } from '../data/ingredients'
import { NON_COOKABLE_ITEMS } from '../data/nonCookables'
import { RECIPES } from '../data/recipes'
import type {
  RecognizedIngredientCandidate,
  RecognizedIngredientItem,
  RecognizedSlotResult,
  SlotRect,
  VisionApiConfig,
} from '../types/cookbook'
import { assetUrl } from '../utils/assetUrl'
import { searchIngredients } from './searchEngine'

export const VISION_CONFIG_STORAGE_KEY = 'dst-cookbook-vision-config-v1'

export interface GridSpec {
  mode: 'auto' | 'single' | 'icebox' | 'backpack' | 'strip' | 'custom'
  cols: number
  rows: number
  /** 是否自动检测饥荒暗色格边框并吸附内框（默认 true） */
  autoAlign?: boolean
  /** 手动微调：整体外边距比例（0 ~ 0.15） */
  margin?: number
  /** 手动微调：格子间缝隙比例（0 ~ 0.25） */
  gap?: number
  /** 手动微调：整体 X 偏移（-0.08 ~ 0.08） */
  offsetX?: number
  /** 手动微调：整体 Y 偏移（-0.08 ~ 0.08） */
  offsetY?: number
}

export interface LocalRecognitionResult {
  items: RecognizedIngredientItem[]
  slots: RecognizedSlotResult[]
  detectedGrid: { cols: number; rows: number }
  imageWidth: number
  imageHeight: number
}

export const DEFAULT_VISION_CONFIG: VisionApiConfig = {
  enabled: false,
  baseUrl: 'https://api.siliconflow.cn/v1',
  apiKey: '',
  model: 'Qwen/Qwen2.5-VL-72B-Instruct',
}

export const VISION_PROVIDER_PRESETS: Array<{
  label: string
  baseUrl: string
  model: string
}> = [
  {
    label: '硅基流动 (Qwen2.5-VL)',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen2.5-VL-72B-Instruct',
  },
  {
    label: 'OpenAI (GPT-4o-mini)',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  {
    label: 'Gemini 兼容接口',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
  },
]

export function loadVisionConfig(): VisionApiConfig {
  try {
    const raw = localStorage.getItem(VISION_CONFIG_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_VISION_CONFIG }
    const parsed = JSON.parse(raw) as Partial<VisionApiConfig>
    return {
      enabled: Boolean(parsed.enabled && parsed.apiKey?.trim()),
      baseUrl: parsed.baseUrl?.trim() || DEFAULT_VISION_CONFIG.baseUrl,
      apiKey: parsed.apiKey?.trim() || '',
      model: parsed.model?.trim() || DEFAULT_VISION_CONFIG.model,
    }
  } catch {
    return { ...DEFAULT_VISION_CONFIG }
  }
}

// localStorage 的变更事件只在同源的其他标签页触发。
export function subscribeVisionConfig(onChange: (config: VisionApiConfig) => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.storageArea === localStorage &&
        (event.key === VISION_CONFIG_STORAGE_KEY || event.key === null)) {
      onChange(loadVisionConfig())
    }
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

export function saveVisionConfig(config: VisionApiConfig): void {
  try {
    localStorage.setItem(VISION_CONFIG_STORAGE_KEY, JSON.stringify(config))
  } catch {
    // 忽略隐私模式存储限制
  }
}

// ============================================================================
// 本地离线识图引擎 v2：
// 1. 暗边框投影自动切格与槽位内框吸附（精确避开饥荒黑褐格缝）
// 2. 右下角 + 顶部居中双区域白字黑描边堆叠数字检测，并在匹配图标前屏蔽数字区域
// 3. 边缘泛洪（BFS）剥离绿/黄/红/米色新鲜度底板，天然被手绘黑描边拦住
// 4. 多尺度 + 微偏移联合评分（RGB NCC + 边缘梯度方向 + 纯前景色彩直方图 + 轮廓 IoU）
// ============================================================================

export const TEMPLATE_SIZE = 28
const SLOT_WORK_SIZE = 48
const COLOR_BINS = 36 // 18 hue bins + 6 sat bins + 6 luma bins + 6 low-sat neutral luma bins
const DIGIT_W = 12
const DIGIT_H = 16
const NEUTRAL_BG_LUMA = 0.48
const MIN_CONFIDENCE_ACTIVE = 0.58
const MIN_RGB_NCC_ACTIVE = 0.42
const MIN_EDGE_SIM_ACTIVE = 0.36
const MIN_IOU_ACTIVE = 0.46

export interface IconTemplate {
  id: string
  /** 若为武器/工具/护甲/材料/成品料理等不可入锅物品负样本，记录中文名 */
  nonCookableName?: string
  /** 28x28 官图不透明前景掩码 (0/1) */
  fgMask: Uint8Array
  /** 不透明前景像素索引 */
  maskIndices: Uint16Array
  /** 半透明素材需按截图底色合成后再比较 */
  alpha?: Uint8Array
  /** 原始 RGB（用于按有效非数字掩码动态计算零均值 NCC） */
  rgb: Uint8Array
  /** 在中性灰底上计算的单位化 Sobel 梯度 (gx, gy 交替存储) */
  edgeVec: Float32Array
  /** 仅前景（排除黑色粗描边）的 36 维感知色彩直方图 */
  colorHist: Float32Array
}

interface DigitTemplate {
  digit: number
  vec: Float32Array
  aspect: number
}

interface DigitBox {
  /** 相对于格子内部的归一化坐标 (0~1) */
  x0: number
  y0: number
  x1: number
  y1: number
}

let templateCachePromise: Promise<IconTemplate[]> | null = null
let digitTemplateCache: DigitTemplate[] | null = null

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
  else if (max === gn) h = ((bn - rn) / d + 2) / 6
  else h = ((rn - gn) / d + 4) / 6
  return [h, s, l]
}

function pixelLuma(r: number, g: number, b: number): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

function buildColorHistFromMask(
  rgbOrRgba: Uint8Array | Uint8ClampedArray,
  stride: 3 | 4,
  fgMask: Uint8Array,
  ignoreMask?: Uint8Array,
): Float32Array {
  const hist = new Float32Array(COLOR_BINS)
  const total = fgMask.length
  for (let p = 0; p < total; p++) {
    if (!fgMask[p]) continue
    if (ignoreMask && ignoreMask[p]) continue
    const off = p * stride
    const r = rgbOrRgba[off]
    const g = rgbOrRgba[off + 1]
    const b = rgbOrRgba[off + 2]
    const [h, s, l] = rgbToHsl(r, g, b)
    // 跳过饥荒图标常见的纯黑手绘描边
    if (l < 0.13) continue
    if (s > 0.16) {
      const hBin = Math.min(17, Math.floor(h * 18))
      hist[hBin] += 0.65 + s * 1.15
    } else {
      // 低饱和灰白米色食材（鸡蛋、小鱼块、冰、骨片、大蒜、洋葱等）单独建桶区分亮度
      const nBin = Math.min(5, Math.floor(l * 6))
      hist[30 + nBin] += 0.85
    }
    const sBin = Math.min(5, Math.floor(s * 6))
    const lBin = Math.min(5, Math.floor(l * 6))
    hist[18 + sBin] += 0.4
    hist[24 + lBin] += 0.4
  }

  let norm = 0
  for (let i = 0; i < COLOR_BINS; i++) norm += hist[i] * hist[i]
  norm = Math.sqrt(norm) || 1
  for (let i = 0; i < COLOR_BINS; i++) hist[i] /= norm
  return hist
}

/** 计算归一化 Sobel (gx, gy) 边缘方向向量，天然抵抗亮度与新鲜度偏色 */
function computeSobelEdgeVec(
  lumaGrid: Float32Array,
  size: number,
  ignoreMask?: Uint8Array,
): Float32Array {
  const vec = new Float32Array(size * size * 2)
  let sq = 0
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const idx = y * size + x
      if (ignoreMask && ignoreMask[idx]) continue
      const tl = lumaGrid[(y - 1) * size + (x - 1)]
      const tc = lumaGrid[(y - 1) * size + x]
      const tr = lumaGrid[(y - 1) * size + (x + 1)]
      const ml = lumaGrid[y * size + (x - 1)]
      const mr = lumaGrid[y * size + (x + 1)]
      const bl = lumaGrid[(y + 1) * size + (x - 1)]
      const bc = lumaGrid[(y + 1) * size + x]
      const br = lumaGrid[(y + 1) * size + (x + 1)]
      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br
      vec[idx * 2] = gx
      vec[idx * 2 + 1] = gy
      sq += gx * gx + gy * gy
    }
  }
  const denom = Math.sqrt(sq) || 1
  for (let i = 0; i < vec.length; i++) vec[i] /= denom
  return vec
}

/** 从 28x28 RGBA 官图构建模板特征（纯函数，可用于单元测试与离线识图） */
export function buildTemplateFeatureFromRgba(
  id: string,
  data: Uint8ClampedArray,
  size = TEMPLATE_SIZE,
): IconTemplate | null {
  const total = size * size
  const fgMask = new Uint8Array(total)
  const rgb = new Uint8Array(total * 3)
  const lumaGrid = new Float32Array(total)
  const indices: number[] = []
  let translucent = 0

  for (let p = 0; p < total; p++) {
    const off = p * 4
    const r = data[off]
    const g = data[off + 1]
    const b = data[off + 2]
    const a = data[off + 3] / 255
    rgb[p * 3] = r
    rgb[p * 3 + 1] = g
    rgb[p * 3 + 2] = b
    if (a > 0.25) {
      fgMask[p] = 1
      indices.push(p)
      if (a < 0.9) translucent++
    }
    // 透明背景合成为中性灰亮度，让黑色手绘描边产生与实机格一致的明暗边缘梯度
    const l = pixelLuma(r, g, b)
    lumaGrid[p] = l * a + NEUTRAL_BG_LUMA * (1 - a)
  }

  if (indices.length < 12) return null

  return {
    id,
    fgMask,
    maskIndices: new Uint16Array(indices),
    alpha: translucent > indices.length * 0.3
      ? Uint8Array.from(fgMask, (_, p) => data[p * 4 + 3])
      : undefined,
    rgb,
    edgeVec: computeSobelEdgeVec(lumaGrid, size),
    colorHist: buildColorHistFromMask(rgb, 3, fgMask),
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`加载图片失败: ${src}`))
    img.src = src
  })
}

async function ensureIconTemplates(): Promise<IconTemplate[]> {
  if (templateCachePromise) return templateCachePromise

  templateCachePromise = (async () => {
    const canvas = document.createElement('canvas')
    canvas.width = TEMPLATE_SIZE
    canvas.height = TEMPLATE_SIZE
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return []

    const templates: IconTemplate[] = []
    const jobs: Array<{ id: string; icon: string; nonCookableName?: string }> = [
      ...INGREDIENTS.map((ing) => ({ id: ing.id, icon: ing.icon })),
      ...NON_COOKABLE_ITEMS.map((item) => ({
        id: `noncook_${item.id}`,
        icon: item.icon,
        nonCookableName: item.nameZh,
      })),
      // 冰箱内常存放已做好的成品料理（不可再次入锅），复用本地已缓存的 81 张料理图标作负样本
      ...RECIPES.map((recipe) => ({
        id: `noncook_recipe_${recipe.id}`,
        icon: recipe.icon,
        nonCookableName: `成品料理·${recipe.nameZh}`,
      })),
    ]

    await Promise.all(
      jobs.map(async (job) => {
        try {
          const img = await loadImageElement(assetUrl(job.icon))
          ctx.clearRect(0, 0, TEMPLATE_SIZE, TEMPLATE_SIZE)
          ctx.drawImage(img, 0, 0, TEMPLATE_SIZE, TEMPLATE_SIZE)
          const { data } = ctx.getImageData(0, 0, TEMPLATE_SIZE, TEMPLATE_SIZE)
          const tpl = buildTemplateFeatureFromRgba(job.id, data, TEMPLATE_SIZE)
          if (tpl) {
            if (job.nonCookableName) tpl.nonCookableName = job.nonCookableName
            templates.push(tpl)
          }
        } catch {
          // 跳过个别加载失败的图标
        }
      }),
    )
    return templates
  })()

  return templateCachePromise
}

// ============================================================================
// 暗边框投影自动切格与每格独立内框定位
// ============================================================================

interface PixelRun {
  start: number
  end: number // inclusive
}

function extractContiguousRuns(
  profile: Float32Array,
  threshold: number,
  minLen: number,
): PixelRun[] {
  const runs: PixelRun[] = []
  let inRun = false
  let start = 0
  for (let i = 0; i < profile.length; i++) {
    if (profile[i] >= threshold && !inRun) {
      inRun = true
      start = i
    } else if (profile[i] < threshold && inRun) {
      inRun = false
      if (i - start >= minLen) runs.push({ start, end: i - 1 })
    }
  }
  if (inRun && profile.length - start >= minLen) {
    runs.push({ start, end: profile.length - 1 })
  }
  return runs
}

function filterConsistentRuns(runs: PixelRun[]): PixelRun[] {
  if (runs.length <= 1) return runs
  const lengths = runs.map((r) => r.end - r.start + 1).sort((a, b) => a - b)
  const medianLen = lengths[Math.floor(lengths.length / 2)]
  // 去掉异常细的噪声条或边缘残片
  return runs.filter((r) => {
    const len = r.end - r.start + 1
    return len >= medianLen * 0.52 && len <= medianLen * 1.55
  })
}

/** 扫描整图行列亮像素比例，识别饥荒容器格子间的暗褐/黑色格缝 */
export function detectDarkGapIntervals(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): { xRuns: PixelRun[]; yRuns: PixelRun[] } {
  const colActive = new Float32Array(width)
  const rowActive = new Float32Array(height)

  for (let y = 0; y < height; y++) {
    let rowHits = 0
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4
      const a = data[idx + 3]
      if (a < 40) continue
      const maxC = Math.max(data[idx], data[idx + 1], data[idx + 2])
      if (maxC > 48) {
        colActive[x] += 1
        rowHits += 1
      }
    }
    rowActive[y] = rowHits / Math.max(1, width)
  }
  for (let x = 0; x < width; x++) {
    colActive[x] /= Math.max(1, height)
  }

  const maxCol = Math.max(...colActive, 0.001)
  const maxRow = Math.max(...rowActive, 0.001)
  const colThresh = Math.max(0.14, Math.min(0.32, maxCol * 0.34))
  const rowThresh = Math.max(0.14, Math.min(0.32, maxRow * 0.34))

  const minRunW = Math.max(14, Math.round(width * 0.04))
  const minRunH = Math.max(14, Math.round(height * 0.04))

  const xRuns = filterConsistentRuns(extractContiguousRuns(colActive, colThresh, minRunW))
  const yRuns = filterConsistentRuns(extractContiguousRuns(rowActive, rowThresh, minRunH))

  return { xRuns, yRuns }
}

/** 对单个粗切格子向内收缩，精确贴合暗色格框内部 */
function snapCellToInnerSlot(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): { x0: number; y0: number; x1: number; y1: number } {
  const w = x1 - x0
  const h = y1 - y0
  if (w < 20 || h < 20) return { x0, y0, x1, y1 }

  const maxTrimX = Math.floor(w * 0.2)
  const maxTrimY = Math.floor(h * 0.2)

  const rowBrightFrac = (y: number, left: number, right: number): number => {
    let hits = 0
    const span = Math.max(1, right - left)
    for (let x = left; x < right; x++) {
      const idx = (y * imgW + x) * 4
      if (data[idx + 3] > 40 && Math.max(data[idx], data[idx + 1], data[idx + 2]) > 48) {
        hits++
      }
    }
    return hits / span
  }

  const colBrightFrac = (x: number, top: number, bottom: number): number => {
    let hits = 0
    const span = Math.max(1, bottom - top)
    for (let y = top; y < bottom; y++) {
      const idx = (y * imgW + x) * 4
      if (data[idx + 3] > 40 && Math.max(data[idx], data[idx + 1], data[idx + 2]) > 48) {
        hits++
      }
    }
    return hits / span
  }

  let nx0 = Math.max(0, Math.floor(x0))
  let nx1 = Math.min(imgW, Math.ceil(x1))
  let ny0 = Math.max(0, Math.floor(y0))
  let ny1 = Math.min(imgH, Math.ceil(y1))

  const insetY = Math.floor(h * 0.15)
  const insetX = Math.floor(w * 0.15)

  for (let i = 0; i < maxTrimX && nx0 < nx1 - 12; i++) {
    if (colBrightFrac(nx0, ny0 + insetY, ny1 - insetY) >= 0.35) break
    nx0++
  }
  for (let i = 0; i < maxTrimX && nx1 - 1 > nx0 + 12; i++) {
    if (colBrightFrac(nx1 - 1, ny0 + insetY, ny1 - insetY) >= 0.35) break
    nx1--
  }
  for (let i = 0; i < maxTrimY && ny0 < ny1 - 12; i++) {
    if (rowBrightFrac(ny0, nx0 + insetX, nx1 - insetX) >= 0.35) break
    ny0++
  }
  for (let i = 0; i < maxTrimY && ny1 - 1 > ny0 + 12; i++) {
    if (rowBrightFrac(ny1 - 1, nx0 + insetX, nx1 - insetX) >= 0.35) break
    ny1--
  }

  // 再内收 1px 避开抗锯齿暗边，但不侵占过小区域
  if (nx1 - nx0 > 24) {
    nx0 += 1
    nx1 -= 1
  }
  if (ny1 - ny0 > 24) {
    ny0 += 1
    ny1 -= 1
  }

  return { x0: nx0, y0: ny0, x1: nx1, y1: ny1 }
}

export function resolveGridDimensions(
  width: number,
  height: number,
  spec: GridSpec,
): { cols: number; rows: number } {
  if (spec.mode === 'single') return { cols: 1, rows: 1 }
  if (spec.mode === 'icebox') return { cols: 3, rows: 3 }
  if (spec.mode === 'backpack') return { cols: 2, rows: 4 }
  if (spec.mode === 'custom') {
    return {
      cols: Math.max(1, Math.min(16, Math.round(spec.cols))),
      rows: Math.max(1, Math.min(8, Math.round(spec.rows))),
    }
  }
  if (spec.mode === 'strip') {
    const cols = Math.max(2, Math.min(15, Math.round(width / Math.max(1, height))))
    return { cols, rows: 1 }
  }

  // 兜底：无明显暗格缝时按截图比例估算
  const ratio = width / Math.max(1, height)
  if (width <= 130 && height <= 130 && ratio >= 0.7 && ratio <= 1.45) {
    return { cols: 1, rows: 1 }
  }
  if (ratio >= 2.2) {
    const cols = Math.max(2, Math.min(15, Math.round(ratio)))
    return { cols, rows: 1 }
  }
  if (ratio <= 0.62) {
    const rows = Math.max(2, Math.min(6, Math.round(2 / Math.max(0.25, ratio))))
    return { cols: 2, rows }
  }
  if (ratio >= 0.78 && ratio <= 1.28) {
    return { cols: 3, rows: 3 }
  }
  if (ratio > 1.28 && ratio < 2.2) {
    return { cols: 4, rows: 2 }
  }
  return { cols: 3, rows: 4 }
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v))
}

/** 计算最终的网格维度与每个格子的归一化矩形坐标（支持自动贴合暗边框与手动边距/缝隙微调） */
export function computeSlotRects(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  spec: GridSpec,
): { detectedGrid: { cols: number; rows: number }; rects: SlotRect[] } {
  const autoAlign = spec.autoAlign !== false
  const margin = Math.max(0, Math.min(0.18, spec.margin ?? 0))
  const gap = Math.max(0, Math.min(0.25, spec.gap ?? 0))
  const offsetX = Math.max(-0.1, Math.min(0.1, spec.offsetX ?? 0))
  const offsetY = Math.max(-0.1, Math.min(0.1, spec.offsetY ?? 0))
  const hasManualOffset = margin > 0.001 || gap > 0.001 || Math.abs(offsetX) > 0.001 || Math.abs(offsetY) > 0.001

  // 判断是否为带透明背景的单张官方图标（避免错误裁剪透明区域）
  let transparentCount = 0
  const totalPixels = width * height
  for (let i = 3; i < data.length; i += 16) {
    if (data[i] < 40) transparentCount++
  }
  const isTransparentImage = transparentCount > (totalPixels / 4) * 0.15

  let xRuns: PixelRun[] = []
  let yRuns: PixelRun[] = []
  if (!isTransparentImage && autoAlign) {
    const detected = detectDarkGapIntervals(data, width, height)
    xRuns = detected.xRuns
    yRuns = detected.yRuns
  }

  let detectedGrid = resolveGridDimensions(width, height, spec)

  // 自动模式下，若暗格缝投影清晰找到近似正方形的规则阵列（如 5×3、3×3、2×4、4×3 等），直接采用
  if (
    spec.mode === 'auto' &&
    !isTransparentImage &&
    autoAlign &&
    xRuns.length >= 1 &&
    yRuns.length >= 1 &&
    xRuns.length <= 16 &&
    yRuns.length <= 8 &&
    xRuns.length * yRuns.length > 1
  ) {
    const avgW =
      xRuns.reduce((s, r) => s + (r.end - r.start + 1), 0) / xRuns.length
    const avgH =
      yRuns.reduce((s, r) => s + (r.end - r.start + 1), 0) / yRuns.length
    const cellAspect = avgW / Math.max(1, avgH)
    if (cellAspect >= 0.68 && cellAspect <= 1.48) {
      detectedGrid = { cols: xRuns.length, rows: yRuns.length }
    }
  }

  const { cols, rows } = detectedGrid
  const rects: SlotRect[] = []

  // 单张透明图标直接保持完整画幅，确保单图 1×1 识别不偏位
  if (cols === 1 && rows === 1 && (isTransparentImage || !autoAlign) && !hasManualOffset) {
    return {
      detectedGrid,
      rects: [{ id: '0-0', row: 0, col: 0, x: 0, y: 0, w: 1, h: 1 }],
    }
  }

  const exactRunMatch =
    autoAlign &&
    !hasManualOffset &&
    !isTransparentImage &&
    xRuns.length === cols &&
    yRuns.length === rows

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let rx0: number
      let ry0: number
      let rx1: number
      let ry1: number

      if (exactRunMatch) {
        const xr = xRuns[c]
        const yr = yRuns[r]
        const snapped = snapCellToInnerSlot(
          data,
          width,
          height,
          xr.start,
          yr.start,
          xr.end + 1,
          yr.end + 1,
        )
        rx0 = snapped.x0 / width
        ry0 = snapped.y0 / height
        rx1 = snapped.x1 / width
        ry1 = snapped.y1 / height
      } else {
        const usableW = Math.max(0.2, 1 - margin * 2)
        const usableH = Math.max(0.2, 1 - margin * 2)
        const stepX = usableW / cols
        const stepY = usableH / rows
        const padX = cols > 1 ? stepX * gap * 0.5 : 0
        const padY = rows > 1 ? stepY * gap * 0.5 : 0

        const rawX0 = clamp01(margin + c * stepX + padX + offsetX)
        const rawY0 = clamp01(margin + r * stepY + padY + offsetY)
        const rawX1 = clamp01(margin + (c + 1) * stepX - padX + offsetX)
        const rawY1 = clamp01(margin + (r + 1) * stepY - padY + offsetY)

        if (autoAlign && !hasManualOffset && !isTransparentImage && cols * rows > 1) {
          const snapped = snapCellToInnerSlot(
            data,
            width,
            height,
            rawX0 * width,
            rawY0 * height,
            rawX1 * width,
            rawY1 * height,
          )
          rx0 = snapped.x0 / width
          ry0 = snapped.y0 / height
          rx1 = snapped.x1 / width
          ry1 = snapped.y1 / height
        } else {
          rx0 = rawX0
          ry0 = rawY0
          rx1 = rawX1
          ry1 = rawY1
        }
      }

      rects.push({
        id: `${r}-${c}`,
        row: r,
        col: c,
        x: clamp01(rx0),
        y: clamp01(ry0),
        w: Math.max(0.02, Math.min(1 - clamp01(rx0), rx1 - rx0)),
        h: Math.max(0.02, Math.min(1 - clamp01(ry0), ry1 - ry0)),
      })
    }
  }

  return { detectedGrid, rects }
}

// ============================================================================
// 堆叠数字识别（同时支持右下角与顶部居中，并返回数字遮罩框供图标匹配屏蔽）
// ============================================================================

function sampleDigit(
  comp: Pick<DigitComponent, 'x0' | 'x1' | 'y0' | 'y1'>,
  bw: number,
  bh: number,
  readIntensity: (x: number, y: number) => number,
): Float32Array {
  const sample = new Float32Array(DIGIT_W * DIGIT_H)
  let mean = 0
  for (let gy = 0; gy < DIGIT_H; gy++) {
    const sy = comp.y0 + ((gy + 0.5) / DIGIT_H) * bh - 0.5
    const y0 = Math.max(comp.y0, Math.min(comp.y1, Math.floor(sy)))
    const y1 = Math.max(comp.y0, Math.min(comp.y1, y0 + 1))
    const fy = Math.max(0, Math.min(1, sy - y0))

    for (let gx = 0; gx < DIGIT_W; gx++) {
      const sx = comp.x0 + ((gx + 0.5) / DIGIT_W) * bw - 0.5
      const x0 = Math.max(comp.x0, Math.min(comp.x1, Math.floor(sx)))
      const x1 = Math.max(comp.x0, Math.min(comp.x1, x0 + 1))
      const fx = Math.max(0, Math.min(1, sx - x0))

      const val =
        readIntensity(x0, y0) * (1 - fx) * (1 - fy) +
        readIntensity(x1, y0) * fx * (1 - fy) +
        readIntensity(x0, y1) * (1 - fx) * fy +
        readIntensity(x1, y1) * fx * fy

      sample[gy * DIGIT_W + gx] = val
      mean += val
    }
  }
  mean /= sample.length
  let sq = 0
  for (let i = 0; i < sample.length; i++) {
    sample[i] -= mean
    sq += sample[i] * sample[i]
  }
  const denom = Math.sqrt(sq) || 1
  for (let i = 0; i < sample.length; i++) sample[i] /= denom
  return sample
}

function ensureDigitTemplates(): DigitTemplate[] {
  if (digitTemplateCache) return digitTemplateCache
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 48
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return []

  // 小字号栅格化会改变笔画和字腔，保留各字体独立模板，和截图使用相同的采样方式。
  const templates: DigitTemplate[] = []
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const family of ['Arial', 'Verdana', '"Trebuchet MS"', 'Georgia', '"Times New Roman"']) {
    for (const size of [12, 14, 16, 20, 24, 30]) {
      ctx.font = `bold ${size}px ${family}`
      for (let digit = 0; digit <= 9; digit++) {
        ctx.clearRect(0, 0, 48, 48)
        ctx.fillText(String(digit), 24, 24)
        const { data } = ctx.getImageData(0, 0, 48, 48)
        const alpha = (x: number, y: number) => data[(y * 48 + x) * 4 + 3]
        let x0 = 48, y0 = 48, x1 = -1, y1 = -1
        for (let y = 0; y < 48; y++) {
          for (let x = 0; x < 48; x++) {
            if (alpha(x, y) < 160) continue
            x0 = Math.min(x0, x)
            y0 = Math.min(y0, y)
            x1 = Math.max(x1, x)
            y1 = Math.max(y1, y)
          }
        }
        if (x1 <= x0 || y1 <= y0) continue
        const w = x1 - x0 + 1
        const h = y1 - y0 + 1
        const vec = sampleDigit({ x0, y0, x1, y1 }, w, h, (x, y) => clamp01((alpha(x, y) - 110) / 125))
        templates.push({ digit, vec, aspect: w / h })
      }
    }
  }
  digitTemplateCache = templates
  return templates
}

interface DigitComponent {
  x0: number
  y0: number
  x1: number
  y1: number
  pixels: number[]
}

function scanRegionForDigits(
  srcData: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  slotX: number,
  slotY: number,
  slotW: number,
  slotH: number,
  roiX0Frac: number,
  roiY0Frac: number,
  roiX1Frac: number,
  roiY1Frac: number,
  alignRight: boolean,
  digitTemplates: DigitTemplate[],
): { count: number; score: number; boxes: DigitBox[] } | null {
  const rx0 = Math.max(0, Math.floor(slotX + slotW * roiX0Frac))
  const ry0 = Math.max(0, Math.floor(slotY + slotH * roiY0Frac))
  const rx1 = Math.min(imgW, Math.ceil(slotX + slotW * roiX1Frac))
  const ry1 = Math.min(imgH, Math.ceil(slotY + slotH * roiY1Frac))
  const rw = rx1 - rx0
  const rh = ry1 - ry0
  if (rw < 8 || rh < 8) return null

  const white = new Uint8Array(rw * rh)
  const dark = new Uint8Array(rw * rh)
  let whiteCount = 0

  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      const idx = ((ry0 + y) * imgW + (rx0 + x)) * 4
      const r = srcData[idx]
      const g = srcData[idx + 1]
      const b = srcData[idx + 2]
      const maxC = Math.max(r, g, b)
      const minC = Math.min(r, g, b)
      const l = pixelLuma(r, g, b)
      // 饥荒堆叠数字为高亮度纯白字 + 深黑外描边
      if (minC >= 165 && maxC - minC < 40) {
        white[y * rw + x] = 1
        whiteCount++
      }
      if (l < 0.34) {
        dark[y * rw + x] = 1
      }
    }
  }

  if (whiteCount < 6 || whiteCount > rw * rh * 0.45) return null

  // 8 连通聚类提取候选数字块
  const visited = new Uint8Array(rw * rh)
  const rawComps: DigitComponent[] = []
  const queue = new Int32Array(rw * rh)

  for (let p = 0; p < rw * rh; p++) {
    if (!white[p] || visited[p]) continue
    let head = 0
    let tail = 0
    queue[tail++] = p
    visited[p] = 1
    let cx0 = rw
    let cy0 = rh
    let cx1 = -1
    let cy1 = -1
    const pixels: number[] = []

    while (head < tail) {
      const cur = queue[head++]
      pixels.push(cur)
      const cx = cur % rw
      const cy = Math.floor(cur / rw)
      if (cx < cx0) cx0 = cx
      if (cx > cx1) cx1 = cx
      if (cy < cy0) cy0 = cy
      if (cy > cy1) cy1 = cy

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue
          const nx = cx + dx
          const ny = cy + dy
          if (nx < 0 || nx >= rw || ny < 0 || ny >= rh) continue
          const np = ny * rw + nx
          if (white[np] && !visited[np]) {
            visited[np] = 1
            queue[tail++] = np
          }
        }
      }
    }

    const cw = cx1 - cx0 + 1
    const ch = cy1 - cy0 + 1
    const minH = Math.max(6, Math.floor(slotH * 0.13))
    const maxH = Math.ceil(slotH * 0.46)
    if (ch < minH || ch > maxH || pixels.length < 5) continue
    if (cw / ch < 0.18 || cw / ch > 2.4) continue

    // 校验数字周围是否存在黑色描边（有效过滤鸡蛋/洋葱/冰块/骨片等白色食材本体）
    // 沿 8 个方向检查距白字 1~2px 处是否出现深色描边，避免 2px 步长直接跳过细描边落到绿底
    let borderSamples = 0
    let darkBorderHits = 0
    const dirs: Array<[number, number]> = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]
    for (const px of pixels) {
      const cx = px % rw
      const cy = Math.floor(px / rw)
      for (const [dx, dy] of dirs) {
        const nx1 = cx + dx
        const ny1 = cy + dy
        if (nx1 < 0 || nx1 >= rw || ny1 < 0 || ny1 >= rh) continue
        const np1 = ny1 * rw + nx1
        if (white[np1]) continue
        borderSamples++
        if (dark[np1]) {
          darkBorderHits++
          continue
        }
        const nx2 = cx + dx * 2
        const ny2 = cy + dy * 2
        if (nx2 >= 0 && nx2 < rw && ny2 >= 0 && ny2 < rh && dark[ny2 * rw + nx2]) {
          darkBorderHits++
        }
      }
    }
    if (borderSamples > 0 && darkBorderHits / borderSamples < 0.48) continue

    // 若两位紧贴数字粘连（宽高比 > 1.2），按列投影波谷一分为二
    if (cw / ch > 1.2 && cw >= 10) {
      const splitMin = Math.floor(cx0 + cw * 0.32)
      const splitMax = Math.ceil(cx0 + cw * 0.68)
      let bestSplit = Math.floor((cx0 + cx1) / 2)
      let minColSum = Infinity
      for (let x = splitMin; x <= splitMax; x++) {
        let sum = 0
        for (let y = cy0; y <= cy1; y++) sum += white[y * rw + x]
        if (sum < minColSum) {
          minColSum = sum
          bestSplit = x
        }
      }
      const leftPx = pixels.filter((px) => px % rw < bestSplit)
      const rightPx = pixels.filter((px) => px % rw >= bestSplit)
      for (const part of [leftPx, rightPx]) {
        if (part.length < 4) continue
        let px0 = rw
        let py0 = rh
        let px1 = -1
        let py1 = -1
        for (const px of part) {
          const x = px % rw
          const y = Math.floor(px / rw)
          if (x < px0) px0 = x
          if (x > px1) px1 = x
          if (y < py0) py0 = y
          if (y > py1) py1 = y
        }
        if (py1 - py0 + 1 >= minH) {
          rawComps.push({ x0: px0, y0: py0, x1: px1, y1: py1, pixels: part })
        }
      }
    } else {
      rawComps.push({ x0: cx0, y0: cy0, x1: cx1, y1: cy1, pixels })
    }
  }

  if (rawComps.length === 0) return null

  // 右下角数字通常紧靠右边界；按水平位置排序并挑选同基线相邻的数字串（1~3 位）
  rawComps.sort((a, b) => a.x0 - b.x0)

  let selected: DigitComponent[] = []
  if (alignRight) {
    // 从最靠右下角且尺寸合理的主数字向左链式合并
    let anchorIdx = rawComps.length - 1
    let bestAnchorScore = -Infinity
    for (let i = 0; i < rawComps.length; i++) {
      const c = rawComps[i]
      const rightBias = c.x1 / rw + c.y1 / rh
      if (rightBias > bestAnchorScore) {
        bestAnchorScore = rightBias
        anchorIdx = i
      }
    }
    const anchor = rawComps[anchorIdx]
    const anchorH = anchor.y1 - anchor.y0 + 1
    selected.push(anchor)
    let curLeft = anchor.x0
    for (let i = anchorIdx - 1; i >= 0 && selected.length < 3; i--) {
      const cand = rawComps[i]
      const candH = cand.y1 - cand.y0 + 1
      const gapX = curLeft - cand.x1
      if (
        gapX >= -2 &&
        gapX <= anchorH * 0.65 &&
        Math.abs(candH - anchorH) <= anchorH * 0.28 &&
        Math.abs(cand.y1 - anchor.y1) <= anchorH * 0.25
      ) {
        selected.unshift(cand)
        curLeft = cand.x0
      }
    }
  } else {
    // 顶部同一串数字可能有下伸笔画，按重叠高度组行，排除下方的食材高光。
    const anchor = rawComps.reduce((a, b) => a.y0 < b.y0 ? a : b)
    const height = anchor.y1 - anchor.y0 + 1
    if (anchor.y0 > rh * 0.48) return null
    selected = rawComps.filter((c) => {
      const overlap = Math.min(c.y1, anchor.y1) - Math.max(c.y0, anchor.y0) + 1
      return overlap >= height * 0.55 && c.y1 - c.y0 + 1 <= height * 1.65
    })
  }

  if (selected.length === 0 || selected.length > 3) return null

  // 限制整串位置，防止食材自身的白色高光被当成数量。
  const first = selected[0]
  const last = selected[selected.length - 1]
  if (alignRight) {
    if (last.x1 < rw * 0.75 || last.y1 < rh * 0.55) return null
  } else if (Math.abs((first.x0 + last.x1 + 1) / 2 - rw / 2) > rw * 0.15) return null

  let digits = ''
  let scoreSum = 0
  const boxes: DigitBox[] = []

  for (const comp of selected) {
    const bw = comp.x1 - comp.x0 + 1
    const bh = comp.y1 - comp.y0 + 1
    const compAspect = bw / Math.max(1, bh)

    const readIntensity = (px: number, py: number): number => {
      const idx = ((ry0 + py) * imgW + (rx0 + px)) * 4
      const r = srcData[idx]
      const g = srcData[idx + 1]
      const b = srcData[idx + 2]
      const spread = Math.max(r, g, b) - Math.min(r, g, b)
      if (spread > 55) return 0
      const l = pixelLuma(r, g, b)
      return Math.max(0, Math.min(1, (l - 0.52) / 0.42))
    }

    const sample = sampleDigit(comp, bw, bh, readIntensity)
    let bestDigit = -1
    let bestScore = -Infinity
    for (const tpl of digitTemplates) {
      let ncc = 0
      for (let i = 0; i < sample.length; i++) ncc += sample[i] * tpl.vec[i]
      // 结合宽高比惩罚，精准区分细长的 1 与较宽的 4/7/0
      const aspectPenalty = Math.abs(compAspect - tpl.aspect) * 0.28
      const s = ncc - aspectPenalty
      if (s > bestScore) {
        bestScore = s
        bestDigit = tpl.digit
      }
    }

    if (bestDigit === -1 || bestScore < 0.49) return null
    digits += String(bestDigit)
    scoreSum += bestScore

    // 把数字框及其黑色外描边向外扩充，转为相对格子的归一化坐标供图标比对屏蔽
    const padPx = Math.max(2, Math.round(slotW * 0.035))
    boxes.push({
      x0: clamp01((rx0 + comp.x0 - padPx - slotX) / slotW),
      y0: clamp01((ry0 + comp.y0 - padPx - slotY) / slotH),
      x1: clamp01((rx0 + comp.x1 + 1 + padPx - slotX) / slotW),
      y1: clamp01((ry0 + comp.y1 + 1 + padPx - slotY) / slotH),
    })
  }

  const parsed = Number.parseInt(digits, 10)
  if (digits.startsWith('0') || !Number.isFinite(parsed) || parsed < 1 || parsed > 999) return null

  return {
    count: parsed,
    score: scoreSum / selected.length,
    boxes,
  }
}

function estimateSlotStackAndBoxes(
  srcData: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  slotX: number,
  slotY: number,
  slotW: number,
  slotH: number,
  digitTemplates: DigitTemplate[],
): { count: number; digitBoxes: DigitBox[] } {
  if (slotW < 26 || slotH < 26 || digitTemplates.length === 0) {
    return { count: 1, digitBoxes: [] }
  }

  // 优先检测右下角（DST 国服/常见 UI 与截图最常出现的位置），其次检测顶部居中（原版默认位置）
  const bottomRight = scanRegionForDigits(
    srcData,
    imgW,
    imgH,
    slotX,
    slotY,
    slotW,
    slotH,
    0.08,
    0.5,
    1.03,
    1.03,
    true,
    digitTemplates,
  )
  const topCenter = scanRegionForDigits(
    srcData,
    imgW,
    imgH,
    slotX,
    slotY,
    slotW,
    slotH,
    0.03,
    -0.02,
    0.97,
    0.46,
    false,
    digitTemplates,
  )

  if (bottomRight && (!topCenter || bottomRight.score >= topCenter.score - 0.08)) {
    return { count: bottomRight.count, digitBoxes: bottomRight.boxes }
  }
  if (topCenter) {
    return { count: topCenter.count, digitBoxes: topCenter.boxes }
  }
  return { count: 1, digitBoxes: [] }
}

// ============================================================================
// 边缘泛洪背景剥离 + 多尺度/微偏移联合特征比对
// ============================================================================

function rgbDistSq(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number,
): number {
  const dr = r1 - r2
  const dg = g1 - g2
  const db = b1 - b2
  return dr * dr + dg * dg + db * db
}

/**
 * 利用饥荒物品手绘闭合黑描边的特性，从格子四边向内泛洪剥离绿/黄/红/米色新鲜度底板。
 * 绿色食材（玉米、绿蘑菇、仙人掌肉、洋葱叶等）被闭合黑描边保护，不会被误当背景。
 */
export function segmentSlotForeground(
  data: Uint8ClampedArray,
  size: number,
  digitMask: Uint8Array,
): { fgMask: Uint8Array; fgCount: number; isTransparentSprite: boolean } {
  const total = size * size

  // 情况 A：透明背景单图（如直接粘贴官方 PNG），直接用 alpha 通道作为前景
  let transparentPx = 0
  for (let p = 0; p < total; p++) {
    if (data[p * 4 + 3] < 60) transparentPx++
  }
  if (transparentPx > total * 0.14) {
    const fgMask = new Uint8Array(total)
    let fgCount = 0
    for (let p = 0; p < total; p++) {
      if (data[p * 4 + 3] > 60 && !digitMask[p]) {
        fgMask[p] = 1
        fgCount++
      }
    }
    return { fgMask, fgCount, isTransparentSprite: true }
  }

  // 情况 B：游戏内带底色格子截图，运行带黑描边屏障的边缘泛洪
  const runFlood = (stepThresh: number, seedThresh: number): Uint8Array => {
    const bg = new Uint8Array(total)
    const seedR = new Uint8Array(total)
    const seedG = new Uint8Array(total)
    const seedB = new Uint8Array(total)
    const queue = new Int32Array(total)
    let head = 0
    let tail = 0

    // 预先剥离紧贴外圈的暗色格框/缝隙（允许手动拖框时带入少量黑褐边框而不污染前景）
    const outerFrameDark = new Uint8Array(total)
    const maxFrameDepth = Math.max(3, Math.floor(size * 0.14))
    const darkQueue = new Int32Array(total)
    let dHead = 0
    let dTail = 0
    const trySeedOuterDark = (x: number, y: number) => {
      const p = y * size + x
      if (outerFrameDark[p] || digitMask[p]) return
      const off = p * 4
      if (Math.max(data[off], data[off + 1], data[off + 2]) < 48) {
        outerFrameDark[p] = 1
        darkQueue[dTail++] = p
      }
    }
    for (let x = 0; x < size; x++) {
      trySeedOuterDark(x, 0)
      trySeedOuterDark(x, size - 1)
    }
    for (let y = 0; y < size; y++) {
      trySeedOuterDark(0, y)
      trySeedOuterDark(size - 1, y)
    }
    while (dHead < dTail) {
      const cur = darkQueue[dHead++]
      const cx = cur % size
      const cy = Math.floor(cur / size)
      for (const [dx, dy] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const nx = cx + dx
        const ny = cy + dy
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
        const edgeDist = Math.min(nx, size - 1 - nx, ny, size - 1 - ny)
        if (edgeDist >= maxFrameDepth) continue
        const np = ny * size + nx
        if (outerFrameDark[np] || digitMask[np]) continue
        const off = np * 4
        if (Math.max(data[off], data[off + 1], data[off + 2]) < 48) {
          outerFrameDark[np] = 1
          darkQueue[dTail++] = np
        }
      }
    }

    // 收集四周内环（含外框暗边与紧邻内侧像素）作为背景种子
    const enqueueSeed = (x: number, y: number) => {
      const p = y * size + x
      if (bg[p] || digitMask[p]) return
      const off = p * 4
      const r = data[off]
      const g = data[off + 1]
      const b = data[off + 2]
      const l = pixelLuma(r, g, b)
      if (!outerFrameDark[p] && l < 0.19) return
      bg[p] = 1
      seedR[p] = r
      seedG[p] = g
      seedB[p] = b
      queue[tail++] = p
    }

    for (let p = 0; p < total; p++) {
      if (outerFrameDark[p]) {
        enqueueSeed(p % size, Math.floor(p / size))
      }
    }

    // 只从最外圈起步，内圈可能已切到浅色图标内部，误作种子会淹没整块前景。
    for (let x = 0; x < size; x++) {
      enqueueSeed(x, 0)
      enqueueSeed(x, size - 1)
    }
    for (let y = 0; y < size; y++) {
      enqueueSeed(0, y)
      enqueueSeed(size - 1, y)
    }

    // 同时记录下方常见主底色（绿色/黄色/红色新鲜度），允许跨越顶部的米色→绿色水平分界线
    const sideSamples: Array<[number, number, number]> = []
    for (let y = Math.floor(size * 0.35); y < Math.floor(size * 0.85); y++) {
      for (const sx of [1, 2, size - 2]) {
        const p = y * size + sx
        if (digitMask[p]) continue
        const off = p * 4
        const l = pixelLuma(data[off], data[off + 1], data[off + 2])
        if (l > 0.22 && l < 0.85) {
          sideSamples.push([data[off], data[off + 1], data[off + 2]])
        }
      }
    }
    let mainBgR = -1
    let mainBgG = -1
    let mainBgB = -1
    if (sideSamples.length >= 4) {
      const rs = sideSamples.map((s) => s[0]).sort((a, b) => a - b)
      const gs = sideSamples.map((s) => s[1]).sort((a, b) => a - b)
      const bs = sideSamples.map((s) => s[2]).sort((a, b) => a - b)
      const mid = Math.floor(sideSamples.length / 2)
      mainBgR = rs[mid]
      mainBgG = gs[mid]
      mainBgB = bs[mid]
    }

    const stepSq = stepThresh * stepThresh
    const seedSq = seedThresh * seedThresh
    const mainBgSq = 36 * 36


    while (head < tail) {
      const cur = queue[head++]
      const cx = cur % size
      const cy = Math.floor(cur / size)
      const cOff = cur * 4
      const cr = data[cOff]
      const cg = data[cOff + 1]
      const cb = data[cOff + 2]
      const sr = seedR[cur]
      const sg = seedG[cur]
      const sb = seedB[cur]
      const curIsOuterDark = outerFrameDark[cur] === 1

      for (const [dx, dy] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const nx = cx + dx
        const ny = cy + dy
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue
        const np = ny * size + nx
        if (bg[np] || digitMask[np]) continue
        const nOff = np * 4
        const nr = data[nOff]
        const ng = data[nOff + 1]
        const nb = data[nOff + 2]
        const nl = pixelLuma(nr, ng, nb)

        // 遇到饥荒手绘黑描边立刻停止扩散！
        if (nl < 0.21) continue

        // 外圈暗框像素可直接落入相邻的正常主底色
        const matchesMainBg =
          mainBgR >= 0 && rgbDistSq(nr, ng, nb, mainBgR, mainBgG, mainBgB) <= mainBgSq

        if (
          curIsOuterDark ||
          (rgbDistSq(nr, ng, nb, cr, cg, cb) <= stepSq &&
            rgbDistSq(nr, ng, nb, sr, sg, sb) <= seedSq) ||
          matchesMainBg
        ) {
          bg[np] = 1
          if (curIsOuterDark || matchesMainBg) {
            seedR[np] = nr
            seedG[np] = ng
            seedB[np] = nb
          } else {
            seedR[np] = sr
            seedG[np] = sg
            seedB[np] = sb
          }
          queue[tail++] = np
        }
      }
    }

    return bg
  }

  let bg = runFlood(26, 46)
  let fgCount = 0
  for (let p = 0; p < total; p++) {
    if (!bg[p] && !digitMask[p]) fgCount++
  }

  // 防护：若因低对比/压缩导致泛洪误漏进食材内部，自动收紧阈值重跑一次
  if (fgCount < total * 0.08) {
    const strictBg = runFlood(15, 28)
    let strictFg = 0
    for (let p = 0; p < total; p++) {
      if (!strictBg[p] && !digitMask[p]) strictFg++
    }
    if (strictFg > fgCount && strictFg < total * 0.85) {
      bg = strictBg
      fgCount = strictFg
    }
  }

  const fgMask = new Uint8Array(total)
  for (let p = 0; p < total; p++) {
    if (!bg[p] && !digitMask[p]) fgMask[p] = 1
  }

  return { fgMask, fgCount, isTransparentSprite: false }
}

interface ResampledCellView {
  rgb: Uint8Array
  fgMask: Uint8Array
  digitMask: Uint8Array
  edgeVec: Float32Array
  colorHist: Float32Array
}

function buildCellView(
  slotData: Uint8ClampedArray,
  slotSize: number,
  slotFg: Uint8Array,
  slotDigit: Uint8Array,
  scale: number,
  dxFrac: number,
  dyFrac: number,
): ResampledCellView {
  const total = TEMPLATE_SIZE * TEMPLATE_SIZE
  const rgb = new Uint8Array(total * 3)
  const fgMask = new Uint8Array(total)
  const digitMask = new Uint8Array(total)
  const lumaGrid = new Float32Array(total)

  for (let ty = 0; ty < TEMPLATE_SIZE; ty++) {
    const v = (ty + 0.5) / TEMPLATE_SIZE
    const syF = (0.5 + (v - 0.5) * scale + dyFrac) * slotSize - 0.5
    const sy0 = Math.floor(syF)
    const fy = syF - sy0

    for (let tx = 0; tx < TEMPLATE_SIZE; tx++) {
      const u = (tx + 0.5) / TEMPLATE_SIZE
      const sxF = (0.5 + (u - 0.5) * scale + dxFrac) * slotSize - 0.5
      const sx0 = Math.floor(sxF)
      const fx = sxF - sx0
      const dstP = ty * TEMPLATE_SIZE + tx

      if (sx0 < 0 || sx0 >= slotSize - 1 || sy0 < 0 || sy0 >= slotSize - 1) {
        const cx = Math.max(0, Math.min(slotSize - 1, Math.round(sxF)))
        const cy = Math.max(0, Math.min(slotSize - 1, Math.round(syF)))
        const sp = cy * slotSize + cx
        rgb[dstP * 3] = slotData[sp * 4]
        rgb[dstP * 3 + 1] = slotData[sp * 4 + 1]
        rgb[dstP * 3 + 2] = slotData[sp * 4 + 2]
        const inBounds = sxF >= -0.5 && sxF < slotSize - 0.5 && syF >= -0.5 && syF < slotSize - 0.5
        if (inBounds && slotFg[sp]) fgMask[dstP] = 1
        if (inBounds && slotDigit[sp]) digitMask[dstP] = 1
        lumaGrid[dstP] = fgMask[dstP]
          ? pixelLuma(rgb[dstP * 3], rgb[dstP * 3 + 1], rgb[dstP * 3 + 2])
          : NEUTRAL_BG_LUMA
        continue
      }

      const p00 = sy0 * slotSize + sx0
      const p10 = p00 + 1
      const p01 = p00 + slotSize
      const p11 = p01 + 1

      const w00 = (1 - fx) * (1 - fy)
      const w10 = fx * (1 - fy)
      const w01 = (1 - fx) * fy
      const w11 = fx * fy

      const r =
        slotData[p00 * 4] * w00 +
        slotData[p10 * 4] * w10 +
        slotData[p01 * 4] * w01 +
        slotData[p11 * 4] * w11
      const g =
        slotData[p00 * 4 + 1] * w00 +
        slotData[p10 * 4 + 1] * w10 +
        slotData[p01 * 4 + 1] * w01 +
        slotData[p11 * 4 + 1] * w11
      const b =
        slotData[p00 * 4 + 2] * w00 +
        slotData[p10 * 4 + 2] * w10 +
        slotData[p01 * 4 + 2] * w01 +
        slotData[p11 * 4 + 2] * w11

      rgb[dstP * 3] = Math.round(r)
      rgb[dstP * 3 + 1] = Math.round(g)
      rgb[dstP * 3 + 2] = Math.round(b)

      const fgVal =
        slotFg[p00] * w00 + slotFg[p10] * w10 + slotFg[p01] * w01 + slotFg[p11] * w11
      const digVal =
        slotDigit[p00] * w00 +
        slotDigit[p10] * w10 +
        slotDigit[p01] * w01 +
        slotDigit[p11] * w11

      if (digVal >= 0.35) digitMask[dstP] = 1
      else if (fgVal >= 0.45) fgMask[dstP] = 1

      // 将背景压平为与官图模板一致的中性亮度，消除绿/米色新鲜度分界横线的虚假边缘
      lumaGrid[dstP] = fgMask[dstP] ? pixelLuma(r, g, b) : NEUTRAL_BG_LUMA
    }
  }

  return {
    rgb,
    fgMask,
    digitMask,
    edgeVec: computeSobelEdgeVec(lumaGrid, TEMPLATE_SIZE, digitMask),
    colorHist: buildColorHistFromMask(rgb, 3, fgMask, digitMask),
  }
}

interface ScoreBreakdown {
  score: number
  rgbNcc: number
  edgeSim: number
  histSim: number
  iou: number
}

function scoreViewAgainstTemplate(
  view: ResampledCellView,
  tpl: IconTemplate,
): ScoreBreakdown {
  const { rgb, fgMask, digitMask, edgeVec, colorHist } = view
  const indices = tpl.maskIndices

  // 1. 屏蔽数字区后的零均值 RGB NCC
  let sumC = 0
  let sumT = 0
  let validCount = 0
  for (let i = 0; i < indices.length; i++) {
    const p = indices[i]
    if (digitMask[p]) continue
    const off = p * 3
    sumC += rgb[off] + rgb[off + 1] + rgb[off + 2]
    sumT += tpl.rgb[off] + tpl.rgb[off + 1] + tpl.rgb[off + 2]
    validCount++
  }

  let rgbNcc = 0
  if (validCount >= 8) {
    const meanC = sumC / (validCount * 3)
    const meanT = sumT / (validCount * 3)
    let dot = 0
    let sqC = 0
    let sqT = 0
    for (let i = 0; i < indices.length; i++) {
      const p = indices[i]
      if (digitMask[p]) continue
      const off = p * 3
      for (let c = 0; c < 3; c++) {
        const vc = rgb[off + c] - meanC
        const vt = tpl.rgb[off + c] - meanT
        dot += vc * vt
        sqC += vc * vc
        sqT += vt * vt
      }
    }
    const denom = Math.sqrt(sqC * sqT)
    if (denom > 1e-6) rgbNcc = Math.max(0, dot / denom)
  }

  // 2. Sobel 手绘轮廓边缘方向余弦相似度
  let edgeDot = 0
  for (let i = 0; i < edgeVec.length; i++) {
    edgeDot += edgeVec[i] * tpl.edgeVec[i]
  }
  const edgeSim = Math.max(0, edgeDot)

  // 3. 纯前景色彩直方图相似度（彻底隔离绿底色污染）
  let histSim = 0
  for (let i = 0; i < COLOR_BINS; i++) {
    histSim += colorHist[i] * tpl.colorHist[i]
  }

  // 4. 轮廓 Silhouette IoU（双向约束，阻止小面积模板乱匹配）
  let inter = 0
  let union = 0
  const total = fgMask.length
  for (let p = 0; p < total; p++) {
    if (digitMask[p]) continue
    const a = fgMask[p]
    const b = tpl.fgMask[p]
    if (a && b) {
      inter++
      union++
    } else if (a || b) {
      union++
    }
  }
  const iou = union > 0 ? inter / union : 0

  return {
    score: 0.36 * rgbNcc + 0.25 * edgeSim + 0.21 * histSim + 0.18 * iou,
    rgbNcc,
    edgeSim,
    histSim,
    iou,
  }
}

/** 对单个 48x48 格子像素执行前景分割与全库模板匹配（纯函数，可用于单测） */
export function matchSlotPixels(
  slotData: Uint8ClampedArray,
  slotSize: number,
  templates: IconTemplate[],
  digitBoxes: DigitBox[] = [],
): {
  best: RecognizedIngredientCandidate | null
  alternatives: RecognizedIngredientCandidate[]
  isEmpty: boolean
  /** 仅当多维特征同时通过严格门控（防止未收录武器/道具误认成食材）时为 true */
  passesStrictGate: boolean
  nonCookableName?: string
} {
  const digitMask = new Uint8Array(slotSize * slotSize)
  for (const box of digitBoxes) {
    const x0 = Math.max(0, Math.floor(box.x0 * slotSize))
    const y0 = Math.max(0, Math.floor(box.y0 * slotSize))
    const x1 = Math.min(slotSize - 1, Math.ceil(box.x1 * slotSize) - 1)
    const y1 = Math.min(slotSize - 1, Math.ceil(box.y1 * slotSize) - 1)
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        digitMask[y * slotSize + x] = 1
      }
    }
  }

  const { fgMask, fgCount, isTransparentSprite } = segmentSlotForeground(
    slotData,
    slotSize,
    digitMask,
  )

  if (fgCount < slotSize * slotSize * 0.035) {
    return { best: null, alternatives: [], isEmpty: true, passesStrictGate: false }
  }

  // 粗筛视图：透明单图默认 1.0 全幅，游戏内格默认 0.90 居中
  const baseScale = isTransparentSprite ? 1.0 : 0.9
  const baseView = buildCellView(slotData, slotSize, fgMask, digitMask, baseScale, 0, 0)

  // 噩梦燃料等半透明图标的明暗主要来自 alpha，直接比较原始 RGB 会丢失纹理。
  // 逐行取背景均值，保留新鲜度分界，数字和前景不参与估色。
  const background = new Uint8Array(TEMPLATE_SIZE * 3)
  if (!isTransparentSprite && templates.some((tpl) => tpl.alpha)) {
    for (let y = 0; y < TEMPLATE_SIZE; y++) {
      let r = 0, g = 0, b = 0, count = 0
      const row = Math.floor(((y + 0.5) / TEMPLATE_SIZE) * slotSize)
      for (let p = row * slotSize; p < (row + 1) * slotSize; p++) {
        if (fgMask[p] || digitMask[p]) continue
        r += slotData[p * 4]
        g += slotData[p * 4 + 1]
        b += slotData[p * 4 + 2]
        count++
      }
      background.set(count ? [r / count, g / count, b / count] : [122, 122, 122], y * 3)
    }
  }

  const coarse: Array<{ tpl: IconTemplate; detail: ScoreBreakdown }> = templates.map((tpl) => {
    if (tpl.alpha && !isTransparentSprite) {
      const rgb = tpl.rgb.slice()
      for (const p of tpl.maskIndices) {
        const a = tpl.alpha[p] / 255
        const row = Math.floor(p / TEMPLATE_SIZE) * 3
        for (let c = 0; c < 3; c++) {
          rgb[p * 3 + c] = rgb[p * 3 + c] * a + background[row + c] * (1 - a)
        }
      }
      tpl = { ...tpl, rgb, colorHist: buildColorHistFromMask(rgb, 3, tpl.fgMask) }
    }
    return { tpl, detail: scoreViewAgainstTemplate(baseView, tpl) }
  })
  coarse.sort((a, b) => b.detail.score - a.detail.score)

  // 精调视图：对 Top-20 候选测试多尺度与小偏移，吸收手工切格或不同 UI 缩放误差
  const topCandidates = coarse.slice(0, 20)
  // 偏移时窄长图标与居中模板几乎不重叠，按不依赖位置的色彩特征补选。
  const byColor = coarse.slice(20).sort((a, b) => b.detail.histSim - a.detail.histSim)
  topCandidates.push(...byColor.slice(0, 10))
  const refinedViews: ResampledCellView[] = isTransparentSprite
    ? [
        baseView,
        buildCellView(slotData, slotSize, fgMask, digitMask, 0.92, 0, 0),
        buildCellView(slotData, slotSize, fgMask, digitMask, 1.0, 0.04, 0),
        buildCellView(slotData, slotSize, fgMask, digitMask, 1.0, -0.04, 0),
      ]
    : [
        baseView,
        buildCellView(slotData, slotSize, fgMask, digitMask, 0.82, 0, 0),
        buildCellView(slotData, slotSize, fgMask, digitMask, 0.98, 0, 0),
        buildCellView(slotData, slotSize, fgMask, digitMask, 1.04, 0, 0),
        buildCellView(slotData, slotSize, fgMask, digitMask, 0.9, -0.045, 0),
        buildCellView(slotData, slotSize, fgMask, digitMask, 0.9, 0.045, 0),
        buildCellView(slotData, slotSize, fgMask, digitMask, 0.9, 0, -0.045),
        buildCellView(slotData, slotSize, fgMask, digitMask, 0.9, 0, 0.045),
        buildCellView(slotData, slotSize, fgMask, digitMask, 0.84, 0, -0.03),
      ]

  // 缩放与裁切偏差常同时出现，补齐对角方向的取样。
  if (!isTransparentSprite) {
    for (const scale of [0.78, 0.89, 0.99]) {
      for (const dx of [-0.04, 0.04]) {
        for (const dy of [-0.04, 0.04]) {
          refinedViews.push(buildCellView(slotData, slotSize, fgMask, digitMask, scale, dx, dy))
        }
      }
    }
  }

  const refinedAll = topCandidates.map(({ tpl, detail }) => {
    let bestDetail = detail
    for (let i = 1; i < refinedViews.length; i++) {
      const d = scoreViewAgainstTemplate(refinedViews[i], tpl)
      if (d.score > bestDetail.score) bestDetail = d
    }
    return {
      tpl,
      detail: bestDetail,
      confidence: Math.min(0.99, Math.round(bestDetail.score * 100) / 100),
    }
  })

  refinedAll.sort((a, b) => b.detail.score - a.detail.score)

  const cookableRanked = refinedAll.filter((item) => !item.tpl.nonCookableName)
  const cookableOnly: RecognizedIngredientCandidate[] = cookableRanked.map((item) => ({
    id: item.tpl.id,
    confidence: item.confidence,
  }))

  // 第一道防线：若最高分命中常见武器/工具/护甲/材料/冰箱杂物/成品料理，明确标记为非入锅物品并跳过
  const topOverall = refinedAll[0]
  const topCookableEntry = cookableRanked[0] ?? null
  const topCookable = cookableOnly[0] ?? null
  if (
    topOverall?.tpl.nonCookableName &&
    topOverall.confidence >= 0.44 &&
    topOverall.confidence >= (topCookable?.confidence ?? 0)
  ) {
    return {
      best: topCookable,
      alternatives: cookableOnly.slice(0, 5),
      isEmpty: false,
      passesStrictGate: false,
      nonCookableName: topOverall.tpl.nonCookableName,
    }
  }

  // 第二道防线：未收录的任意武器/道具/MOD物品，必须同时满足总分、色彩相关性、轮廓梯度与轮廓重合度门控，防止误报入库
  const passesStrictGate =
    topCookableEntry !== null &&
    topCookableEntry.confidence >= MIN_CONFIDENCE_ACTIVE &&
    topCookableEntry.detail.rgbNcc >= MIN_RGB_NCC_ACTIVE &&
    topCookableEntry.detail.edgeSim >= MIN_EDGE_SIM_ACTIVE &&
    topCookableEntry.detail.iou >= MIN_IOU_ACTIVE

  return {
    best: topCookable,
    alternatives: cookableOnly.slice(0, 5),
    isEmpty: false,
    passesStrictGate,
  }
}

function makeSlotLabel(slot: SlotRect, totalCells: number): string {
  return totalCells > 1 ? `第 ${slot.row + 1} 行第 ${slot.col + 1} 格` : '单图'
}

function evaluateOneSlotOnCanvas(
  srcCanvas: HTMLCanvasElement,
  srcData: Uint8ClampedArray,
  imageWidth: number,
  imageHeight: number,
  slot: SlotRect,
  totalCells: number,
  templates: IconTemplate[],
  digitTemplates: DigitTemplate[],
  workCanvas: HTMLCanvasElement,
  workCtx: CanvasRenderingContext2D,
): RecognizedSlotResult {
  const sx = Math.max(0, slot.x * imageWidth)
  const sy = Math.max(0, slot.y * imageHeight)
  const sw = Math.max(4, Math.min(imageWidth - sx, slot.w * imageWidth))
  const sh = Math.max(4, Math.min(imageHeight - sy, slot.h * imageHeight))

  workCtx.clearRect(0, 0, SLOT_WORK_SIZE, SLOT_WORK_SIZE)
  workCtx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, SLOT_WORK_SIZE, SLOT_WORK_SIZE)
  const { data: slotData } = workCtx.getImageData(0, 0, SLOT_WORK_SIZE, SLOT_WORK_SIZE)
  const previewDataUrl = workCanvas.toDataURL('image/png')

  const { count, digitBoxes } = estimateSlotStackAndBoxes(
    srcData,
    imageWidth,
    imageHeight,
    sx,
    sy,
    sw,
    sh,
    digitTemplates,
  )

  const match = matchSlotPixels(slotData, SLOT_WORK_SIZE, templates, digitBoxes)
  const confident = !match.isEmpty && !match.nonCookableName && match.passesStrictGate

  return {
    slot,
    id: match.best ? match.best.id : null,
    count,
    confidence: match.best ? match.best.confidence : 0,
    alternatives: match.alternatives,
    slotLabel: makeSlotLabel(slot, totalCells),
    ignored: !confident,
    nonCookableName: match.nonCookableName,
    previewDataUrl,
  }
}

export function slotsToRecognizedItems(
  slots: RecognizedSlotResult[],
): RecognizedIngredientItem[] {
  return slots
    .filter((s) => !s.ignored && s.id && INGREDIENT_MAP[s.id])
    .map((s) => ({
      key: `${s.slot.id}-${s.id}`,
      id: s.id as string,
      count: s.count,
      confidence: s.confidence,
      alternatives: s.alternatives,
      slotLabel: s.slotLabel,
    }))
}

/** 使用内置 63 张官方贴图在浏览器本地离线识别截图中的食材、格子边界与堆叠数量 */
export async function recognizeImageLocally(
  imageSrc: string,
  gridSpec: GridSpec,
): Promise<LocalRecognitionResult> {
  const [img, templates] = await Promise.all([
    loadImageElement(imageSrc),
    ensureIconTemplates(),
  ])
  const digitTemplates = ensureDigitTemplates()

  const imageWidth = img.naturalWidth || img.width
  const imageHeight = img.naturalHeight || img.height

  const srcCanvas = document.createElement('canvas')
  srcCanvas.width = imageWidth
  srcCanvas.height = imageHeight
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true })
  if (!srcCtx) {
    return {
      items: [],
      slots: [],
      detectedGrid: resolveGridDimensions(imageWidth, imageHeight, gridSpec),
      imageWidth,
      imageHeight,
    }
  }
  srcCtx.drawImage(img, 0, 0, imageWidth, imageHeight)
  const { data: srcData } = srcCtx.getImageData(0, 0, imageWidth, imageHeight)

  const { detectedGrid, rects } = computeSlotRects(srcData, imageWidth, imageHeight, gridSpec)

  const workCanvas = document.createElement('canvas')
  workCanvas.width = SLOT_WORK_SIZE
  workCanvas.height = SLOT_WORK_SIZE
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true })
  if (!workCtx) {
    return { items: [], slots: [], detectedGrid, imageWidth, imageHeight }
  }

  const totalCells = rects.length
  const slots = rects.map((rect) =>
    evaluateOneSlotOnCanvas(
      srcCanvas,
      srcData,
      imageWidth,
      imageHeight,
      rect,
      totalCells,
      templates,
      digitTemplates,
      workCanvas,
      workCtx,
    ),
  )

  return {
    items: slotsToRecognizedItems(slots),
    slots,
    detectedGrid,
    imageWidth,
    imageHeight,
  }
}

/** 当用户单独拖拽/缩放某个格子的裁切框时，仅重识该格（毫秒级响应） */
export async function recognizeSingleSlotLocally(
  imageSrc: string,
  slot: SlotRect,
  totalCells: number,
): Promise<RecognizedSlotResult> {
  const [img, templates] = await Promise.all([
    loadImageElement(imageSrc),
    ensureIconTemplates(),
  ])
  const digitTemplates = ensureDigitTemplates()

  const imageWidth = img.naturalWidth || img.width
  const imageHeight = img.naturalHeight || img.height

  const srcCanvas = document.createElement('canvas')
  srcCanvas.width = imageWidth
  srcCanvas.height = imageHeight
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true })
  const workCanvas = document.createElement('canvas')
  workCanvas.width = SLOT_WORK_SIZE
  workCanvas.height = SLOT_WORK_SIZE
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true })

  if (!srcCtx || !workCtx) {
    return {
      slot,
      id: null,
      count: 1,
      confidence: 0,
      alternatives: [],
      slotLabel: makeSlotLabel(slot, totalCells),
      ignored: true,
    }
  }

  srcCtx.drawImage(img, 0, 0, imageWidth, imageHeight)
  const { data: srcData } = srcCtx.getImageData(0, 0, imageWidth, imageHeight)

  return evaluateOneSlotOnCanvas(
    srcCanvas,
    srcData,
    imageWidth,
    imageHeight,
    slot,
    totalCells,
    templates,
    digitTemplates,
    workCanvas,
    workCtx,
  )
}

// ============================================================================
// 可选 AI 多模态视觉接口（OpenAI Vision 兼容格式，仅用户自填密钥后启用）
// ============================================================================

async function compressImageToDataUrl(imageSrc: string): Promise<string> {
  const img = await loadImageElement(imageSrc)
  const maxDim = 1024
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
  const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale))
  const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return imageSrc
  ctx.drawImage(img, 0, 0, w, h)
  return canvas.toDataURL('image/jpeg', 0.88)
}

export async function recognizeImageWithVisionApi(
  imageSrc: string,
  config: VisionApiConfig,
  signal?: AbortSignal,
): Promise<RecognizedIngredientItem[]> {
  if (!config.enabled) {
    throw new Error('AI 视觉识图未启用。')
  }
  signal?.throwIfAborted()
  if (!config.apiKey.trim()) {
    throw new Error('未填写视觉模型 API Key。请先在右上角「识图设置」中配置密钥，或切回「本地离线识图」。')
  }

  const dataUrl = await compressImageToDataUrl(imageSrc)
  signal?.throwIfAborted()
  const catalogList = INGREDIENTS.map((i) => `${i.id}:${i.nameZh}`).join(', ')

  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`

  const res = await fetch(endpoint, {
    signal,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: config.model.trim() || DEFAULT_VISION_CONFIG.model,
      temperature: 0.1,
      messages: [
        {
          role: 'system',
          content:
            '你是《饥荒联机版(DST)》物品栏与冰箱截图识别助手。只返回合法 JSON，不要任何解释文字。',
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `请识别这张饥荒截图里所有可入烹饪锅的原始食材以及它们格子上的堆叠数量（若无数字则为 1）。
严格排除所有不可入锅的物品，包括：武器、工具、护甲、帽子、照明装备、背包、暖石、种子、花瓣、腐烂物、草、木头、石头、燧石、金块、绳子、蜘蛛丝、药品以及已经做好的成品料理。
必须只从以下合法 id 中选择：
${catalogList}

严格按如下 JSON 格式输出（同名食材请合并数量或分条列出）：
{"items":[{"id":"monstermeat","count":4},{"id":"ice","count":10}]}`,
            },
            {
              type: 'image_url',
              image_url: { url: dataUrl },
            },
          ],
        },
      ],
    }),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(
      `视觉接口请求失败（HTTP ${res.status}）。请检查接口地址、模型名称与 API Key 是否有效。${errText ? ` 详情：${errText.slice(0, 120)}` : ''}`,
    )
  }

  const payload = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const rawContent = payload.choices?.[0]?.message?.content ?? ''
  const jsonMatch = rawContent.match(/\{[\s\S]*\}/)
  if (!jsonMatch) {
    throw new Error('模型未返回可解析的 JSON 食材列表，请重试或改用本地离线识图。')
  }

  let parsed: { items?: Array<{ id?: string; name?: string; count?: number }> }
  try {
    parsed = JSON.parse(jsonMatch[0]) as typeof parsed
  } catch {
    throw new Error('模型返回的 JSON 格式损坏，请重试或切回本地离线识图。')
  }

  const merged = new Map<string, number>()
  for (const row of parsed.items ?? []) {
    let resolvedId = row.id && INGREDIENT_MAP[row.id] ? row.id : null
    if (!resolvedId && (row.id || row.name)) {
      const hit = searchIngredients(String(row.id ?? row.name))[0]
      if (hit) resolvedId = hit.id
    }
    if (!resolvedId) continue
    const qty = Math.max(1, Math.min(999, Math.round(Number(row.count) || 1)))
    merged.set(resolvedId, (merged.get(resolvedId) ?? 0) + qty)
  }

  return [...merged.entries()].map(([id, count], idx) => ({
    key: `ai-${idx}-${id}`,
    id,
    count,
    confidence: 0.96,
    slotLabel: 'AI 识别',
  }))
}
