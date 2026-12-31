import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import { INGREDIENTS } from '../data/ingredients'
import { NON_COOKABLE_ITEMS } from '../data/nonCookables'
import { RECIPES } from '../data/recipes'
import {
  buildTemplateFeatureFromRgba,
  DEFAULT_VISION_CONFIG,
  recognizeImageWithVisionApi,
  subscribeVisionConfig,
  VISION_CONFIG_STORAGE_KEY,
  computeSlotRects,
  matchSlotPixels,
  TEMPLATE_SIZE,
  type IconTemplate,
} from './imageRecognizer'

/** 轻量 PNG 解码器（支持 colorType 3 调色板+tRNS 与 colorType 6 RGBA），仅用于单测加载本地官方图标 */
function decodePngRgba(filePath: string): {
  width: number
  height: number
  data: Uint8ClampedArray
} {
  const buf = fs.readFileSync(filePath)
  let offset = 8 // skip PNG signature
  let width = 0
  let height = 0
  let colorType = 6
  let palette: Uint8Array | null = null
  let trns: Uint8Array | null = null
  const idatChunks: Buffer[] = []

  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset)
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii')
    const chunk = buf.subarray(offset + 8, offset + 8 + len)
    offset += 12 + len

    if (type === 'IHDR') {
      width = chunk.readUInt32BE(0)
      height = chunk.readUInt32BE(4)
      colorType = chunk[9]
    } else if (type === 'PLTE') {
      palette = new Uint8Array(chunk)
    } else if (type === 'tRNS') {
      trns = new Uint8Array(chunk)
    } else if (type === 'IDAT') {
      idatChunks.push(chunk)
    } else if (type === 'IEND') {
      break
    }
  }

  const inflated = zlib.inflateSync(Buffer.concat(idatChunks))
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 1
  const stride = width * bpp
  const raw = new Uint8Array(height * stride)

  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c
    const pa = Math.abs(p - a)
    const pb = Math.abs(p - b)
    const pc = Math.abs(p - c)
    if (pa <= pb && pa <= pc) return a
    return pb <= pc ? b : c
  }

  for (let y = 0; y < height; y++) {
    const filter = inflated[y * (stride + 1)]
    const rowOff = y * stride
    const srcOff = y * (stride + 1) + 1
    for (let x = 0; x < stride; x++) {
      const val = inflated[srcOff + x]
      const a = x >= bpp ? raw[rowOff + x - bpp] : 0
      const b = y > 0 ? raw[rowOff - stride + x] : 0
      const c = x >= bpp && y > 0 ? raw[rowOff - stride + x - bpp] : 0
      let recon = val
      if (filter === 1) recon = (val + a) & 0xff
      else if (filter === 2) recon = (val + b) & 0xff
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff
      else if (filter === 4) recon = (val + paeth(a, b, c)) & 0xff
      raw[rowOff + x] = recon
    }
  }

  const out = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    if (colorType === 6) {
      out[i * 4] = raw[i * 4]
      out[i * 4 + 1] = raw[i * 4 + 1]
      out[i * 4 + 2] = raw[i * 4 + 2]
      out[i * 4 + 3] = raw[i * 4 + 3]
    } else if (colorType === 2) {
      out[i * 4] = raw[i * 3]
      out[i * 4 + 1] = raw[i * 3 + 1]
      out[i * 4 + 2] = raw[i * 3 + 2]
      out[i * 4 + 3] = 255
    } else if (colorType === 3 && palette) {
      const idx = raw[i]
      out[i * 4] = palette[idx * 3] ?? 0
      out[i * 4 + 1] = palette[idx * 3 + 1] ?? 0
      out[i * 4 + 2] = palette[idx * 3 + 2] ?? 0
      out[i * 4 + 3] = trns && idx < trns.length ? trns[idx] : 255
    }
  }
  return { width, height, data: out }
}

