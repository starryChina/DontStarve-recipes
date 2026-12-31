import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  Cpu,
  EyeOff,
  Loader2,
  Minus,
  Move,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { INGREDIENT_MAP } from '../data/ingredients'
import {
  recognizeImageLocally,
  recognizeImageWithVisionApi,
  recognizeSingleSlotLocally,
  type GridSpec,
} from '../engine/imageRecognizer'
import { searchIngredients } from '../engine/searchEngine'
import type {
  PantryMap,
  RecognizedIngredientItem,
  RecognizedSlotResult,
  SlotRect,
  VisionApiConfig,
} from '../types/cookbook'
import { GameIcon } from './GameIcon'

interface ImageImportModalProps {
  imageUrl: string | null
  visionConfig: VisionApiConfig
  pauseAi: boolean
  onResumeAi: () => void
  onClose: () => void
  onOpenVisionSettings: () => void
  onConfirmImport: (items: PantryMap, mode: 'append' | 'replace') => void
}

const GRID_PRESETS: Array<{ id: GridSpec['mode']; label: string }> = [
  { id: 'auto', label: '自动切格' },
  { id: 'single', label: '单图 1×1' },
  { id: 'icebox', label: '冰箱 3×3' },
  { id: 'backpack', label: '背包 2×4' },
  { id: 'strip', label: '横排物品栏' },
  { id: 'custom', label: '自定义' },
]

const DEFAULT_GRID_SPEC: GridSpec = {
  mode: 'auto',
  cols: 3,
  rows: 3,
  autoAlign: true,
  margin: 0,
  gap: 0,
  offsetX: 0,
  offsetY: 0,
}

type DragAction = 'move' | 'nw' | 'ne' | 'sw' | 'se'

interface DragState {
  slotId: string
  action: DragAction
  startClientX: number
  startClientY: number
  originRect: SlotRect
  currentRect: SlotRect
  containerW: number
  containerH: number
  moved: boolean
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function isRectModified(a: SlotRect, b?: SlotRect): boolean {
  if (!b) return false
  return (
    Math.abs(a.x - b.x) > 0.003 ||
    Math.abs(a.y - b.y) > 0.003 ||
    Math.abs(a.w - b.w) > 0.003 ||
    Math.abs(a.h - b.h) > 0.003
  )
}

export function ImageImportModal({
  imageUrl,
  visionConfig,
  pauseAi,
  onResumeAi,
  onClose,
  onOpenVisionSettings,
  onConfirmImport,
}: ImageImportModalProps) {
  const canUseAi = Boolean(visionConfig.enabled && visionConfig.apiKey.trim())
  const [selectedEngine, setEngine] = useState<'local' | 'ai'>('ai')
  const engine = canUseAi && !pauseAi ? selectedEngine : 'local'
  const [gridSpec, setGridSpec] = useState<GridSpec>(DEFAULT_GRID_SPEC)
  const [detectedGrid, setDetectedGrid] = useState<{ cols: number; rows: number }>({
    cols: 3,
    rows: 3,
  })

  // 本地模式：按格子保留完整状态（包括已识别与空格/漏认格）
  const [slots, setSlots] = useState<RecognizedSlotResult[]>([])
  const [initialSlotRects, setInitialSlotRects] = useState<Record<string, SlotRect>>({})
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null)
  const [slotFilter, setSlotFilter] = useState<'active' | 'all'>('active')
  const [showGlobalTune, setShowGlobalTune] = useState(false)
  const [cellSearchQuery, setCellSearchQuery] = useState('')
  const [recheckingSlotId, setRecheckingSlotId] = useState<string | null>(null)

  // AI 模式结果 & 通用额外手动补录列表
  const [aiItems, setAiItems] = useState<RecognizedIngredientItem[]>([])
  const [manualItems, setManualItems] = useState<RecognizedIngredientItem[]>([])
  const [manualQuery, setManualQuery] = useState('')

  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const recognitionAbortRef = useRef<AbortController | null>(null)
  const overlayRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const [draggingSlotId, setDraggingSlotId] = useState<string | null>(null)

  // 每次粘贴新截图时恢复默认切格与清空上次补录
  useEffect(() => {
    if (!imageUrl) return
    setGridSpec(DEFAULT_GRID_SPEC)
    setManualItems([])
    setCellSearchQuery('')
    setManualQuery('')
    setSlotFilter('active')
  }, [imageUrl])

