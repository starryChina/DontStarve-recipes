import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Check,
  Cpu,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { INGREDIENT_MAP } from '../data/ingredients'
import {
  recognizeImageLocally,
  recognizeImageWithVisionApi,
  type GridSpec,
} from '../engine/imageRecognizer'
import { searchIngredients } from '../engine/searchEngine'
import type {
  PantryMap,
  RecognizedIngredientItem,
  VisionApiConfig,
} from '../types/cookbook'
import { GameIcon } from './GameIcon'

interface ImageImportModalProps {
  imageUrl: string | null
  visionConfig: VisionApiConfig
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

export function ImageImportModal({
  imageUrl,
  visionConfig,
  onClose,
  onOpenVisionSettings,
  onConfirmImport,
}: ImageImportModalProps) {
  const canUseAi = Boolean(visionConfig.enabled && visionConfig.apiKey.trim())
  const [engine, setEngine] = useState<'local' | 'ai'>(canUseAi ? 'ai' : 'local')
  const [gridSpec, setGridSpec] = useState<GridSpec>({
    mode: 'auto',
    cols: 3,
    rows: 3,
  })
  const [detectedGrid, setDetectedGrid] = useState<{
    cols: number
    rows: number
  }>({ cols: 3, rows: 3 })
  const [items, setItems] = useState<RecognizedIngredientItem[]>([])
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [manualQuery, setManualQuery] = useState('')

  const runRecognition = useCallback(async () => {
    if (!imageUrl) return
    setLoading(true)
    setErrorMsg(null)
    try {
      if (engine === 'ai') {
        const res = await recognizeImageWithVisionApi(imageUrl, visionConfig)
        setItems(res)
        if (res.length === 0) {
          setErrorMsg(
            'AI 未在这张图中发现可入锅食材。可尝试裁切聚焦到冰箱/物品栏区域，或切回本地离线识图。',
          )
        }
      } else {
        const res = await recognizeImageLocally(imageUrl, gridSpec)
        setDetectedGrid(res.detectedGrid)
        setItems(res.items)
        if (res.items.length === 0) {
          setErrorMsg(
            '本地切格未匹配到高置信度食材。请切换上方格子布局（如「单图 1×1」或「冰箱 3×3」），或配置 AI 视觉接口处理复杂整屏截图。',
          )
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : '识图过程发生异常，请重试或手动补录食材。',
      )
    } finally {
      setLoading(false)
    }
  }, [imageUrl, engine, gridSpec, visionConfig])

  useEffect(() => {
    if (!imageUrl) return
    void runRecognition()
  }, [imageUrl, runRecognition])

  const mergedPantry = useMemo(() => {
    const map: PantryMap = {}
    for (const item of items) {
      if (item.count > 0 && INGREDIENT_MAP[item.id]) {
        map[item.id] = (map[item.id] ?? 0) + item.count
      }
    }
    return map
  }, [items])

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

  const manualCandidates = useMemo(() => {
    if (!manualQuery.trim()) return []
    return searchIngredients(manualQuery).slice(0, 6)
  }, [manualQuery])

  if (!imageUrl) return null

  const updateItemCount = (key: string, nextCount: number) => {
    if (nextCount <= 0) {
      setItems((prev) => prev.filter((it) => it.key !== key))
      return
    }
    setItems((prev) =>
      prev.map((it) => (it.key === key ? { ...it, count: nextCount } : it)),
    )
  }

  const swapItemId = (key: string, newId: string) => {
    setItems((prev) =>
      prev.map((it) => (it.key === key ? { ...it, id: newId } : it)),
    )
  }

  const addManualIngredient = (id: string) => {
    setItems((prev) => [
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

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="image-import-title"
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[12px]"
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
              核对识别到的食材与数量，按 Enter 键快速追加到「我的冰箱」并筛出高价值料理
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
                  } else {
                    setEngine('ai')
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
        <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-12 overflow-y-auto dst-scroll-contain">
          {/* 左侧：截图预览 + 本地切格控制 */}
          <div
            className="lg:col-span-5 p-4 space-y-3"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderRight: '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-center rounded-[8px] border border-[var(--border-strong)] bg-black/25 p-2">
              <div className="relative inline-block max-w-full overflow-hidden rounded-[4px]">
                <img
                  src={imageUrl}
                  alt="已粘贴的饥荒物品栏或冰箱截图"
                  className="block max-h-48 lg:max-h-64 max-w-full w-auto h-auto object-contain"
                />
                {/* 本地模式下紧贴图片真实像素叠加切格线 */}
                {engine === 'local' && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 grid"
                    style={{
                      gridTemplateColumns: `repeat(${detectedGrid.cols}, minmax(0, 1fr))`,
                      gridTemplateRows: `repeat(${detectedGrid.rows}, minmax(0, 1fr))`,
                    }}
                  >
                    {Array.from({
                      length: detectedGrid.cols * detectedGrid.rows,
                    }).map((_, idx) => (
                      <div
                        key={idx}
                        style={{ border: '1px dashed rgba(78, 150, 141, 0.85)' }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            {engine === 'local' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    格子切分布局（当前 {detectedGrid.cols} 列 × {detectedGrid.rows} 行）
                  </span>
                  <button
                    type="button"
                    onClick={() => void runRecognition()}
                    className="inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer"
                    style={{ color: 'var(--accent-teal-text)' }}
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    <span>重识</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {GRID_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setGridSpec((prev) => ({
                          ...prev,
                          mode: preset.id,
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

                {gridSpec.mode === 'custom' && (
                  <div className="flex items-center gap-3 text-xs pt-1">
                    <label className="inline-flex items-center gap-1.5">
                      <span>列数</span>
                      <input
                        type="number"
                        min={1}
                        max={15}
                        value={gridSpec.cols}
                        onChange={(e) =>
                          setGridSpec((prev) => ({
                            ...prev,
                            cols: Math.max(1, Math.min(15, Number(e.target.value) || 1)),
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

                <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                  本地模式适合裁切紧凑的冰箱（3×3）、背包（2×4）或单个图标截图；如截了整屏或多堆叠数字，建议在右上角配置 AI 视觉接口。
                </p>
              </div>
            )}
          </div>

          {/* 右侧：识别结果与一键纠错 */}
          <div className="lg:col-span-7 p-4 flex flex-col justify-between gap-3">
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
                      : '正在用 63 张官方贴图比对截图格子…'}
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

                  {items.length > 0 && (
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1 dst-scroll-contain">
                      {items.map((item) => {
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
                                  <span className="text-sm font-bold truncate">
                                    {ing.nameZh}
                                  </span>
                                  {item.slotLabel && (
                                    <span
                                      className="text-[11px]"
                                      style={{ color: 'var(--ink-muted)' }}
                                    >
                                      {item.slotLabel}
                                    </span>
                                  )}
                                  <span
                                    className="rounded px-1.5 py-0.2 text-[11px] font-semibold tabular-nums"
                                    style={{
                                      backgroundColor:
                                        item.confidence >= 0.7
                                          ? 'var(--accent-moss-soft)'
                                          : 'var(--accent-ember-soft)',
                                      color:
                                        item.confidence >= 0.7
                                          ? 'var(--accent-moss-text)'
                                          : 'var(--accent-ember-text)',
                                    }}
                                  >
                                    {Math.round(item.confidence * 100)}%
                                  </span>
                                </div>

                                {/* 本地置信度备选一键纠正 */}
                                {item.alternatives && item.alternatives.length > 1 && (
                                  <div className="mt-1 flex flex-wrap items-center gap-1">
                                    <span
                                      className="text-[11px]"
                                      style={{ color: 'var(--ink-muted)' }}
                                    >
                                      改选：
                                    </span>
                                    {item.alternatives
                                      .filter((alt) => alt.id !== item.id)
                                      .map((alt) => {
                                        const altIng = INGREDIENT_MAP[alt.id]
                                        if (!altIng) return null
                                        return (
                                          <button
                                            key={alt.id}
                                            type="button"
                                            onClick={() => swapItemId(item.key, alt.id)}
                                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] transition-colors cursor-pointer"
                                            style={{
                                              backgroundColor: 'var(--bg-surface)',
                                              border: '1px solid var(--border-subtle)',
                                            }}
                                          >
                                            <GameIcon
                                              src={altIng.icon}
                                              alt={altIng.nameZh}
                                              size={14}
                                            />
                                            <span>{altIng.nameZh}</span>
                                          </button>
                                        )
                                      })}
                                  </div>
                                )}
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
                                  onClick={() => updateItemCount(item.key, item.count - 1)}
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
                                    updateItemCount(
                                      item.key,
                                      Math.max(1, Number(e.target.value) || 1),
                                    )
                                  }
                                  className="w-11 bg-transparent text-center text-xs font-bold tabular-nums"
                                />
                                <button
                                  type="button"
                                  onClick={() => updateItemCount(item.key, item.count + 1)}
                                  aria-label={`增加 ${ing.nameZh} 数量`}
                                  className="inline-flex h-7 w-7 items-center justify-center cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => updateItemCount(item.key, 0)}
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

                  {/* 手动补录漏认食材 */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="manual-add-ingredient"
                      className="block text-xs font-semibold"
                      style={{ color: 'var(--ink-secondary)' }}
                    >
                      漏认了？输入名称或拼音快捷补录：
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

        {/* 固定底部确认动作栏（任何高度屏幕下始终可见） */}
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