/** 双线性缩放 RGBA 图像 */
function resizeRgba(
  src: Uint8ClampedArray,
  sw: number,
  sh: number,
  dw: number,
  dh: number,
): Uint8ClampedArray {
  const dst = new Uint8ClampedArray(dw * dh * 4)
  for (let y = 0; y < dh; y++) {
    const sy = ((y + 0.5) / dh) * sh - 0.5
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(sy)))
    const y1 = Math.max(0, Math.min(sh - 1, y0 + 1))
    const fy = Math.max(0, sy - y0)
    for (let x = 0; x < dw; x++) {
      const sx = ((x + 0.5) / dw) * sw - 0.5
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(sx)))
      const x1 = Math.max(0, Math.min(sw - 1, x0 + 1))
      const fx = Math.max(0, sx - x0)
      const dstOff = (y * dw + x) * 4
      for (let c = 0; c < 4; c++) {
        const v00 = src[(y0 * sw + x0) * 4 + c]
        const v10 = src[(y0 * sw + x1) * 4 + c]
        const v01 = src[(y1 * sw + x0) * 4 + c]
        const v11 = src[(y1 * sw + x1) * 4 + c]
        dst[dstOff + c] = Math.round(
          v00 * (1 - fx) * (1 - fy) +
            v10 * fx * (1 - fy) +
            v01 * (1 - fx) * fy +
            v11 * fx * fy,
        )
      }
    }
  }
  return dst
}

/** 将官方透明图标合成到饥荒实机新鲜度格子（绿底 + 顶部米色衰减条 + 可选右下角遮挡） */
function renderDstSlot(
  iconData: Uint8ClampedArray,
  iconW: number,
  iconH: number,
  slotSize: number,
  freshness: number,
  iconScale = 0.86,
  shift = 0,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(slotSize * slotSize * 4)
  const freshCutY = Math.round(slotSize * (1 - freshness))

  for (let y = 0; y < slotSize; y++) {
    for (let x = 0; x < slotSize; x++) {
      const off = (y * slotSize + x) * 4
      // 模拟饥荒实机绿底轻微暗角 + 顶部米褐色损耗底
      const dx = (x - slotSize / 2) / (slotSize / 2)
      const dy = (y - slotSize / 2) / (slotSize / 2)
      const vig = 1 - 0.12 * (dx * dx + dy * dy)
      if (y < freshCutY) {
        out[off] = Math.round(182 * vig)
        out[off + 1] = Math.round(152 * vig)
        out[off + 2] = Math.round(118 * vig)
      } else {
        out[off] = Math.round(86 * vig)
        out[off + 1] = Math.round(134 * vig)
        out[off + 2] = Math.round(62 * vig)
      }
      out[off + 3] = 255
    }
  }

  const drawSize = Math.round(slotSize * iconScale)
  const scaled = resizeRgba(iconData, iconW, iconH, drawSize, drawSize)
  const ox = Math.floor((slotSize - drawSize) / 2) + shift
  const oy = Math.floor((slotSize - drawSize) / 2) - shift

  for (let y = 0; y < drawSize; y++) {
    for (let x = 0; x < drawSize; x++) {
      const tx = ox + x
      const ty = oy + y
      if (tx < 0 || tx >= slotSize || ty < 0 || ty >= slotSize) continue
      const sOff = (y * drawSize + x) * 4
      const dOff = (ty * slotSize + tx) * 4
      const a = scaled[sOff + 3] / 255
      out[dOff] = Math.round(scaled[sOff] * a + out[dOff] * (1 - a))
      out[dOff + 1] = Math.round(scaled[sOff + 1] * a + out[dOff + 1] * (1 - a))
      out[dOff + 2] = Math.round(scaled[sOff + 2] * a + out[dOff + 2] * (1 - a))
    }
  }
  return out
}

const PUBLIC_DIR = path.resolve(process.cwd(), 'public')

