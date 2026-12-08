import { useMemo, useRef, useState } from 'react'
import {
  Camera,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Minus,
  Plus,
  Search,
  Snowflake,
  Trash2,
  X,
} from 'lucide-react'
import {
  CATEGORY_LABELS,
  INGREDIENT_CATEGORIES,
  INGREDIENT_MAP,
  INGREDIENTS,
} from '../data/ingredients'
import { PANTRY_PRESETS } from '../engine/pantryEngine'
import { searchIngredients } from '../engine/searchEngine'
import type { IngredientCategory, PantryMap } from '../types/cookbook'
import { GameIcon } from './GameIcon'

interface PantryBarProps {
  pantry: PantryMap
  onAddIngredient: (id: string, delta?: number) => void
  onSetQuantity: (id: string, qty: number) => void
  onApplyPreset: (items: PantryMap, label: string) => void
  onClearPantry: () => void
  onInspectIngredient: (id: string) => void
  onImageFileSelected: (file: File) => void
}

export function PantryBar({
  pantry,
  onAddIngredient,
  onSetQuantity,
  onApplyPreset,
  onClearPantry,
  onInspectIngredient,
  onImageFileSelected,
}: PantryBarProps) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerQuery, setPickerQuery] = useState('')
  const [pickerCat, setPickerCat] = useState<IngredientCategory | 'all'>('all')
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const entries = useMemo(
    () =>
      Object.entries(pantry)
        .filter(([id, qty]) => Boolean(INGREDIENT_MAP[id]) && qty > 0)
        .map(([id, qty]) => ({ ing: INGREDIENT_MAP[id], qty })),
    [pantry],
  )

  const totalCount = useMemo(
    () => entries.reduce((sum, e) => sum + e.qty, 0),
    [entries],
  )

  const visiblePickerIngredients = useMemo(() => {
    const base = pickerQuery.trim() ? searchIngredients(pickerQuery) : INGREDIENTS
    if (pickerCat === 'all') return base
    return base.filter((i) => i.category === pickerCat)
  }, [pickerQuery, pickerCat])

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const file = Array.from(e.dataTransfer.files).find((f) =>
      f.type.startsWith('image/'),
    )
    if (file) onImageFileSelected(file)
  }

  return (
    <section
      aria-label="我的冰箱多食材库存"
      onDragOver={(e) => {
        e.preventDefault()
        if (!isDragging) setIsDragging(true)
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className="dst-plate-icebox rounded-[10px] p-3.5 sm:p-4 transition-colors"
      style={
        isDragging
          ? {
              borderColor: 'var(--accent-teal)',
              backgroundColor: 'var(--accent-teal-soft)',
            }
          : undefined
      }
    >
      {/* 顶栏：标题 + 统计 + 核心动作 */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px]"
            style={{
              backgroundColor: 'var(--accent-teal-soft)',
              color: 'var(--accent-teal-text)',
              border: '1px solid var(--accent-teal-border)',
            }}
          >
            <Snowflake className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-base font-bold tracking-tight">
                我的冰箱
              </h2>
              {entries.length > 0 ? (
                <span
                  className="rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums"
                  style={{
                    backgroundColor: 'var(--accent-teal-soft)',
                    color: 'var(--accent-teal-text)',
                  }}
                >
                  {entries.length} 种 · 共 {totalCount} 个
                </span>
              ) : (
                <span
                  className="text-xs hidden sm:inline"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  添加手头食材或直接 Ctrl+V 粘贴截图，自动筛出高价值料理
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-xs font-semibold transition-colors active:scale-[0.98] cursor-pointer"
            style={{
              backgroundColor: pickerOpen
                ? 'var(--accent-teal)'
                : 'var(--bg-surface-2)',
              color: pickerOpen ? '#ffffff' : 'var(--ink-primary)',
              border: '1px solid var(--border-strong)',
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>添加食材</span>
            {pickerOpen ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-xs font-semibold transition-colors active:scale-[0.98] cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-teal-soft)',
              color: 'var(--accent-teal-text)',
              border: '1px solid var(--accent-teal-border)',
            }}
            title="支持点击上传图片、拖拽图片到此区域，或在页面任意位置按 Ctrl+V 粘贴截图"
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            <span>识图导入</span>
            <kbd
              className="hidden md:inline rounded px-1 py-0.2 text-[11px] font-medium"
              style={{
                backgroundColor: 'var(--bg-inset)',
                color: 'var(--ink-secondary)',
              }}
            >
              Ctrl+V
            </kbd>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label="选择冰箱或背包截图进行识图"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) onImageFileSelected(file)
              e.target.value = ''
            }}
          />

          {entries.length > 0 && (
            <button
              type="button"
              onClick={onClearPantry}
              className="inline-flex items-center gap-1 rounded-[7px] px-2.5 py-1.5 text-xs font-semibold transition-colors active:scale-[0.98] cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-inset)',
                color: 'var(--ink-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
              aria-label="清空我的冰箱库存"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>清空</span>
            </button>
          )}
        </div>
      </div>

      {/* 库存为空时的极简引导与一键预设 */}
      {entries.length === 0 ? (
        <div
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[8px] px-3 py-2"
          style={{
            backgroundColor: 'var(--bg-inset)',
            border: '1px dashed var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span style={{ color: 'var(--ink-muted)' }}>快捷填入试试：</span>
            {PANTRY_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset.items, preset.label)}
                title={preset.hint}
                className="rounded-[6px] px-2 py-1 text-xs font-medium transition-colors active:scale-[0.98] cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <span
            className="inline-flex items-center gap-1 text-xs"
            style={{ color: 'var(--ink-muted)' }}
          >
            <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
            拖入截图或直接按 Ctrl+V
          </span>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {/* 已添加的食材带数量步进条 */}
          <div className="flex flex-wrap gap-1.5">
            {entries.map(({ ing, qty }) => (
              <div
                key={ing.id}
                className="inline-flex items-center gap-1.5 rounded-[7px] py-1 pl-1.5 pr-1.5"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  border: '1px solid var(--border-strong)',
                }}
              >
                <button
                  type="button"
                  onClick={() => onInspectIngredient(ing.id)}
                  title={`点击查看「${ing.nameZh}」单食材分层反查`}
                  className="inline-flex items-center gap-1.5 rounded px-0.5 transition-opacity hover:opacity-85 cursor-pointer"
                >
                  <GameIcon src={ing.icon} alt={ing.nameZh} size={22} slot slotClassName="!p-0.5" />
                  <span className="text-xs font-semibold">{ing.nameZh}</span>
                </button>

                <div
                  className="inline-flex items-center rounded-[5px]"
                  style={{
                    backgroundColor: 'var(--bg-inset)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onSetQuantity(ing.id, qty - 1)}
                    aria-label={`减少 1 个${ing.nameZh}`}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-l-[4px] transition-colors hover:bg-black/15 cursor-pointer"
                    style={{ color: 'var(--ink-secondary)' }}
                  >
                    <Minus className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <span className="min-w-[26px] text-center text-xs font-bold tabular-nums">
                    ×{qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSetQuantity(ing.id, qty + 1)}
                    aria-label={`增加 1 个${ing.nameZh}`}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-r-[4px] transition-colors hover:bg-black/15 cursor-pointer"
                    style={{ color: 'var(--ink-secondary)' }}
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {totalCount < 4 && (
            <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
              当前库存共 <strong className="tabular-nums">{totalCount}</strong>{' '}
              个食材，再添加{' '}
              <strong
                className="tabular-nums"
                style={{ color: 'var(--accent-ember-text)' }}
              >
                {4 - totalCount}
              </strong>{' '}
              个即可拼满 4 格算出可做高价值料理（点击任意食材名称可直接单食材反查）。
            </p>
          )}
        </div>
      )}

      {/* 可折叠的 63 种食材快选抽屉（默认收起，不挤占首屏菜谱） */}
      {pickerOpen && (
        <div
          className="mt-3.5 pt-3.5 space-y-2.5"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setPickerCat('all')}
                className="rounded-[6px] px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
                style={
                  pickerCat === 'all'
                    ? {
                        backgroundColor: 'var(--accent-teal)',
                        color: '#ffffff',
                      }
                    : {
                        backgroundColor: 'var(--bg-inset)',
                        color: 'var(--ink-secondary)',
                      }
                }
              >
                全部 ({INGREDIENTS.length})
              </button>
              {INGREDIENT_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setPickerCat(cat)}
                  className="rounded-[6px] px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
                  style={
                    pickerCat === cat
                      ? {
                          backgroundColor: 'var(--accent-teal)',
                          color: '#ffffff',
                        }
                      : {
                          backgroundColor: 'var(--bg-inset)',
                          color: 'var(--ink-secondary)',
                        }
                  }
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-52 shrink-0">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                style={{ color: 'var(--ink-muted)' }}
              />
              <input
                type="text"
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                name="pantry-ingredient-filter"
                autoComplete="off"
                spellCheck={false}
                aria-label="筛选要加入冰箱的食材"
                placeholder="快搜食材（如 蛋 / hlg）…"
                className="w-full rounded-[7px] py-1.5 pl-8 pr-7 text-xs"
                style={{
                  backgroundColor: 'var(--bg-inset)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--border-strong)',
                }}
              />
              {pickerQuery && (
                <button
                  type="button"
                  onClick={() => setPickerQuery('')}
                  aria-label="清空食材筛选词"
                  className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 xl:grid-cols-10 gap-1.5">
            {visiblePickerIngredients.map((ing) => {
              const count = pantry[ing.id] ?? 0
              return (
                <button
                  key={ing.id}
                  type="button"
                  onClick={(e) => onAddIngredient(ing.id, e.shiftKey ? 4 : 1)}
                  title={`${ing.nameZh} (${ing.nameEn}) — 点击 +1，按住 Shift 点击 +4`}
                  className="group relative flex flex-col items-center rounded-[7px] p-1.5 transition-colors active:scale-[0.97] cursor-pointer"
                  style={{
                    backgroundColor:
                      count > 0 ? 'var(--accent-teal-soft)' : 'var(--bg-inset)',
                    border:
                      count > 0
                        ? '1px solid var(--accent-teal)'
                        : '1px solid var(--border-subtle)',
                  }}
                >
                  {count > 0 && (
                    <span
                      className="absolute -top-1.5 -right-1.5 rounded-full px-1.5 py-0.2 text-[11px] font-bold tabular-nums leading-tight"
                      style={{
                        backgroundColor: 'var(--accent-teal)',
                        color: '#ffffff',
                      }}
                    >
                      ×{count}
                    </span>
                  )}
                  <GameIcon src={ing.icon} alt={ing.nameZh} size={30} slot slotClassName="!p-0.5" />
                  <span className="mt-1 w-full truncate text-center text-xs font-medium">
                    {ing.nameZh}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--ink-muted)' }}>
            <span>提示：左键点击食材 +1，按住 Shift 点击直接 +4。</span>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              className="font-semibold hover:underline cursor-pointer"
              style={{ color: 'var(--accent-teal-text)' }}
            >
              收起选料屉
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