  const runRecognition = useCallback(async () => {
    if (!imageUrl) return
    recognitionAbortRef.current?.abort()
    const controller = new AbortController()
    recognitionAbortRef.current = controller
    setLoading(true)
    setErrorMsg(null)
    try {
      if (engine === 'ai') {
        const res = await recognizeImageWithVisionApi(imageUrl, visionConfig, controller.signal)
        if (controller.signal.aborted) return
        setAiItems(res)
        if (res.length === 0) {
          setErrorMsg(
            'AI 未在这张图中发现可入锅食材。可尝试裁切聚焦到冰箱/物品栏区域，或切回本地离线识图。',
          )
        }
      } else {
        const res = await recognizeImageLocally(imageUrl, gridSpec)
        if (controller.signal.aborted) return
        setDetectedGrid(res.detectedGrid)
        setSlots(res.slots)
        const rectMap: Record<string, SlotRect> = {}
        for (const s of res.slots) rectMap[s.slot.id] = s.slot
        setInitialSlotRects(rectMap)

        const firstActive = res.slots.find((s) => !s.ignored)
        setSelectedSlotId(firstActive?.slot.id ?? res.slots[0]?.slot.id ?? null)

        if (res.items.length === 0) {
          setSlotFilter('all')
          setErrorMsg(
            '本地切格未匹配到高置信度食材。可切换格子布局、点击左图任意格子微调裁切框或直接手动指定食材。',
          )
        }
      }
    } catch (err) {
      if (controller.signal.aborted) return
      setErrorMsg(
        err instanceof Error
          ? err.message
          : '识图过程发生异常，请重试或手动补录食材。',
      )
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [imageUrl, engine, gridSpec, visionConfig])

  useEffect(() => {
    if (!imageUrl) return
    void runRecognition()
    return () => recognitionAbortRef.current?.abort()
  }, [imageUrl, runRecognition])

  const recheckSingleSlot = useCallback(
    async (rect: SlotRect) => {
      if (!imageUrl) return
      setRecheckingSlotId(rect.id)
      try {
        const updated = await recognizeSingleSlotLocally(
          imageUrl,
          rect,
          Math.max(1, detectedGrid.cols * detectedGrid.rows),
        )
        setSlots((prev) =>
          prev.map((s) => (s.slot.id === rect.id ? updated : s)),
        )
      } finally {
        setRecheckingSlotId((cur) => (cur === rect.id ? null : cur))
      }
    },
    [imageUrl, detectedGrid],
  )

  const selectedSlot = useMemo(
    () => slots.find((s) => s.slot.id === selectedSlotId) ?? null,
    [slots, selectedSlotId],
  )

  const activeSlots = useMemo(
    () => slots.filter((s) => !s.ignored && s.id && INGREDIENT_MAP[s.id]),
    [slots],
  )

  const visibleSlots = useMemo(
    () => (slotFilter === 'all' ? slots : activeSlots),
    [slotFilter, slots, activeSlots],
  )

  const mergedPantry = useMemo(() => {
    const map: PantryMap = {}
    if (engine === 'local') {
      for (const s of slots) {
        if (!s.ignored && s.id && s.count > 0 && INGREDIENT_MAP[s.id]) {
          map[s.id] = (map[s.id] ?? 0) + s.count
        }
      }
    } else {
      for (const item of aiItems) {
        if (item.count > 0 && INGREDIENT_MAP[item.id]) {
          map[item.id] = (map[item.id] ?? 0) + item.count
        }
      }
    }
    for (const item of manualItems) {
      if (item.count > 0 && INGREDIENT_MAP[item.id]) {
        map[item.id] = (map[item.id] ?? 0) + item.count
      }
    }
    return map
  }, [engine, slots, aiItems, manualItems])

  const totalRecognizedCount = useMemo(
    () => Object.values(mergedPantry).reduce((s, n) => s + n, 0),
    [mergedPantry],
  )

  const handleConfirm = useCallback(
    (mode: 'append' | 'replace') => {
      if (Object.keys(mergedPantry).length === 0) return
      onConfirmImport(mergedPantry, mode)
    },
    [mergedPantry, onConfirmImport],
  )

  useEffect(() => {
    if (!imageUrl) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      } else if (
        e.key === 'Enter' &&
        !loading &&
        Object.keys(mergedPantry).length > 0 &&
        !(e.target instanceof HTMLInputElement)
      ) {
        e.preventDefault()
        handleConfirm('append')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [imageUrl, loading, mergedPantry, onClose, handleConfirm])

  const cellSearchCandidates = useMemo(() => {
    if (!cellSearchQuery.trim()) return []
    return searchIngredients(cellSearchQuery).slice(0, 6)
  }, [cellSearchQuery])

  const manualCandidates = useMemo(() => {
    if (!manualQuery.trim()) return []
    return searchIngredients(manualQuery).slice(0, 6)
  }, [manualQuery])

  // 单格拖拽移动与四角缩放事件处理
  const startSlotDrag = (
    e: React.PointerEvent<HTMLElement>,
    slot: SlotRect,
    action: DragAction,
  ) => {
    e.stopPropagation()
    e.preventDefault()
    const box = overlayRef.current?.getBoundingClientRect()
    if (!box || box.width < 10 || box.height < 10) return

    setSelectedSlotId(slot.id)
    setCellSearchQuery('')

    dragRef.current = {
      slotId: slot.id,
      action,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originRect: { ...slot },
      currentRect: { ...slot },
      containerW: box.width,
      containerH: box.height,
      moved: false,
    }
    setDraggingSlotId(slot.id)
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // 忽略合成事件或不支持 pointer capture 的设备
    }
  }

  const moveSlotDrag = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag) return
    e.stopPropagation()

    const dxPx = e.clientX - drag.startClientX
    const dyPx = e.clientY - drag.startClientY
    if (!drag.moved && Math.hypot(dxPx, dyPx) < 3) return
    drag.moved = true

    const dx = dxPx / drag.containerW
    const dy = dyPx / drag.containerH
    const o = drag.originRect
    const minSize = 0.045

    let nx = o.x
    let ny = o.y
    let nw = o.w
    let nh = o.h

    if (drag.action === 'move') {
      nx = clamp(o.x + dx, 0, 1 - o.w)
      ny = clamp(o.y + dy, 0, 1 - o.h)
    } else {
      let left = o.x
      let top = o.y
      let right = o.x + o.w
      let bottom = o.y + o.h

      if (drag.action === 'nw' || drag.action === 'sw') {
        left = clamp(o.x + dx, 0, right - minSize)
      }
      if (drag.action === 'ne' || drag.action === 'se') {
        right = clamp(o.x + o.w + dx, left + minSize, 1)
      }
      if (drag.action === 'nw' || drag.action === 'ne') {
        top = clamp(o.y + dy, 0, bottom - minSize)
      }
      if (drag.action === 'sw' || drag.action === 'se') {
        bottom = clamp(o.y + o.h + dy, top + minSize, 1)
      }
      nx = left
      ny = top
      nw = right - left
      nh = bottom - top
    }

    const updatedRect: SlotRect = { ...o, x: nx, y: ny, w: nw, h: nh }
    drag.currentRect = updatedRect

    setSlots((prev) =>
      prev.map((s) => (s.slot.id === drag.slotId ? { ...s, slot: updatedRect } : s)),
    )
  }