function loadAllTemplates(): {
  templates: IconTemplate[]
  rawIcons: Map<string, { width: number; height: number; data: Uint8ClampedArray }>
} {
  const templates: IconTemplate[] = []
  const rawIcons = new Map<string, { width: number; height: number; data: Uint8ClampedArray }>()

  for (const ing of INGREDIENTS) {
    const file = path.join(PUBLIC_DIR, ing.icon)
    const decoded = decodePngRgba(file)
    rawIcons.set(ing.id, decoded)
    const resized = resizeRgba(
      decoded.data,
      decoded.width,
      decoded.height,
      TEMPLATE_SIZE,
      TEMPLATE_SIZE,
    )
    const tpl = buildTemplateFeatureFromRgba(ing.id, resized, TEMPLATE_SIZE)
    if (tpl) templates.push(tpl)
  }

  for (const item of NON_COOKABLE_ITEMS) {
    const file = path.join(PUBLIC_DIR, item.icon)
    const decoded = decodePngRgba(file)
    rawIcons.set(`noncook_${item.id}`, decoded)
    const resized = resizeRgba(
      decoded.data,
      decoded.width,
      decoded.height,
      TEMPLATE_SIZE,
      TEMPLATE_SIZE,
    )
    const tpl = buildTemplateFeatureFromRgba(`noncook_${item.id}`, resized, TEMPLATE_SIZE)
    if (tpl) {
      tpl.nonCookableName = item.nameZh
      templates.push(tpl)
    }
  }

  for (const recipe of RECIPES) {
    const file = path.join(PUBLIC_DIR, recipe.icon)
    const decoded = decodePngRgba(file)
    rawIcons.set(`noncook_recipe_${recipe.id}`, decoded)
    const resized = resizeRgba(
      decoded.data,
      decoded.width,
      decoded.height,
      TEMPLATE_SIZE,
      TEMPLATE_SIZE,
    )
    const tpl = buildTemplateFeatureFromRgba(
      `noncook_recipe_${recipe.id}`,
      resized,
      TEMPLATE_SIZE,
    )
    if (tpl) {
      tpl.nonCookableName = `成品料理·${recipe.nameZh}`
      templates.push(tpl)
    }
  }
  return { templates, rawIcons }
}

