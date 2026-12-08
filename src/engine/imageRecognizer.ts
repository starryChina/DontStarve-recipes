import { INGREDIENT_MAP, INGREDIENTS } from '../data/ingredients'
import type {
  RecognizedIngredientCandidate,
  RecognizedIngredientItem,
  VisionApiConfig,
} from '../types/cookbook'
import { assetUrl } from '../utils/assetUrl'
import { searchIngredients } from './searchEngine'

export const VISION_CONFIG_STORAGE_KEY = 'dst-cookbook-vision-config-v1'

export interface GridSpec {
  mode: 'auto' | 'single' | 'icebox' | 'backpack' | 'strip' | 'custom'
  cols: number
  rows: number
}

export interface LocalRecognitionResult {
  items: RecognizedIngredientItem[]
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

export function saveVisionConfig(config: VisionApiConfig): void {
  try {
    localStorage.setItem(VISION_CONFIG_STORAGE_KEY, JSON.stringify(config))
  } catch {
    // 忽略隐私模式存储限制
  }
}

// ============================================================================
// 本地离线识图引擎：利用内置 63 张官方食材贴图做轮廓掩码特征比对 + 轻量数字估算
// ============================================================================

const TEMPLATE_SIZE = 20
const COLOR_BINS = 24 // 12 hue bins + 6 sat bins + 6 luma bins

interface IconTemplate {
  id: string
  /** 仅记录官图不透明像素的索引，天然屏蔽饥荒新鲜度绿/黄/红底色干扰 */
  maskIndices: Uint16Array
  /** 零均值归一化后的 RGB 向量（长度 = maskIndices.length * 3） */
  normRgb: Float32Array
  /** 轮廓内主色直方图（过滤黑色粗描边后） */
  colorHist: Float32Array
}

let templateCachePromise: Promise<IconTemplate[]> | null = null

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

function buildColorHistFromPixels(
  data: Uint8ClampedArray,
  maskIndices: Uint16Array,
): Float32Array {
  const hist = new Float32Array(COLOR_BINS)
  for (let i = 0; i < maskIndices.length; i++) {
    const px = maskIndices[i] * 4
    const r = data[px]
    const g = data[px + 1]
    const b = data[px + 2]
    const [h, s, l] = rgbToHsl(r, g, b)
    // 跳过极暗的黑色手绘轮廓线
    if (l < 0.13) continue
    if (s > 0.16) {
      const hBin = Math.min(11, Math.floor(h * 12))
      hist[hBin] += 0.5 + s
    }
    const sBin = Math.min(5, Math.floor(s * 6))
    const lBin = Math.min(5, Math.floor(l * 6))
    hist[12 + sBin] += 0.45
    hist[18 + lBin] += 0.45
  }
  let norm = 0
  for (let i = 0; i < COLOR_BINS; i++) norm += hist[i] * hist[i]
  norm = Math.sqrt(norm) || 1
  for (let i = 0; i < COLOR_BINS; i++) hist[i] /= norm
  return hist
}

function buildNormRgb(
  data: Uint8ClampedArray,
  maskIndices: Uint16Array,
): Float32Array {
  const vec = new Float32Array(maskIndices.length * 3)
  let sum = 0
  for (let i = 0; i < maskIndices.length; i++) {
    const px = maskIndices[i] * 4
    const r = data[px]
    const g = data[px + 1]
    const b = data[px + 2]
    vec[i * 3] = r
    vec[i * 3 + 1] = g
    vec[i * 3 + 2] = b
    sum += r + g + b
  }
  const mean = sum / Math.max(1, vec.length)
  let sq = 0
  for (let i = 0; i < vec.length; i++) {
    vec[i] -= mean
    sq += vec[i] * vec[i]
  }
  const denom = Math.sqrt(sq) || 1
  for (let i = 0; i < vec.length; i++) vec[i] /= denom
  return vec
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
    await Promise.all(
      INGREDIENTS.map(async (ing) => {
        try {
          const img = await loadImageElement(assetUrl(ing.icon))
          ctx.clearRect(0, 0, TEMPLATE_SIZE, TEMPLATE_SIZE)
          ctx.drawImage(img, 0, 0, TEMPLATE_SIZE, TEMPLATE_SIZE)
          const { data } = ctx.getImageData(0, 0, TEMPLATE_SIZE, TEMPLATE_SIZE)

          const indices: number[] = []
          for (let p = 0; p < TEMPLATE_SIZE * TEMPLATE_SIZE; p++) {
            if (data[p * 4 + 3] > 60) indices.push(p)
          }
          if (indices.length < 12) return

          const maskIndices = new Uint16Array(indices)
          templates.push({
            id: ing.id,
            maskIndices,
            normRgb: buildNormRgb(data, maskIndices),
            colorHist: buildColorHistFromPixels(data, maskIndices),
          })
        } catch {
          // 跳过个别加载失败的图标
        }
      }),
    )
    return templates
  })()

  return templateCachePromise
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

  // auto：根据截图长宽比与尺寸估算最可能的饥荒容器布局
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

