import { useMemo, useState } from 'react'
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Dices,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import {
  CATEGORY_LABELS,
  INGREDIENT_CATEGORIES,
  INGREDIENT_MAP,
  INGREDIENTS,
  TAG_LABELS,
} from '../data/ingredients'
import { simulateCooking } from '../engine/cookingEngine'
import { searchIngredients } from '../engine/searchEngine'
import type {
  CookingTag,
  IngredientCategory,
  PantryMap,
  Recipe,
} from '../types/cookbook'
import { GameIcon } from './GameIcon'
import { formatPerish, formatStat } from './RecipeCard'

interface CrockPotSidebarProps {
  slots: (string | null)[]
  isPortablePot: boolean
  pantry: PantryMap
  onSlotsChange: (next: (string | null)[]) => void
  onPortablePotChange: (val: boolean) => void
  onInspectRecipe: (recipe: Recipe) => void
}

const QUICK_TRIALS = [
  {
    label: '饺子',
    portable: false,
    items: ['bird_egg', 'monstermeat', 'red_cap', 'ice'],
  },
  {
    label: '50% 冲突',
    portable: false,
    items: ['pondfish', 'froglegs', 'corn', 'twigs'],
  },
  {
    label: '海鲜牛排',
    portable: false,
    items: ['fishmeat', 'fishmeat', 'monstermeat', 'berries'],
  },
  {
    label: '伏特羊肉冻',
    portable: true,
    items: ['lightninggoathorn', 'honey', 'honey', 'ice'],
  },
]