describe('本地离线识图引擎 v2（暗边框切格 + 背景剥离 + 63 种食材全量精度）', () => {
  const { templates, rawIcons } = loadAllTemplates()

  it('自动切格能精准从 5×3 真实冰箱阵容中命中 13 种可入锅食材（含小肉）并自动过滤花瓣与种子', () => {
    // 严格复刻用户真实 5×3 冰箱截图：13 种可入锅食材 + 花瓣 + 种子
    const gridIds = [
      'bird_egg',
      'butterflywings',
      'corn',
      'eggplant',
      'froglegs',
      'green_cap',
      'honey',
      'meat',
      'monstermeat',
      'onion',
      'pepper',
      'noncook_petals',
      'noncook_seeds',
      'smallmeat',
      'tomato',
    ]
    const freshnesses = [
      0.95, 0.78, 0.92, 0.95, 0.82,
      0.96, 0.95, 0.68, 0.84, 0.92,
      0.96, 0.76, 0.92, 0.74, 0.88,
    ]

    const cols = 5
    const rows = 3
    const slotPx = 68
    const gapPx = 14
    const outerPx = 8
    const imgW = outerPx * 2 + cols * slotPx + (cols - 1) * gapPx
    const imgH = outerPx * 2 + rows * slotPx + (rows - 1) * gapPx

    // 铺满暗褐黑底模拟饥荒容器边框与格缝
    const sheet = new Uint8ClampedArray(imgW * imgH * 4)
    for (let i = 0; i < imgW * imgH; i++) {
      sheet[i * 4] = 24
      sheet[i * 4 + 1] = 17
      sheet[i * 4 + 2] = 10
      sheet[i * 4 + 3] = 255
    }

    for (let idx = 0; idx < gridIds.length; idx++) {
      const r = Math.floor(idx / cols)
      const c = idx % cols
      const icon = rawIcons.get(gridIds[idx])!
      const slot = renderDstSlot(icon.data, icon.width, icon.height, slotPx, freshnesses[idx], 0.85)
      const ox = outerPx + c * (slotPx + gapPx)
      const oy = outerPx + r * (slotPx + gapPx)
      for (let y = 0; y < slotPx; y++) {
        for (let x = 0; x < slotPx; x++) {
          const sOff = (y * slotPx + x) * 4
          const dOff = ((oy + y) * imgW + (ox + x)) * 4
          sheet[dOff] = slot[sOff]
          sheet[dOff + 1] = slot[sOff + 1]
          sheet[dOff + 2] = slot[sOff + 2]
          sheet[dOff + 3] = 255
        }
      }
    }

    // 1. 验证 auto 模式自动识别出 5×3，不再错猜成 4×2
    const { detectedGrid, rects } = computeSlotRects(sheet, imgW, imgH, {
      mode: 'auto',
      cols: 3,
      rows: 3,
      autoAlign: true,
    })
    expect(detectedGrid).toEqual({ cols: 5, rows: 3 })
    expect(rects).toHaveLength(15)

    // 2. 验证 13 个可入锅格全部精准命中，且花瓣、种子被识别为非入锅物品自动跳过
    let cookableHits = 0
    const detectedNonCookables: string[] = []
    for (let idx = 0; idx < rects.length; idx++) {
      const rect = rects[idx]
      const sx = Math.round(rect.x * imgW)
      const sy = Math.round(rect.y * imgH)
      const sw = Math.max(4, Math.round(rect.w * imgW))
      const sh = Math.max(4, Math.round(rect.h * imgH))
      const crop = new Uint8ClampedArray(sw * sh * 4)
      for (let y = 0; y < sh; y++) {
        for (let x = 0; x < sw; x++) {
          const sOff = ((sy + y) * imgW + (sx + x)) * 4
          const dOff = (y * sw + x) * 4
          crop[dOff] = sheet[sOff]
          crop[dOff + 1] = sheet[sOff + 1]
          crop[dOff + 2] = sheet[sOff + 2]
          crop[dOff + 3] = sheet[sOff + 3]
        }
      }
      const work = resizeRgba(crop, sw, sh, 48, 48)
      const res = matchSlotPixels(work, 48, templates, [
        { x0: 0.68, y0: 0.68, x1: 0.98, y1: 0.98 },
      ])
      if (gridIds[idx].startsWith('noncook_')) {
        if (res.nonCookableName) detectedNonCookables.push(res.nonCookableName)
      } else if (!res.nonCookableName && res.best?.id === gridIds[idx]) {
        cookableHits++
      }
    }

    expect(cookableHits).toBe(13)
    expect(detectedNonCookables).toEqual(['花瓣', '种子'])
  })

  it('全部 63 种食材在带顶部损耗条的绿底格中 Top-1 准确率达到 95% 以上', () => {
    let top1 = 0
    let top3 = 0
    const misses: string[] = []

    for (const ing of INGREDIENTS) {
      const icon = rawIcons.get(ing.id)!
      const slot = renderDstSlot(icon.data, icon.width, icon.height, 48, 0.8, 0.86)
      const res = matchSlotPixels(slot, 48, templates)
      if (!res.nonCookableName && res.passesStrictGate && res.best?.id === ing.id) {
        top1++
        top3++
      } else if (res.alternatives.slice(0, 3).some((a) => a.id === ing.id)) {
        top3++
        misses.push(
          `${ing.id} -> ${res.nonCookableName ?? res.best?.id}(${res.best?.confidence}, gate=${res.passesStrictGate})`,
        )
      } else {
        misses.push(`${ing.id} -> ${res.nonCookableName ?? res.best?.id}(${res.best?.confidence}) [not in top3]`)
      }
    }

    expect(top1, `漏认清单: ${misses.join(', ')}`).toBeGreaterThanOrEqual(60)
    expect(top3).toBeGreaterThanOrEqual(62)
  })

  it('缩放、对角偏移和顶部数量遮挡同时出现时仍能通过严格门控', () => {
    const misses: string[] = []
    const box = { x0: 0.3, y0: 0, x1: 0.7, y1: 0.32 }
    for (const ing of INGREDIENTS) {
      const icon = rawIcons.get(ing.id)!
      const slot = renderDstSlot(icon.data, icon.width, icon.height, 48, 0.85, 0.79, 2)
      const result = matchSlotPixels(slot, 48, templates, [box])
      if (result.best?.id !== ing.id || !result.passesStrictGate) misses.push(ing.id)
    }
    expect(misses, misses.join(', ')).toHaveLength(0)
  })

  it('支持透明单图直接识别、不把空槽误判为食材，并在黄/红不新鲜底色下仍保持高识别率', () => {
    // 1. 透明背景单图（如 dragonfruit.png 直接粘贴）
    const dragon = rawIcons.get('dragonfruit')!
    const dragonWork = resizeRgba(dragon.data, dragon.width, dragon.height, 48, 48)
    const dragonRes = matchSlotPixels(dragonWork, 48, templates)
    expect(dragonRes.best?.id).toBe('dragonfruit')
    expect(dragonRes.best?.confidence).toBeGreaterThan(0.8)

    // 2. 纯灰褐空槽应被判定为空，不输出误识别食材
    const emptySlot = new Uint8ClampedArray(48 * 48 * 4)
    for (let i = 0; i < 48 * 48; i++) {
      emptySlot[i * 4] = 66
      emptySlot[i * 4 + 1] = 55
      emptySlot[i * 4 + 2] = 44
      emptySlot[i * 4 + 3] = 255
    }
    const emptyRes = matchSlotPixels(emptySlot, 48, templates)
    expect(emptyRes.isEmpty).toBe(true)

    // 3. 黄/红不新鲜底色下抽测代表性食材（含绿色玉米、紫色怪物肉、红辣椒、大肉、番茄）
    const testBg = (bgR: number, bgG: number, bgB: number, id: string) => {
      const icon = rawIcons.get(id)!
      const out = new Uint8ClampedArray(48 * 48 * 4)
      for (let i = 0; i < 48 * 48; i++) {
        out[i * 4] = bgR
        out[i * 4 + 1] = bgG
        out[i * 4 + 2] = bgB
        out[i * 4 + 3] = 255
      }
      const scaled = resizeRgba(icon.data, icon.width, icon.height, 42, 42)
      for (let y = 0; y < 42; y++) {
        for (let x = 0; x < 42; x++) {
          const sOff = (y * 42 + x) * 4
          const dOff = ((y + 3) * 48 + (x + 3)) * 4
          const a = scaled[sOff + 3] / 255
          out[dOff] = Math.round(scaled[sOff] * a + out[dOff] * (1 - a))
          out[dOff + 1] = Math.round(scaled[sOff + 1] * a + out[dOff + 1] * (1 - a))
          out[dOff + 2] = Math.round(scaled[sOff + 2] * a + out[dOff + 2] * (1 - a))
        }
      }
      return matchSlotPixels(out, 48, templates).best?.id
    }

    // 黄色不新鲜底板
    expect(testBg(168, 138, 52, 'corn')).toBe('corn')
    expect(testBg(168, 138, 52, 'monstermeat')).toBe('monstermeat')
    expect(testBg(168, 138, 52, 'meat')).toBe('meat')
    // 红色临期底板
    expect(testBg(164, 58, 46, 'bird_egg')).toBe('bird_egg')
    expect(testBg(164, 58, 46, 'tomato')).toBe('tomato')
    expect(testBg(164, 58, 46, 'green_cap')).toBe('green_cap')
  })

  it('全部 50 种常见武器/工具/护甲/材料、代表性成品料理均自动排除，且未收录武器道具也会被严格多维门控拦截', () => {
    const renderDarkSlot = (icon: { width: number; height: number; data: Uint8ClampedArray }) => {
      const out = new Uint8ClampedArray(48 * 48 * 4)
      for (let i = 0; i < 48 * 48; i++) {
        // 饥荒非易腐装备/工具槽的暗褐灰底色
        out[i * 4] = 74
        out[i * 4 + 1] = 62
        out[i * 4 + 2] = 50
        out[i * 4 + 3] = 255
      }
      const scaled = resizeRgba(icon.data, icon.width, icon.height, 42, 42)
      for (let y = 0; y < 42; y++) {
        for (let x = 0; x < 42; x++) {
          const sOff = (y * 42 + x) * 4
          const dOff = ((y + 3) * 48 + (x + 3)) * 4
          const a = scaled[sOff + 3] / 255
          out[dOff] = Math.round(scaled[sOff] * a + out[dOff] * (1 - a))
          out[dOff + 1] = Math.round(scaled[sOff + 1] * a + out[dOff + 1] * (1 - a))
          out[dOff + 2] = Math.round(scaled[sOff + 2] * a + out[dOff + 2] * (1 - a))
        }
      }
      return out
    }

    // 1. 全量 50 种常见武器、工具、护甲、基础材料、冰箱杂物 100% 自动排除（绝不误入库）
    const leakedKnown: string[] = []
    for (const item of NON_COOKABLE_ITEMS) {
      const icon = rawIcons.get(`noncook_${item.id}`)!
      const slot =
        item.category === 'fridge'
          ? renderDstSlot(icon.data, icon.width, icon.height, 48, 0.85, 0.86)
          : renderDarkSlot(icon)
      const res = matchSlotPixels(slot, 48, templates)
      const wouldImport = !res.isEmpty && !res.nonCookableName && res.passesStrictGate
      if (wouldImport) {
        leakedKnown.push(`${item.nameZh} -> ${res.best?.id}(${res.best?.confidence})`)
      }
    }
    expect(leakedKnown, `误入库的已知非入锅物品: ${leakedKnown.join(', ')}`).toHaveLength(0)

    // 2. 冰箱里存放的成品料理（不可再入锅）100% 识别为「成品料理·xxx」并跳过
    for (const recipeId of ['meatballs', 'perogies', 'baconeggs', 'dragonpie', 'honeyham']) {
      const icon = rawIcons.get(`noncook_recipe_${recipeId}`)!
      const slot = renderDstSlot(icon.data, icon.width, icon.height, 48, 0.9, 0.86)
      const res = matchSlotPixels(slot, 48, templates)
      expect(res.nonCookableName).toMatch(/^成品料理·/)
      expect(res.passesStrictGate).toBe(false)
    }

    // 3. 盲测未收录武器/道具（故意移除所有负样本模板，仅保留 63 种食材），验证严格多维门控拦截率 >= 95%
    const cookableOnlyTemplates = templates.filter((t) => !t.nonCookableName)
    const leakedUnseen: string[] = []
    for (const item of NON_COOKABLE_ITEMS) {
      const icon = rawIcons.get(`noncook_${item.id}`)!
      const slot = renderDarkSlot(icon)
      const res = matchSlotPixels(slot, 48, cookableOnlyTemplates)
      if (!res.isEmpty && res.passesStrictGate) {
        leakedUnseen.push(`${item.nameZh} -> ${res.best?.id}(${res.best?.confidence})`)
      }
    }
    expect(
      leakedUnseen.length,
      `未收录盲测误报清单: ${leakedUnseen.join(', ')}`,
    ).toBeLessThanOrEqual(2)
  })
})