/** 轻量判断格子是否为空槽（无明显图标色彩或亮度起伏） */
function isCellLikelyEmpty(data: Uint8ClampedArray): boolean {
  const count = data.length / 4
  let sumL = 0
  let sumL2 = 0
  let colorful = 0
  let opaque = 0

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 40) continue
    opaque++
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255
    sumL += l
    sumL2 += l * l
    const spread = Math.max(r, g, b) - Math.min(r, g, b)
    if (spread > 32 && l > 0.16 && l < 0.92) colorful++
  }

  if (opaque < count * 0.25) return true
  const mean = sumL / opaque
  const std = Math.sqrt(Math.max(0, sumL2 / opaque - mean * mean))
  // 空白槽位通常灰暗均一，标准差低
  return std < 0.085 && colorful < opaque * 0.06
}

// 5x7 简易数字点阵，用于估算饥荒格顶部的白色堆叠数字
const DIGIT_GLYPHS: string[][] = [
  ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], // 0
  ['00100', '01100', '00100', '00100', '00100', '00100', '01110'], // 1
  ['01110', '10001', '00001', '00110', '01000', '10000', '11111'], // 2
  ['11110', '00001', '00001', '01110', '00001', '00001', '11110'], // 3
  ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], // 4
  ['11111', '10000', '11110', '00001', '00001', '10001', '01110'], // 5
  ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], // 6
  ['11111', '00001', '00010', '00100', '01000', '01000', '01000'], // 7
  ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], // 8
  ['01110', '10001', '10001', '01111', '00001', '00010', '01100'], // 9
]

/** 尝试从单个物品格顶部白色高反差文字区估算堆叠数字（识别不稳时保守返回 1） */
function estimateSlotStackCount(
  srcCanvas: HTMLCanvasElement,
  cellX: number,
  cellY: number,
  cellW: number,
  cellH: number,
): number {
  if (cellW < 34 || cellH < 34) return 1

  const cropW = Math.max(16, Math.round(cellW * 0.64))
  const cropH = Math.max(12, Math.round(cellH * 0.3))
  const cropX = Math.round(cellX + cellW * 0.18)
  const cropY = Math.round(cellY + cellH * 0.03)

  const c = document.createElement('canvas')
  c.width = cropW
  c.height = cropH
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) return 1
  ctx.drawImage(srcCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH)
  const { data } = ctx.getImageData(0, 0, cropW, cropH)

  // 提取高亮度纯白像素（饥荒堆叠数字为黑描边白字）
  const binary = new Uint8Array(cropW * cropH)
  let whitePixels = 0
  for (let y = 0; y < cropH; y++) {
    for (let x = 0; x < cropW; x++) {
      const idx = (y * cropW + x) * 4
      const r = data[idx]
      const g = data[idx + 1]
      const b = data[idx + 2]
      if (r > 218 && g > 218 && b > 218 && Math.max(r, g, b) - Math.min(r, g, b) < 28) {
        binary[y * cropW + x] = 1
        whitePixels++
      }
    }
  }

  // 白色像素太少或太多（如白底图标冰/蛋占满顶部）直接返回 1
  if (whitePixels < 6 || whitePixels > cropW * cropH * 0.42) return 1

  // 按列投影切分独立数字块（最多 2 位数字）
  const colCounts = new Uint16Array(cropW)
  for (let x = 0; x < cropW; x++) {
    for (let y = 0; y < cropH; y++) {
      if (binary[y * cropW + x]) colCounts[x]++
    }
  }

  const segments: Array<{ x0: number; x1: number }> = []
  let inSeg = false
  let segStart = 0
  for (let x = 0; x < cropW; x++) {
    if (colCounts[x] > 0 && !inSeg) {
      inSeg = true
      segStart = x
    } else if (colCounts[x] === 0 && inSeg) {
      inSeg = false
      if (x - segStart >= 2) segments.push({ x0: segStart, x1: x - 1 })
    }
  }
  if (inSeg && cropW - segStart >= 2) {
    segments.push({ x0: segStart, x1: cropW - 1 })
  }

  if (segments.length === 0 || segments.length > 2) return 1

  let digits = ''
  for (const seg of segments) {
    let y0 = cropH
    let y1 = -1
    for (let y = 0; y < cropH; y++) {
      for (let x = seg.x0; x <= seg.x1; x++) {
        if (binary[y * cropW + x]) {
          if (y < y0) y0 = y
          if (y > y1) y1 = y
        }
      }
    }
    const segW = seg.x1 - seg.x0 + 1
    const segH = y1 - y0 + 1
    if (segH < 5 || segW > segH * 1.15) return 1

    let bestDigit = -1
    let bestScore = -1
    for (let d = 0; d <= 9; d++) {
      let match = 0
      let total = 0
      for (let gy = 0; gy < 7; gy++) {
        for (let gx = 0; gx < 5; gx++) {
          const sx = seg.x0 + Math.min(segW - 1, Math.floor((gx / 5) * segW))
          const sy = y0 + Math.min(segH - 1, Math.floor((gy / 7) * segH))
          const expected = DIGIT_GLYPHS[d][gy][gx] === '1' ? 1 : 0
          const actual = binary[sy * cropW + sx]
          if (expected === actual) match++
          total++
        }
      }
      const score = match / total
      if (score > bestScore) {
        bestScore = score
        bestDigit = d
      }
    }

    if (bestDigit === -1 || bestScore < 0.72) return 1
    digits += String(bestDigit)
  }

  const parsed = Number.parseInt(digits, 10)
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 40) return 1
  return parsed
}