export function CrockPotSidebar({
  slots,
  isPortablePot,
  pantry,
  onSlotsChange,
  onPortablePotChange,
  onInspectRecipe,
}: CrockPotSidebarProps) {
  const [manualPickerOpen, setManualPickerOpen] = useState(false)
  const [ingQuery, setIngQuery] = useState('')
  const [activeCat, setActiveCat] = useState<IngredientCategory | 'all'>('all')

  const filledIds = useMemo(
    () => slots.filter((id): id is string => Boolean(id)),
    [slots],
  )

  const simulation = useMemo(
    () => simulateCooking(filledIds, isPortablePot),
    [filledIds, isPortablePot],
  )

  const activeTags = useMemo(
    () =>
      (Object.entries(simulation.totals) as [CookingTag, number][]).filter(
        ([, v]) => v > 0,
      ),
    [simulation.totals],
  )

  const pantryEntries = useMemo(
    () =>
      Object.entries(pantry)
        .filter(([id, qty]) => Boolean(INGREDIENT_MAP[id]) && qty > 0)
        .map(([id, qty]) => ({ ing: INGREDIENT_MAP[id], qty })),
    [pantry],
  )

  const visibleIngredients = useMemo(() => {
    const base = ingQuery.trim() ? searchIngredients(ingQuery) : INGREDIENTS
    if (activeCat === 'all') return base
    return base.filter((i) => i.category === activeCat)
  }, [ingQuery, activeCat])

  const isPotFull = filledIds.length === 4

  const addIngredientToSlot = (id: string) => {
    const emptyIdx = slots.findIndex((s) => s === null)
    if (emptyIdx === -1) return
    const next = [...slots]
    next[emptyIdx] = id
    onSlotsChange(next)
  }

  const removeSlot = (index: number) => {
    const next = [...slots]
    next[index] = null
    onSlotsChange(next)
  }

  const clearSlots = () => onSlotsChange([null, null, null, null])

  const randomTrial = () => {
    const pool = INGREDIENTS.filter(
      (i) => i.id !== 'refined_dust' && i.id !== 'mandrake',
    )
    const picked: string[] = []
    for (let i = 0; i < 4; i++) {
      picked.push(pool[Math.floor(Math.random() * pool.length)].id)
    }
    onSlotsChange(picked)
  }

  return (
    <div className="dst-plate-pot rounded-[10px] p-4 space-y-3.5">
      {/* 标题与快捷操作 */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GameIcon
            src={
              isPortablePot
                ? 'icons/ui/portable_crock_pot.png'
                : 'icons/ui/crock_pot.png'
            }
            alt={isPortablePot ? '沃利便携烹饪锅' : '普通烹饪锅'}
            size={28}
            slot
            slotClassName="!p-0.5"
          />
          <div>
            <h2 className="font-display text-base font-bold leading-tight">
              4 格烹饪锅
            </h2>
            <p className="text-xs tabular-nums" style={{ color: 'var(--ink-muted)' }}>
              已放 {filledIds.length} / 4 格
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={randomTrial}
            title="随机装入 4 个食材试煮"
            aria-label="随机装入 4 个食材试煮"
            className="inline-flex items-center gap-1 rounded-[6px] px-2 py-1.5 text-xs font-semibold transition-colors active:scale-[0.97] cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              color: 'var(--ink-primary)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <Dices className="h-3.5 w-3.5" aria-hidden="true" />
            <span>随机</span>
          </button>
          <button
            type="button"
            onClick={clearSlots}
            disabled={filledIds.length === 0}
            aria-label="清空烹饪锅 4 个槽位"
            className="inline-flex items-center gap-1 rounded-[6px] px-2 py-1.5 text-xs font-semibold transition-colors active:scale-[0.97] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            style={{
              backgroundColor: 'var(--bg-inset)',
              color: 'var(--ink-secondary)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>清空</span>
          </button>
        </div>
      </div>

      {/* 锅具切换（普通锅 vs 沃利便携锅） */}
      <div
        className="grid grid-cols-2 gap-1 rounded-[7px] p-1"
        style={{
          backgroundColor: 'var(--bg-inset)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <button
          type="button"
          onClick={() => onPortablePotChange(false)}
          className="rounded-[5px] px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
          style={
            !isPortablePot
              ? {
                  backgroundColor: 'var(--accent-ember)',
                  color: '#ffffff',
                }
              : {
                  color: 'var(--ink-secondary)',
                }
          }
        >
          普通烹饪锅
        </button>
        <button
          type="button"
          onClick={() => onPortablePotChange(true)}
          className="rounded-[5px] px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
          style={
            isPortablePot
              ? {
                  backgroundColor: 'var(--accent-warly)',
                  color: '#ffffff',
                }
              : {
                  color: 'var(--ink-secondary)',
                }
          }
        >
          沃利便携锅 (-20%)
        </button>
      </div>

      {/* 4 格锅槽 */}
      <div className="grid grid-cols-4 gap-2">
        {slots.map((ingId, idx) => {
          const ing = ingId ? INGREDIENT_MAP[ingId] : null
          return (
            <button
              key={idx}
              type="button"
              onClick={() => {
                if (ing) removeSlot(idx)
                else setManualPickerOpen(true)
              }}
              aria-label={
                ing ? `点击取出槽位 ${idx + 1} 的${ing.nameZh}` : `点击为槽位 ${idx + 1} 选择食材`
              }
              title={ing ? `点击取出「${ing.nameZh}」` : `槽位 ${idx + 1}（点击选料）`}
              className={`group relative flex flex-col items-center justify-center rounded-[8px] p-1.5 min-h-[78px] transition-colors active:scale-[0.97] cursor-pointer ${
                ing ? 'dst-well' : 'dst-well-empty'
              }`}
            >
              <span
                className="absolute left-1.5 top-1 text-[11px] font-bold tabular-nums opacity-55"
                style={{ color: ing ? 'var(--ink-on-well)' : 'var(--ink-muted)' }}
              >
                {idx + 1}
              </span>
              {ing ? (
                <>
                  <GameIcon src={ing.icon} alt={ing.nameZh} size={36} />
                  <span
                    className="mt-1 w-full truncate text-center text-[11px] font-bold"
                    style={{ color: 'var(--ink-on-well)' }}
                  >
                    {ing.nameZh}
                  </span>
                  <span
                    aria-hidden="true"
                    className="absolute right-1 top-1 hidden group-hover:flex h-4 w-4 items-center justify-center rounded-full"
                    style={{
                      backgroundColor: 'var(--accent-crimson)',
                      color: '#ffffff',
                    }}
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </span>
                </>
              ) : (
                <Plus
                  className="h-4 w-4"
                  style={{ color: 'var(--ink-muted)' }}
                  aria-hidden="true"
                />
              )}
            </button>
          )
        })}
      </div>

      {/* 实时累计烹饪度数 */}
      {activeTags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {activeTags.map(([tag, val]) => {
            const isDanger = tag === 'monster' && val >= 2
            const isInedible = tag === 'inedible'
            return (
              <span
                key={tag}
                className="rounded px-2 py-0.5 text-xs font-semibold tabular-nums"
                style={
                  isDanger
                    ? {
                        backgroundColor: 'var(--accent-crimson-soft)',
                        color: 'var(--accent-crimson-text)',
                        border: '1px solid var(--accent-crimson)',
                      }
                    : isInedible
                      ? {
                          backgroundColor: 'var(--accent-ember-soft)',
                          color: 'var(--accent-ember-text)',
                        }
                      : {
                          backgroundColor: 'var(--bg-inset)',
                          color: 'var(--ink-secondary)',
                          border: '1px solid var(--border-subtle)',
                        }
                }
              >
                {TAG_LABELS[tag]} {val}
              </span>
            )
          })}
        </div>
      )}

      {/* 实时出锅预测结果 */}
      <div
        className="rounded-[8px] p-3"
        style={{
          backgroundColor: 'var(--bg-inset)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        {!simulation.isComplete ? (
          <div className="space-y-2.5">
            <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
              还需放入{' '}
              <strong
                className="tabular-nums"
                style={{ color: 'var(--accent-ember-text)' }}
              >
                {4 - filledIds.length}
              </strong>{' '}
              个食材即可出锅预测。
            </p>
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                示例：
              </span>
              {QUICK_TRIALS.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => {
                    onPortablePotChange(ex.portable)
                    onSlotsChange([...ex.items])
                  }}
                  className="rounded-[5px] px-2 py-0.5 text-xs font-medium transition-colors cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    color: 'var(--ink-primary)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {simulation.outcomes.length > 1 && (
              <div
                className="flex items-start gap-1.5 rounded-[6px] p-2 text-xs font-medium"
                style={{
                  backgroundColor: 'var(--accent-ember-soft)',
                  color: 'var(--accent-ember-text)',
                }}
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  命中 {simulation.outcomes.length} 道同优先级料理（P
                  {simulation.outcomes[0].recipe.priority}），将均分概率随机出锅：
                </span>
              </div>
            )}

            {simulation.outcomes.map(({ recipe, probability }) => {
              const cookSec = isPortablePot
                ? Math.round(recipe.cookTimeSec * 0.8)
                : recipe.cookTimeSec
              return (
                <button
                  key={recipe.id}
                  type="button"
                  onClick={() => onInspectRecipe(recipe)}
                  className="group w-full rounded-[7px] p-2.5 text-left transition-colors cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1.5px solid var(--border-strong)',
                  }}
                >
                  <div className="flex items-start gap-2.5">
                    <GameIcon src={recipe.icon} alt={recipe.nameZh} size={44} slot />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-display text-base font-bold group-hover:text-[var(--accent-ember)]">
                          {recipe.nameZh}
                        </span>
                        <span
                          className="shrink-0 rounded px-1.5 py-0.5 text-xs font-bold tabular-nums"
                          style={
                            probability < 1
                              ? {
                                  backgroundColor: 'var(--accent-ember)',
                                  color: '#ffffff',
                                }
                              : {
                                  backgroundColor: 'var(--accent-moss)',
                                  color: '#ffffff',
                                }
                          }
                        >
                          {Math.round(probability * 1000) / 10}%
                        </span>
                      </div>

                      <div
                        className="mt-1 flex flex-wrap items-center gap-2.5 text-xs font-bold tabular-nums"
                      >
                        <span className="inline-flex items-center gap-1">
                          <GameIcon src="icons/ui/health.png" alt="生命" size={14} decorative />
                          {formatStat(recipe.health)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <GameIcon src="icons/ui/hunger.png" alt="饥饿" size={14} decorative />
                          {formatStat(recipe.hunger)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <GameIcon src="icons/ui/sanity.png" alt="理智" size={14} decorative />
                          {formatStat(recipe.sanity)}
                        </span>
                      </div>

                      <p
                        className="mt-1 text-xs tabular-nums"
                        style={{ color: 'var(--ink-muted)' }}
                      >
                        P{recipe.priority} · {cookSec}s · {formatPerish(recipe.perishDays)}
                      </p>

                      {recipe.specialEffect && (
                        <p
                          className="mt-1 flex items-center gap-1 text-xs font-medium"
                          style={{ color: 'var(--accent-ember-text)' }}
                        >
                          <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{recipe.specialEffect}</span>
                        </p>
                      )}
                    </div>
                  </div>
                </button>
              )
            })}

            {/* 优先级竞争明细（多菜同时满足条件时显示） */}
            {simulation.matchedRecipes.length > 1 && (
              <details className="text-xs">
                <summary
                  className="cursor-pointer font-semibold select-none py-1"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  查看全部 {simulation.matchedRecipes.length} 道满足条件的候选菜
                </summary>
                <div className="mt-1.5 space-y-1">
                  {simulation.matchedRecipes.map((r) => {
                    const isWinner =
                      r.priority === simulation.outcomes[0]?.recipe.priority
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => onInspectRecipe(r)}
                        className="flex w-full items-center justify-between rounded-[5px] px-2 py-1 text-left transition-colors cursor-pointer"
                        style={{
                          backgroundColor: isWinner
                            ? 'var(--accent-ember-soft)'
                            : 'var(--bg-surface)',
                          color: isWinner
                            ? 'var(--ink-primary)'
                            : 'var(--ink-secondary)',
                        }}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <GameIcon src={r.icon} alt={r.nameZh} size={18} />
                          <span className="truncate font-medium">{r.nameZh}</span>
                        </span>
                        <span className="shrink-0 tabular-nums font-semibold">
                          P{r.priority}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </details>
            )}
          </div>
        )}
      </div>

      {/* 从「我的冰箱」一键丢进锅 */}
      {pantryEntries.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              从冰箱快放进锅
            </span>
            <span style={{ color: 'var(--ink-muted)' }}>
              {isPotFull ? '锅已满' : '点击放 1 个'}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {pantryEntries.map(({ ing }) => (
              <button
                key={ing.id}
                type="button"
                disabled={isPotFull}
                onClick={() => addIngredientToSlot(ing.id)}
                title={`放 1 个「${ing.nameZh}」进烹饪锅`}
                className="inline-flex items-center gap-1 rounded-[6px] px-1.5 py-1 text-xs font-medium transition-colors active:scale-[0.96] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <GameIcon src={ing.icon} alt={ing.nameZh} size={18} />
                <span>{ing.nameZh}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 折叠式全部 63 种食材自由选料 */}
      <div
        className="pt-2.5"
        style={{ borderTop: '1px solid var(--border-subtle)' }}
      >
        <button
          type="button"
          onClick={() => setManualPickerOpen((v) => !v)}
          className="flex w-full items-center justify-between rounded-[7px] px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-surface-2)',
            color: 'var(--ink-primary)',
          }}
        >
          <span>自由选料入锅（全部 {INGREDIENTS.length} 种）</span>
          {manualPickerOpen ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        {manualPickerOpen && (
          <div className="mt-2.5 space-y-2">
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                style={{ color: 'var(--ink-muted)' }}
              />
              <input
                type="text"
                value={ingQuery}
                onChange={(e) => setIngQuery(e.target.value)}
                name="pot-ingredient-filter"
                autoComplete="off"
                spellCheck={false}
                aria-label="筛选放入烹饪锅的食材"
                placeholder="搜食材名称或拼音…"
                className="w-full rounded-[6px] py-1.5 pl-8 pr-7 text-xs"
                style={{
                  backgroundColor: 'var(--bg-inset)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--border-strong)',
                }}
              />
              {ingQuery && (
                <button
                  type="button"
                  onClick={() => setIngQuery('')}
                  aria-label="清空选料搜索"
                  className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setActiveCat('all')}
                className="rounded px-2 py-0.5 text-xs font-medium cursor-pointer"
                style={
                  activeCat === 'all'
                    ? { backgroundColor: 'var(--accent-ember)', color: '#ffffff' }
                    : { backgroundColor: 'var(--bg-inset)', color: 'var(--ink-secondary)' }
                }
              >
                全部
              </button>
              {INGREDIENT_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCat(cat)}
                  className="rounded px-2 py-0.5 text-xs font-medium cursor-pointer"
                  style={
                    activeCat === cat
                      ? { backgroundColor: 'var(--accent-ember)', color: '#ffffff' }
                      : { backgroundColor: 'var(--bg-inset)', color: 'var(--ink-secondary)' }
                  }
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-5 gap-1.5 max-h-56 overflow-y-auto pr-0.5 dst-scroll-contain">
              {visibleIngredients.map((ing) => (
                <button
                  key={ing.id}
                  type="button"
                  disabled={isPotFull}
                  onClick={() => addIngredientToSlot(ing.id)}
                  title={`${ing.nameZh} (${ing.nameEn})`}
                  className="flex flex-col items-center rounded-[6px] p-1 transition-colors active:scale-[0.96] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  style={{
                    backgroundColor: 'var(--bg-inset)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <GameIcon src={ing.icon} alt={ing.nameZh} size={26} slot slotClassName="!p-0.5" />
                  <span className="mt-0.5 w-full truncate text-center text-[11px]">
                    {ing.nameZh}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