describe('AI 识图开关', () => {
  it('关闭 AI 后即使保留密钥也不得请求接口', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    try {
      await expect(recognizeImageWithVisionApi('data:image/png;base64,', {
        ...DEFAULT_VISION_CONFIG,
        apiKey: 'fake-test-key',
      })).rejects.toThrow('AI 视觉识图未启用')
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      fetchSpy.mockRestore()
    }
  })

  it('已取消的 AI 识图不会开始请求', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    try {
      await expect(recognizeImageWithVisionApi('data:image/png;base64,', {
        ...DEFAULT_VISION_CONFIG,
        enabled: true,
        apiKey: 'fake-test-key',
      }, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      fetchSpy.mockRestore()
    }
  })
})


describe('跨标签页 AI 配置同步', () => {
  it('仅响应视觉配置变更或本地存储被清空，并可解除监听', () => {
    const events = new EventTarget()
    const config = { ...DEFAULT_VISION_CONFIG, enabled: true, apiKey: 'fake-test-key' }
    const storage = { getItem: vi.fn((): string | null => JSON.stringify(config)) }
    const onChange = vi.fn()
    vi.stubGlobal('window', events)
    vi.stubGlobal('localStorage', storage)
    const unsubscribe = subscribeVisionConfig(onChange)
    const change = (key: string | null, storageArea: unknown = storage) =>
      events.dispatchEvent(Object.assign(new Event('storage'), { key, storageArea }))
    try {
      change('dst-cookbook-pantry-v1')
      change('dst-cookbook-favorites-v1')
      change(VISION_CONFIG_STORAGE_KEY, {})
      expect(onChange).not.toHaveBeenCalled()

      config.enabled = false
      change(VISION_CONFIG_STORAGE_KEY)
      expect(onChange).toHaveBeenLastCalledWith({ ...config })

      storage.getItem.mockReturnValueOnce(null)
      change(null)
      expect(onChange).toHaveBeenLastCalledWith(DEFAULT_VISION_CONFIG)
      expect(onChange).toHaveBeenCalledTimes(2)
      unsubscribe()
      change(VISION_CONFIG_STORAGE_KEY)
      expect(onChange).toHaveBeenCalledTimes(2)
    } finally {
      unsubscribe()
      vi.unstubAllGlobals()
    }
  })
})