/** 使用内置 63 张官方贴图在浏览器本地离线识别截图中的食材与数量 */
export async function recognizeImageLocally(
  imageSrc: string,
  gridSpec: GridSpec,
): Promise<LocalRecognitionResult> {
  const [img, templates] = await Promise.all([
    loadImageElement(imageSrc),
    ensureIconTemplates(),
  ])

  const imageWidth = img.naturalWidth || img.width
  const imageHeight = img.naturalHeight || img.height
  const detectedGrid = resolveGridDimensions(imageWidth, imageHeight, gridSpec)

  const srcCanvas = document.createElement('canvas')
  srcCanvas.width = imageWidth
  srcCanvas.height = imageHeight
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true })
  if (!srcCtx) {
    return { items: [], detectedGrid, imageWidth, imageHeight }
  }
  srcCtx.drawImage(img, 0, 0, imageWidth, imageHeight)

  const cellCanvas = document.createElement('canvas')
  cellCanvas.width = TEMPLATE_SIZE
  cellCanvas.height = TEMPLATE_SIZE
  const cellCtx = cellCanvas.getContext('2d', { willReadFrequently: true })
  if (!cellCtx) {
    return { items: [], detectedGrid, imageWidth, imageHeight }
  }

  const cellW = imageWidth / detectedGrid.cols
  const cellH = imageHeight / detectedGrid.rows
  const items: RecognizedIngredientItem[] = []

  for (let r = 0; r < detectedGrid.rows; r++) {
    for (let c = 0; c < detectedGrid.cols; c++) {
      const x = c * cellW
      const y = r * cellH

      // 略微内缩避开格子外框（单图标模式保持全幅）
      const padX = detectedGrid.cols > 1 ? cellW * 0.1 : cellW * 0.04
      const padYTop = detectedGrid.rows > 1 ? cellH * 0.14 : cellH * 0.04
      const padYBottom = detectedGrid.rows > 1 ? cellH * 0.08 : cellH * 0.04

      cellCtx.clearRect(0, 0, TEMPLATE_SIZE, TEMPLATE_SIZE)
      cellCtx.drawImage(
        srcCanvas,
        x + padX,
        y + padYTop,
        Math.max(4, cellW - padX * 2),
        Math.max(4, cellH - padYTop - padYBottom),
        0,
        0,
        TEMPLATE_SIZE,
        TEMPLATE_SIZE,
      )

      const { data } = cellCtx.getImageData(0, 0, TEMPLATE_SIZE, TEMPLATE_SIZE)
      if (detectedGrid.cols * detectedGrid.rows > 1 && isCellLikelyEmpty(data)) {
        continue
      }

      const scored: RecognizedIngredientCandidate[] = []
      for (const tpl of templates) {
        const cellRgb = buildNormRgb(data, tpl.maskIndices)
        let ncc = 0
        for (let i = 0; i < cellRgb.length; i++) {
          ncc += cellRgb[i] * tpl.normRgb[i]
        }
        const cellHist = buildColorHistFromPixels(data, tpl.maskIndices)
        let histSim = 0
        for (let i = 0; i < COLOR_BINS; i++) {
          histSim += cellHist[i] * tpl.colorHist[i]
        }
        const score = Math.max(0, 0.58 * ncc + 0.42 * histSim)
        scored.push({ id: tpl.id, confidence: score })
      }

      scored.sort((a, b) => b.confidence - a.confidence)
      const top = scored[0]
      if (!top || top.confidence < 0.34) continue

      const count = estimateSlotStackCount(srcCanvas, x, y, cellW, cellH)
      items.push({
        key: `${r}-${c}-${top.id}`,
        id: top.id,
        count,
        confidence: Math.min(0.99, Math.round(top.confidence * 100) / 100),
        alternatives: scored.slice(0, 3),
        slotLabel:
          detectedGrid.cols * detectedGrid.rows > 1
            ? `第 ${r + 1} 行第 ${c + 1} 格`
            : '单图',
      })
    }
  }

  return { items, detectedGrid, imageWidth, imageHeight }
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
): Promise<RecognizedIngredientItem[]> {
  if (!config.apiKey.trim()) {
    throw new Error('未填写视觉模型 API Key。请先在右上角「识图设置」中配置密钥，或切回「本地离线识图」。')
  }

  const dataUrl = await compressImageToDataUrl(imageSrc)
  const catalogList = INGREDIENTS.map((i) => `${i.id}:${i.nameZh}`).join(', ')

  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`

  const res = await fetch(endpoint, {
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
              text: `请识别这张饥荒截图里所有可入锅的食材以及它们格子上的堆叠数量（若无数字则为 1）。忽略非食材物品（如工具、武器、草、木头、石头等）。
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