  const endSlotDrag = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current
    if (!drag) return
    e.stopPropagation()
    dragRef.current = null
    setDraggingSlotId(null)
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        // 忽略已释放的 pointer
      }
    }
    if (drag.moved) {
      void recheckSingleSlot(drag.currentRect)
    }
  }

  if (!imageUrl) return null

  const updateSlotIngredient = (slotId: string, newId: string) => {
    setSlots((prev) =>
      prev.map((s) =>
        s.slot.id === slotId
          ? {
              ...s,
              id: newId,
              ignored: false,
              confidence: s.alternatives.find((a) => a.id === newId)?.confidence ?? 1,
            }
          : s,
      ),
    )
    setCellSearchQuery('')
  }

  const updateSlotCount = (slotId: string, nextCount: number) => {
    if (nextCount <= 0) {
      setSlots((prev) =>
        prev.map((s) => (s.slot.id === slotId ? { ...s, ignored: true } : s)),
      )
      return
    }
    setSlots((prev) =>
      prev.map((s) =>
        s.slot.id === slotId
          ? { ...s, count: Math.min(999, nextCount), ignored: false }
          : s,
      ),
    )
  }

  const toggleSlotIgnored = (slotId: string) => {
    setSlots((prev) =>
      prev.map((s) => {
        if (s.slot.id !== slotId) return s
        if (s.ignored) {
          const fallbackId = s.id ?? s.alternatives[0]?.id ?? null
          return { ...s, id: fallbackId, ignored: fallbackId === null }
        }
        return { ...s, ignored: true }
      }),
    )
  }

  const resetSingleSlotRect = (slotId: string) => {
    const orig = initialSlotRects[slotId]
    if (!orig) return
    void recheckSingleSlot(orig)
  }

  const updateAiItemCount = (key: string, nextCount: number) => {
    if (nextCount <= 0) {
      setAiItems((prev) => prev.filter((it) => it.key !== key))
      return
    }
    setAiItems((prev) =>
      prev.map((it) => (it.key === key ? { ...it, count: nextCount } : it)),
    )
  }

  const updateManualItemCount = (key: string, nextCount: number) => {
    if (nextCount <= 0) {
      setManualItems((prev) => prev.filter((it) => it.key !== key))
      return
    }
    setManualItems((prev) =>
      prev.map((it) => (it.key === key ? { ...it, count: nextCount } : it)),
    )
  }

  const addManualIngredient = (id: string) => {
    setManualItems((prev) => [
      ...prev,
      {
        key: `manual-${Date.now()}-${id}`,
        id,
        count: 1,
        confidence: 1,
        slotLabel: '手动补录',
      },
    ])
    setManualQuery('')
  }

  const hasGlobalTuneOffset =
    (gridSpec.margin ?? 0) > 0 ||
    (gridSpec.gap ?? 0) > 0 ||
    (gridSpec.offsetX ?? 0) !== 0 ||
    (gridSpec.offsetY ?? 0) !== 0

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="image-import-title"
    >
      <div
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-[12px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '2px solid var(--border-strong)',
          boxShadow: 'var(--shadow-floating)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 头部 */}
        <div
          className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-5 py-3.5"
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div>
            <h2 id="image-import-title" className="font-display text-lg font-bold">
              截图识图导入冰箱
            </h2>
            <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
              自动贴合饥荒暗色格框并识别右下角/顶部堆叠数字；点击任意格子可单独拖拽框线或改选食材
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* 识别引擎切换 */}
            <div
              className="inline-flex rounded-[7px] p-0.5 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--bg-inset)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <button
                type="button"
                onClick={() => setEngine('local')}
                className="inline-flex items-center gap-1 rounded-[5px] px-2.5 py-1 transition-colors cursor-pointer"
                style={
                  engine === 'local'
                    ? { backgroundColor: 'var(--accent-teal)', color: '#ffffff' }
                    : { color: 'var(--ink-secondary)' }
                }
              >
                <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                <span>本地离线</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!canUseAi) {
                    onOpenVisionSettings()
                  } else if (engine !== 'ai') {
                    setEngine('ai')
                    onResumeAi()
                  }
                }}
                className="inline-flex items-center gap-1 rounded-[5px] px-2.5 py-1 transition-colors cursor-pointer"
                style={
                  engine === 'ai'
                    ? { backgroundColor: 'var(--accent-ember)', color: '#ffffff' }
                    : { color: 'var(--ink-secondary)' }
                }
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{canUseAi ? 'AI 视觉' : '配置 AI 视觉'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenVisionSettings}
              aria-label="打开识图 API 设置"
              title="配置可选 AI 视觉接口"
              className="rounded-[7px] p-1.5 transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-inset)',
                color: 'var(--ink-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <Settings2 className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="关闭识图预览"
              className="rounded-[7px] p-1.5 transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-inset)',
                color: 'var(--ink-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 主体左右双栏 */}
        <div className="grid flex-1 min-h-0 grid-cols-1 md:grid-cols-12 overflow-y-auto dst-scroll-contain">
          {/* 左侧：可交互按格调整的截图预览 + 切格控制 */}
          <div
            className="md:col-span-5 p-4 space-y-3"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderRight: '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-center rounded-[8px] border border-[var(--border-strong)] bg-black/30 p-2 select-none">
              <div
                ref={overlayRef}
                className="relative inline-block max-w-full overflow-hidden rounded-[4px] touch-none"
              >
                <img
                  src={imageUrl}
                  alt="已粘贴的饥荒物品栏或冰箱截图"
                  draggable={false}
                  className="block max-h-60 lg:max-h-[300px] max-w-full w-auto h-auto object-contain select-none"
                />

                {/* 本地模式：每个格子独立渲染，支持点击选中、拖拽移动、四角缩放 */}
                {engine === 'local' &&
                  slots.map((s) => {
                    const isSelected = s.slot.id === selectedSlotId
                    const isDragging = s.slot.id === draggingSlotId
                    const ing = s.id ? INGREDIENT_MAP[s.id] : null
                    const isActive = !s.ignored && Boolean(ing)
                    const labelTitle = isActive && ing
                      ? `${s.slotLabel}：${ing.nameZh} ×${s.count}（${Math.round(s.confidence * 100)}%）`
                      : s.nonCookableName
                        ? `${s.slotLabel}：非入锅物品「${s.nonCookableName}」（已自动跳过）`
                        : `${s.slotLabel}：未识别/已忽略（点击可调整或手动指定）`

                    return (
                      <div
                        key={s.slot.id}
                        role="button"
                        tabIndex={0}
                        title={labelTitle}
                        aria-label={labelTitle}
                        onPointerDown={(e) => startSlotDrag(e, s.slot, 'move')}
                        onPointerMove={moveSlotDrag}
                        onPointerUp={endSlotDrag}
                        onPointerCancel={endSlotDrag}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setSelectedSlotId(s.slot.id)
                          }
                        }}
                        className="absolute transition-[box-shadow] focus:outline-none"
                        style={{
                          left: `${s.slot.x * 100}%`,
                          top: `${s.slot.y * 100}%`,
                          width: `${s.slot.w * 100}%`,
                          height: `${s.slot.h * 100}%`,
                          zIndex: isSelected ? 20 : 10,
                          cursor: isSelected ? (isDragging ? 'grabbing' : 'grab') : 'pointer',
                          border: isSelected
                            ? '2px solid var(--accent-ember)'
                            : isActive
                              ? '1.5px solid rgba(78, 186, 174, 0.9)'
                              : '1px dashed rgba(255, 255, 255, 0.45)',
                          backgroundColor: isSelected
                            ? 'rgba(232, 111, 52, 0.16)'
                            : isActive
                              ? 'transparent'
                              : 'rgba(0, 0, 0, 0.24)',
                          boxShadow: isSelected
                            ? '0 0 0 1px rgba(0,0,0,0.65), inset 0 0 0 1px rgba(255,255,255,0.35)'
                            : undefined,
                        }}
                      >
                        {/* 左上角小序号/状态标 */}
                        <span
                          className="pointer-events-none absolute left-0.5 top-0.5 rounded px-1 text-[9px] font-bold leading-tight tabular-nums"
                          style={{
                            backgroundColor: isSelected
                              ? 'var(--accent-ember)'
                              : isActive
                                ? 'rgba(20, 62, 58, 0.82)'
                                : 'rgba(20, 20, 20, 0.72)',
                            color: '#ffffff',
                          }}
                        >
                          {s.slot.row + 1}-{s.slot.col + 1}
                        </span>

                        {/* 选中格子四角缩放手柄 */}
                        {isSelected &&
                          (
                            [
                              { pos: 'nw', cls: '-left-1 -top-1 cursor-nwse-resize' },
                              { pos: 'ne', cls: '-right-1 -top-1 cursor-nesw-resize' },
                              { pos: 'sw', cls: '-left-1 -bottom-1 cursor-nesw-resize' },
                              { pos: 'se', cls: '-right-1 -bottom-1 cursor-nwse-resize' },
                            ] as Array<{ pos: DragAction; cls: string }>
                          ).map((handle) => (
                            <span
                              key={handle.pos}
                              onPointerDown={(e) => startSlotDrag(e, s.slot, handle.pos)}
                              onPointerMove={moveSlotDrag}
                              onPointerUp={endSlotDrag}
                              onPointerCancel={endSlotDrag}
                              className={`absolute h-2.5 w-2.5 rounded-[2px] border border-white ${handle.cls}`}
                              style={{ backgroundColor: 'var(--accent-ember)' }}
                            />
                          ))}
                      </div>
                    )
                  })}
              </div>
            </div>

            {engine === 'local' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    格子布局（当前 {detectedGrid.cols} 列 × {detectedGrid.rows} 行）
                  </span>
                  <button
                    type="button"
                    onClick={() => void runRecognition()}
                    className="inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer"
                    style={{ color: 'var(--accent-teal-text)' }}
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    <span>全部重识</span>
                  </button>
                </div>

                {/* 预设切格按钮 */}
                <div className="flex flex-wrap gap-1.5">
                  {GRID_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setGridSpec((prev) => ({
                          ...prev,
                          mode: preset.id,
                          cols: preset.id === 'custom' ? detectedGrid.cols : prev.cols,
                          rows: preset.id === 'custom' ? detectedGrid.rows : prev.rows,
                        }))
                      }
                      className="rounded-[6px] px-2 py-1 text-xs font-medium transition-colors cursor-pointer"
                      style={
                        gridSpec.mode === preset.id
                          ? {
                              backgroundColor: 'var(--accent-teal)',
                              color: '#ffffff',
                            }
                          : {
                              backgroundColor: 'var(--bg-surface)',
                              color: 'var(--ink-secondary)',
                              border: '1px solid var(--border-subtle)',
                            }
                      }
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {/* 自定义行列输入 */}
                {gridSpec.mode === 'custom' && (
                  <div className="flex items-center gap-3 text-xs pt-0.5">
                    <label className="inline-flex items-center gap-1.5">
                      <span>列数</span>
                      <input
                        type="number"
                        min={1}
                        max={16}
                        value={gridSpec.cols}
                        onChange={(e) =>
                          setGridSpec((prev) => ({
                            ...prev,
                            cols: Math.max(1, Math.min(16, Number(e.target.value) || 1)),
                          }))
                        }
                        className="w-14 rounded px-2 py-1 text-center tabular-nums"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-strong)',
                        }}
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <span>行数</span>
                      <input
                        type="number"
                        min={1}
                        max={8}
                        value={gridSpec.rows}
                        onChange={(e) =>
                          setGridSpec((prev) => ({
                            ...prev,
                            rows: Math.max(1, Math.min(8, Number(e.target.value) || 1)),
                          }))
                        }
                        className="w-14 rounded px-2 py-1 text-center tabular-nums"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-strong)',
                        }}
                      />
                    </label>
                  </div>
                )}

                {/* 自动贴合暗边框 + 全局微调展开 */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={gridSpec.autoAlign !== false}
                      onChange={(e) =>
                        setGridSpec((prev) => ({
                          ...prev,
                          autoAlign: e.target.checked,
                          ...(e.target.checked
                            ? { margin: 0, gap: 0, offsetX: 0, offsetY: 0 }
                            : {}),
                        }))
                      }
                      className="accent-[var(--accent-teal)]"
                    />
                    <span style={{ color: 'var(--ink-secondary)' }}>自动贴合暗边框</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowGlobalTune((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 font-medium cursor-pointer"
                    style={{
                      backgroundColor: showGlobalTune
                        ? 'var(--bg-surface-2)'
                        : 'var(--bg-surface)',
                      color: 'var(--ink-secondary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                    <span>全局框线微调</span>
                  </button>
                </div>

                {showGlobalTune && (
                  <div
                    className="space-y-2 rounded-[7px] p-2.5 text-[11px]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                      <label className="space-y-0.5">
                        <div className="flex justify-between">
                          <span style={{ color: 'var(--ink-secondary)' }}>外边距</span>
                          <span className="tabular-nums">
                            {Math.round((gridSpec.margin ?? 0) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={15}
                          step={1}
                          value={Math.round((gridSpec.margin ?? 0) * 100)}
                          onChange={(e) =>
                            setGridSpec((prev) => ({
                              ...prev,
                              autoAlign: false,
                              margin: Number(e.target.value) / 100,
                            }))
                          }
                          className="w-full accent-[var(--accent-teal)]"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <div className="flex justify-between">
                          <span style={{ color: 'var(--ink-secondary)' }}>格间距</span>
                          <span className="tabular-nums">
                            {Math.round((gridSpec.gap ?? 0) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={24}
                          step={1}
                          value={Math.round((gridSpec.gap ?? 0) * 100)}
                          onChange={(e) =>
                            setGridSpec((prev) => ({
                              ...prev,
                              autoAlign: false,
                              gap: Number(e.target.value) / 100,
                            }))
                          }
                          className="w-full accent-[var(--accent-teal)]"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <div className="flex justify-between">
                          <span style={{ color: 'var(--ink-secondary)' }}>水平偏移</span>
                          <span className="tabular-nums">
                            {Math.round((gridSpec.offsetX ?? 0) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-8}
                          max={8}
                          step={1}
                          value={Math.round((gridSpec.offsetX ?? 0) * 100)}
                          onChange={(e) =>
                            setGridSpec((prev) => ({
                              ...prev,
                              autoAlign: false,
                              offsetX: Number(e.target.value) / 100,
                            }))
                          }
                          className="w-full accent-[var(--accent-teal)]"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <div className="flex justify-between">
                          <span style={{ color: 'var(--ink-secondary)' }}>垂直偏移</span>
                          <span className="tabular-nums">
                            {Math.round((gridSpec.offsetY ?? 0) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-8}
                          max={8}
                          step={1}
                          value={Math.round((gridSpec.offsetY ?? 0) * 100)}
                          onChange={(e) =>
                            setGridSpec((prev) => ({
                              ...prev,
                              autoAlign: false,
                              offsetY: Number(e.target.value) / 100,
                            }))
                          }
                          className="w-full accent-[var(--accent-teal)]"
                        />
                      </label>
                    </div>

                    {hasGlobalTuneOffset && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setGridSpec((prev) => ({
                              ...prev,
                              autoAlign: true,
                              margin: 0,
                              gap: 0,
                              offsetX: 0,
                              offsetY: 0,
                            }))
                          }
                          className="inline-flex items-center gap-1 font-medium hover:underline cursor-pointer"
                          style={{ color: 'var(--accent-teal-text)' }}
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          <span>恢复自动贴合</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <p className="flex items-start gap-1.5 text-[11px] leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                  <Move className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    点击截图上任意格子即可选中，拖动橙色框体可平移、拖动四角可缩放该格裁剪区域，松手自动重识该格。
                  </span>
                </p>
              </div>
            )}
          </div>

          {/* 右侧：当前选中格子精调面板 + 识别结果列表 */}
          <div className="md:col-span-7 p-4 flex flex-col justify-between gap-3">
            <div className="space-y-3">
              {loading ? (
                <div
                  className="flex items-center justify-center gap-2 rounded-[8px] py-12 text-sm"
                  style={{
                    backgroundColor: 'var(--bg-inset)',
                    color: 'var(--ink-secondary)',
                  }}
                >
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>
                    {engine === 'ai'
                      ? '正在通过视觉模型识别截图中的食材与堆叠数量…'
                      : '正在贴合格子边界并比对 63 张官方食材贴图…'}
                  </span>
                </div>
              ) : (
                <>
                  {errorMsg && (
                    <div
                      className="flex items-start gap-2 rounded-[8px] p-3 text-xs leading-relaxed"
                      style={{
                        backgroundColor: 'var(--accent-crimson-soft)',
                        border: '1px solid var(--accent-crimson)',
                        color: 'var(--accent-crimson-text)',
                      }}
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  {/* 本地模式：当前选中格子精调卡片 */}
                  {engine === 'local' && selectedSlot && (
                    <div
                      className="rounded-[9px] p-3 space-y-2.5"
                      style={{
                        backgroundColor: 'var(--bg-inset)',
                        border: '1.5px solid var(--accent-ember)',
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="rounded px-1.5 py-0.5 text-[11px] font-bold"
                            style={{
                              backgroundColor: 'var(--accent-ember)',
                              color: '#ffffff',
                            }}
                          >
                            {selectedSlot.slotLabel}
                          </span>
                          {!selectedSlot.ignored && selectedSlot.id && (
                            <span
                              className="rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums"
                              style={{
                                backgroundColor:
                                  selectedSlot.confidence >= 0.65
                                    ? 'var(--accent-moss-soft)'
                                    : 'var(--accent-ember-soft)',
                                color:
                                  selectedSlot.confidence >= 0.65
                                    ? 'var(--accent-moss-text)'
                                    : 'var(--accent-ember-text)',
                              }}
                            >
                              匹配度 {Math.round(selectedSlot.confidence * 100)}%
                            </span>
                          )}
                          {selectedSlot.ignored && (
                            <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                              {selectedSlot.nonCookableName
                                ? `非入锅物品：${selectedSlot.nonCookableName}（已自动跳过）`
                                : '当前未导入（空格/已忽略）'}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => void recheckSingleSlot(selectedSlot.slot)}
                            disabled={recheckingSlotId === selectedSlot.slot.id}
                            className="inline-flex items-center gap-1 rounded-[5px] px-2 py-1 font-medium cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              border: '1px solid var(--border-subtle)',
                              color: 'var(--accent-teal-text)',
                            }}
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${recheckingSlotId === selectedSlot.slot.id ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                            <span>重识此格</span>
                          </button>

                          {isRectModified(
                            selectedSlot.slot,
                            initialSlotRects[selectedSlot.slot.id],
                          ) && (
                            <button
                              type="button"
                              onClick={() => resetSingleSlotRect(selectedSlot.slot.id)}
                              className="inline-flex items-center gap-1 rounded-[5px] px-2 py-1 font-medium cursor-pointer"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                border: '1px solid var(--border-subtle)',
                                color: 'var(--ink-secondary)',
                              }}
                            >
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              <span>复原框线</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => toggleSlotIgnored(selectedSlot.slot.id)}
                            className="inline-flex items-center gap-1 rounded-[5px] px-2 py-1 font-medium cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              border: '1px solid var(--border-subtle)',
                              color: 'var(--ink-secondary)',
                            }}
                          >
                            <EyeOff className="h-3 w-3" aria-hidden="true" />
                            <span>{selectedSlot.ignored ? '启用此格' : '标为空格'}</span>
                          </button>
                        </div>
                      </div>

                      {/* 原图切片 vs 匹配官图 + 数量调整 */}
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          {selectedSlot.previewDataUrl && (
                            <div className="flex flex-col items-center gap-0.5">
                              <img
                                src={selectedSlot.previewDataUrl}
                                alt={`${selectedSlot.slotLabel} 原始裁切`}
                                className="h-11 w-11 rounded-[6px] object-cover"
                                style={{ border: '1px solid var(--border-strong)' }}
                              />
                              <span className="text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                                格内原图
                              </span>
                            </div>
                          )}
                          <span className="text-xs font-bold" style={{ color: 'var(--ink-muted)' }}>
                            →
                          </span>
                          {!selectedSlot.ignored &&
                          selectedSlot.id &&
                          INGREDIENT_MAP[selectedSlot.id] ? (
                            <div className="flex items-center gap-2">
                              <GameIcon
                                src={INGREDIENT_MAP[selectedSlot.id].icon}
                                alt={INGREDIENT_MAP[selectedSlot.id].nameZh}
                                size={40}
                                slot
                                slotClassName="!p-0.5"
                              />
                              <div>
                                <div className="text-sm font-bold">
                                  {INGREDIENT_MAP[selectedSlot.id].nameZh}
                                </div>
                                <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                                  {INGREDIENT_MAP[selectedSlot.id].nameEn}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div
                              className="flex h-11 items-center rounded-[6px] px-3 text-xs"
                              style={{
                                border: '1px dashed var(--border-strong)',
                                color: 'var(--ink-muted)',
                              }}
                            >
                              未指定食材（下方点选或搜索）
                            </div>
                          )}
                        </div>

                        {/* 此格数量步进器 */}
                        {!selectedSlot.ignored && selectedSlot.id && (
                          <div
                            className="inline-flex items-center rounded-[6px]"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              border: '1px solid var(--border-strong)',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                updateSlotCount(selectedSlot.slot.id, selectedSlot.count - 1)
                              }
                              aria-label="减少当前格子数量"
                              className="inline-flex h-7 w-7 items-center justify-center cursor-pointer"
                            >
                              <Minus className="h-3 w-3" aria-hidden="true" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={999}
                              aria-label="当前格子数量"
                              value={selectedSlot.count}
                              onChange={(e) =>
                                updateSlotCount(
                                  selectedSlot.slot.id,
                                  Math.max(1, Number(e.target.value) || 1),
                                )
                              }
                              className="w-12 bg-transparent text-center text-xs font-bold tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateSlotCount(selectedSlot.slot.id, selectedSlot.count + 1)
                              }
                              aria-label="增加当前格子数量"
                              className="inline-flex h-7 w-7 items-center justify-center cursor-pointer"
                            >
                              <Plus className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Top-5 备选一键切换 */}
                      {selectedSlot.alternatives.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                            候选速选：
                          </span>
                          {selectedSlot.alternatives.map((alt) => {
                            const altIng = INGREDIENT_MAP[alt.id]
                            if (!altIng) return null
                            const active = !selectedSlot.ignored && selectedSlot.id === alt.id
                            return (
                              <button
                                key={alt.id}
                                type="button"
                                onClick={() => updateSlotIngredient(selectedSlot.slot.id, alt.id)}
                                className="inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[11px] transition-colors cursor-pointer"
                                style={
                                  active
                                    ? {
                                        backgroundColor: 'var(--accent-teal)',
                                        color: '#ffffff',
                                      }
                                    : {
                                        backgroundColor: 'var(--bg-surface)',
                                        border: '1px solid var(--border-subtle)',
                                        color: 'var(--ink-primary)',
                                      }
                                }
                              >
                                <GameIcon src={altIng.icon} alt={altIng.nameZh} size={14} />
                                <span>{altIng.nameZh}</span>
                                <span className="opacity-75 tabular-nums">
                                  {Math.round(alt.confidence * 100)}%
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      )}

                      {/* 针对当前格子直接搜索替换任意食材 */}
                      <div className="space-y-1">
                        <input
                          type="text"
                          value={cellSearchQuery}
                          onChange={(e) => setCellSearchQuery(e.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={`输入名称/拼音直接指定「${selectedSlot.slotLabel}」食材（如 茄子 / qz / 玉米）…`}
                          className="w-full rounded-[6px] px-2.5 py-1.5 text-xs"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-strong)',
                          }}
                        />
                        {cellSearchCandidates.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {cellSearchCandidates.map((cand) => (
                              <button
                                key={cand.id}
                                type="button"
                                onClick={() =>
                                  updateSlotIngredient(selectedSlot.slot.id, cand.id)
                                }
                                className="inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 text-[11px] font-medium cursor-pointer"
                                style={{
                                  backgroundColor: 'var(--bg-surface-2)',
                                  border: '1px solid var(--border-strong)',
                                }}
                              >
                                <GameIcon src={cand.icon} alt={cand.nameZh} size={15} />
                                <span>设为 {cand.nameZh}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* 本地模式：格子清单（支持切换「已识别」/「全部格子」） */}
                  {engine === 'local' && slots.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <div className="inline-flex rounded-[6px] p-0.5" style={{ backgroundColor: 'var(--bg-inset)' }}>
                          <button
                            type="button"
                            onClick={() => setSlotFilter('active')}
                            className="rounded-[5px] px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
                            style={
                              slotFilter === 'active'
                                ? { backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)' }
                                : { color: 'var(--ink-muted)' }
                            }
                          >
                            已识别 ({activeSlots.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setSlotFilter('all')}
                            className="rounded-[5px] px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
                            style={
                              slotFilter === 'all'
                                ? { backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)' }
                                : { color: 'var(--ink-muted)' }
                            }
                          >
                            全部格子 ({slots.length})
                          </button>
                        </div>
                        <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                          点击任意行联动左图高亮该格
                        </span>
                      </div>

                      <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1 dst-scroll-contain">
                        {visibleSlots.map((s) => {
                          const ing = s.id ? INGREDIENT_MAP[s.id] : null
                          const isSelected = s.slot.id === selectedSlotId
                          const isActive = !s.ignored && Boolean(ing)
                          return (
                            <div
                              key={s.slot.id}
                              onClick={() => {
                                setSelectedSlotId(s.slot.id)
                                setCellSearchQuery('')
                              }}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] px-2.5 py-2 cursor-pointer transition-colors"
                              style={{
                                backgroundColor: isSelected
                                  ? 'var(--bg-surface-2)'
                                  : 'var(--bg-inset)',
                                border: isSelected
                                  ? '1.5px solid var(--accent-ember)'
                                  : '1px solid var(--border-subtle)',
                                opacity: isActive ? 1 : 0.72,
                              }}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {s.previewDataUrl && (
                                  <img
                                    src={s.previewDataUrl}
                                    alt=""
                                    className="h-7 w-7 shrink-0 rounded-[4px] object-cover"
                                    style={{ border: '1px solid var(--border-subtle)' }}
                                  />
                                )}
                                {isActive && ing ? (
                                  <GameIcon
                                    src={ing.icon}
                                    alt={ing.nameZh}
                                    size={28}
                                    slot
                                    slotClassName="!p-0.5"
                                  />
                                ) : (
                                  <div
                                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] text-[10px]"
                                    style={{
                                      border: '1px dashed var(--border-strong)',
                                      color: 'var(--ink-muted)',
                                    }}
                                  >
                                    空
                                  </div>
                                )}

                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs font-bold truncate">
                                      {isActive && ing
                                        ? ing.nameZh
                                        : s.nonCookableName
                                          ? `非入锅：${s.nonCookableName}`
                                          : '未识别 / 空格'}
                                    </span>
                                    <span
                                      className="text-[11px]"
                                      style={{ color: 'var(--ink-muted)' }}
                                    >
                                      {s.slotLabel}
                                    </span>
                                    {isActive && (
                                      <span
                                        className="rounded px-1 text-[10px] font-semibold tabular-nums"
                                        style={{
                                          backgroundColor:
                                            s.confidence >= 0.65
                                              ? 'var(--accent-moss-soft)'
                                              : 'var(--accent-ember-soft)',
                                          color:
                                            s.confidence >= 0.65
                                              ? 'var(--accent-moss-text)'
                                              : 'var(--accent-ember-text)',
                                        }}
                                      >
                                        {Math.round(s.confidence * 100)}%
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div
                                className="flex items-center gap-1.5 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {isActive && ing ? (
                                  <>
                                    <div
                                      className="inline-flex items-center rounded-[6px]"
                                      style={{
                                        backgroundColor: 'var(--bg-surface)',
                                        border: '1px solid var(--border-strong)',
                                      }}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => updateSlotCount(s.slot.id, s.count - 1)}
                                        aria-label={`减少 ${ing.nameZh} 数量`}
                                        className="inline-flex h-6 w-6 items-center justify-center cursor-pointer"
                                      >
                                        <Minus className="h-3 w-3" aria-hidden="true" />
                                      </button>
                                      <input
                                        type="number"
                                        min={1}
                                        max={999}
                                        aria-label={`${ing.nameZh} 识别数量`}
                                        value={s.count}
                                        onChange={(e) =>
                                          updateSlotCount(
                                            s.slot.id,
                                            Math.max(1, Number(e.target.value) || 1),
                                          )
                                        }
                                        className="w-10 bg-transparent text-center text-xs font-bold tabular-nums"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => updateSlotCount(s.slot.id, s.count + 1)}
                                        aria-label={`增加 ${ing.nameZh} 数量`}
                                        className="inline-flex h-6 w-6 items-center justify-center cursor-pointer"
                                      >
                                        <Plus className="h-3 w-3" aria-hidden="true" />
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => updateSlotCount(s.slot.id, 0)}
                                      aria-label={`忽略 ${s.slotLabel}`}
                                      className="rounded-[6px] p-1 transition-colors cursor-pointer"
                                      style={{ color: 'var(--ink-muted)' }}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedSlotId(s.slot.id)
                                      if (s.id || s.alternatives[0]) {
                                        toggleSlotIgnored(s.slot.id)
                                      }
                                    }}
                                    className="rounded-[5px] px-2 py-0.5 text-[11px] font-medium cursor-pointer"
                                    style={{
                                      backgroundColor: 'var(--bg-surface)',
                                      border: '1px solid var(--border-subtle)',
                                      color: 'var(--accent-teal-text)',
                                    }}
                                  >
                                    启用 / 指定
                                  </button>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  {/* AI 模式结果列表 */}
                  {engine === 'ai' && aiItems.length > 0 && (
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1 dst-scroll-contain">
                      {aiItems.map((item) => {
                        const ing = INGREDIENT_MAP[item.id]
                        if (!ing) return null
                        return (
                          <div
                            key={item.key}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] p-2.5"
                            style={{
                              backgroundColor: 'var(--bg-inset)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <GameIcon src={ing.icon} alt={ing.nameZh} size={32} slot slotClassName="!p-0.5" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-sm font-bold truncate">{ing.nameZh}</span>
                                  <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                                    {item.slotLabel}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <div
                                className="inline-flex items-center rounded-[6px]"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  border: '1px solid var(--border-strong)',
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => updateAiItemCount(item.key, item.count - 1)}
                                  aria-label={`减少 ${ing.nameZh} 数量`}
                                  className="inline-flex h-7 w-7 items-center justify-center cursor-pointer"
                                >
                                  <Minus className="h-3 w-3" aria-hidden="true" />
                                </button>
                                <input
                                  type="number"
                                  min={1}
                                  max={999}
                                  aria-label={`${ing.nameZh} 识别数量`}
                                  value={item.count}
                                  onChange={(e) =>
                                    updateAiItemCount(
                                      item.key,
                                      Math.max(1, Number(e.target.value) || 1),
                                    )
                                  }
                                  className="w-11 bg-transparent text-center text-xs font-bold tabular-nums"
                                />
                                <button
                                  type="button"
                                  onClick={() => updateAiItemCount(item.key, item.count + 1)}
                                  aria-label={`增加 ${ing.nameZh} 数量`}
                                  className="inline-flex h-7 w-7 items-center justify-center cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => updateAiItemCount(item.key, 0)}
                                aria-label={`移除 ${ing.nameZh}`}
                                className="rounded-[6px] p-1.5 transition-colors cursor-pointer"
                                style={{ color: 'var(--ink-muted)' }}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {/* 额外手动补录列表 */}
                  {manualItems.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold" style={{ color: 'var(--ink-muted)' }}>
                        手动补录 ({manualItems.length})
                      </div>
                      {manualItems.map((item) => {
                        const ing = INGREDIENT_MAP[item.id]
                        if (!ing) return null
                        return (
                          <div
                            key={item.key}
                            className="flex items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5"
                            style={{
                              backgroundColor: 'var(--bg-inset)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            <div className="flex items-center gap-2">
                              <GameIcon src={ing.icon} alt={ing.nameZh} size={24} />
                              <span className="text-xs font-bold">{ing.nameZh}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <div
                                className="inline-flex items-center rounded-[5px]"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  border: '1px solid var(--border-strong)',
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => updateManualItemCount(item.key, item.count - 1)}
                                  aria-label={`减少 ${ing.nameZh} 数量`}
                                  className="inline-flex h-6 w-6 items-center justify-center cursor-pointer"
                                >
                                  <Minus className="h-3 w-3" aria-hidden="true" />
                                </button>
                                <input
                                  type="number"
                                  min={1}
                                  max={999}
                                  value={item.count}
                                  onChange={(e) =>
                                    updateManualItemCount(
                                      item.key,
                                      Math.max(1, Number(e.target.value) || 1),
                                    )
                                  }
                                  className="w-10 bg-transparent text-center text-xs font-bold tabular-nums"
                                />
                                <button
                                  type="button"
                                  onClick={() => updateManualItemCount(item.key, item.count + 1)}
                                  aria-label={`增加 ${ing.nameZh} 数量`}
                                  className="inline-flex h-6 w-6 items-center justify-center cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => updateManualItemCount(item.key, 0)}
                                aria-label={`移除 ${ing.nameZh}`}
                                className="rounded p-1 cursor-pointer"
                                style={{ color: 'var(--ink-muted)' }}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {/* 额外手动补录输入框 */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="manual-add-ingredient"
                      className="block text-xs font-semibold"
                      style={{ color: 'var(--ink-secondary)' }}
                    >
                      截图外还有遗漏？输入名称或拼音额外补录：
                    </label>
                    <input
                      id="manual-add-ingredient"
                      type="text"
                      value={manualQuery}
                      onChange={(e) => setManualQuery(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="例如：怪物肉 / 蛋 / hlg / bing…"
                      className="w-full rounded-[7px] px-3 py-1.5 text-xs"
                      style={{
                        backgroundColor: 'var(--bg-inset)',
                        border: '1px solid var(--border-strong)',
                      }}
                    />
                    {manualCandidates.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {manualCandidates.map((cand) => (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => addManualIngredient(cand.id)}
                            className="inline-flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-xs font-medium cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-surface-2)',
                              border: '1px solid var(--border-strong)',
                            }}
                          >
                            <GameIcon src={cand.icon} alt={cand.nameZh} size={18} />
                            <span>+ {cand.nameZh}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 固定底部确认动作栏 */}
        <div
          className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-5 py-3"
          style={{
            borderTop: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <span className="text-xs tabular-nums" style={{ color: 'var(--ink-secondary)' }}>
            将导入 <strong>{Object.keys(mergedPantry).length}</strong> 种食材（共{' '}
            <strong>{totalRecognizedCount}</strong> 个）
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading || Object.keys(mergedPantry).length === 0}
              onClick={() => handleConfirm('replace')}
              className="rounded-[7px] px-3 py-2 text-xs font-semibold transition-colors active:scale-[0.98] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                border: '1px solid var(--border-strong)',
              }}
            >
              替换当前冰箱
            </button>
            <button
              type="button"
              disabled={loading || Object.keys(mergedPantry).length === 0}
              onClick={() => handleConfirm('append')}
              className="inline-flex items-center gap-1.5 rounded-[7px] px-3.5 py-2 text-xs font-semibold transition-colors active:scale-[0.98] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              style={{
                backgroundColor: 'var(--accent-ember)',
                color: '#ffffff',
              }}
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>追加到冰箱并筛选 (Enter)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
