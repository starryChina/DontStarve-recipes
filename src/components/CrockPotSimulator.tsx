import { useMemo, useState } from 'react'
import {
  AlertCircle,
  Dices,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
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
import type { CookingTag, IngredientCategory, Recipe } from '../types/cookbook'
import { GameIcon } from './GameIcon'
import { formatPerish, formatStat } from './RecipeCard'

interface CrockPotSimulatorProps {
  slots: (string | null)[]
  isPortablePot: boolean
  onSlotsChange: (next: (string | null)[]) => void
  onPortablePotChange: (val: boolean) => void
  onInspectRecipe: (recipe: Recipe) => void
}

const PRESET_EXAMPLES = [
  {
    label: '经典饺子',
    portable: false,
    items: ['bird_egg', 'monstermeat', 'red_cap', 'ice'],
  },
  {
    label: '50% 冲突演示',
    portable: false,
    items: ['pondfish', 'froglegs', 'corn', 'twigs'],
  },
  {
    label: '海鲜牛排',
    portable: false,
    items: ['fishmeat', 'fishmeat', 'monstermeat', 'berries'],
  },
  {
    label: '大厨伏特羊肉冻',
    portable: true,
    items: ['lightninggoathorn', 'honey', 'honey', 'ice'],
  },
]

export function CrockPotSimulator({
  slots,
  isPortablePot,
  onSlotsChange,
  onPortablePotChange,
  onInspectRecipe,
}: CrockPotSimulatorProps) {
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

  const visibleIngredients = useMemo(() => {
    const byQuery = ingQuery.trim() ? searchIngredients(ingQuery) : INGREDIENTS
    if (activeCat === 'all') return byQuery
    return byQuery.filter((i) => i.category === activeCat)
  }, [ingQuery, activeCat])

  const activeTags = useMemo(() => {
    return (Object.entries(simulation.totals) as [CookingTag, number][]).filter(
      ([, v]) => v > 0,
    )
  }, [simulation.totals])

  const addIngredient = (id: string) => {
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
    const commonPool = INGREDIENTS.filter(
      (i) => i.id !== 'refined_dust' && i.id !== 'mandrake',
    )
    const picked: string[] = []
    for (let i = 0; i < 4; i++) {
      const rand = commonPool[Math.floor(Math.random() * commonPool.length)]
      picked.push(rand.id)
    }
    onSlotsChange(picked)
  }

  const isPotFull = filledIds.length === 4

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* 左侧（5 栏）：烹饪锅本体 + 4 格槽位 + 实时度数 + 出锅预测 */}
      <section className="lg:col-span-5 space-y-4">
        <div className="dst-panel rounded-2xl p-4 sm:p-5">
          {/* 锅具类型切换 */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-[#f7e9cc]">
              4 格烹饪锅模拟器
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={randomTrial}
                title="随机放 4 个食材试试手气"
                className="inline-flex items-center gap-1 rounded-lg border border-[#5a4533] bg-[#2e231b] px-2.5 py-1.5 text-xs font-semibold text-[#e6d2b3] hover:border-[#b97e46] hover:bg-[#3e2f23] transition-colors cursor-pointer"
              >
                <Dices className="h-3.5 w-3.5" /> 随机试锅
              </button>
              <button
                type="button"
                onClick={clearSlots}
                disabled={filledIds.length === 0}
                className="inline-flex items-center gap-1 rounded-lg border border-[#5a4533] bg-[#2e231b] px-2.5 py-1.5 text-xs font-semibold text-[#e6d2b3] hover:border-[#c85648] hover:text-[#ffb4ab] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" /> 清空
              </button>
            </div>
          </div>

          {/* 普通锅 vs 沃利便携锅 */}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onPortablePotChange(false)}
              className={`flex items-center gap-2.5 rounded-xl border-2 p-2.5 text-left transition-all cursor-pointer ${
                !isPortablePot
                  ? 'border-[#d97736] bg-[#462d1c] text-[#fff2de]'
                  : 'border-[#463628] bg-[#1e1712] text-[#a99478] hover:border-[#705740]'
              }`}
            >
              <GameIcon src="icons/ui/crock_pot.png" alt="普通烹饪锅" size={34} />
              <div>
                <div className="text-xs font-bold">普通烹饪锅</div>
                <div className="text-[10px] opacity-80">全角色通用 · 70 道</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onPortablePotChange(true)}
              className={`flex items-center gap-2.5 rounded-xl border-2 p-2.5 text-left transition-all cursor-pointer ${
                isPortablePot
                  ? 'border-[#b072cf] bg-[#3f254b] text-[#faeaff]'
                  : 'border-[#463628] bg-[#1e1712] text-[#a99478] hover:border-[#7c568f]'
              }`}
            >
              <GameIcon
                src="icons/ui/portable_crock_pot.png"
                alt="沃利便携烹饪锅"
                size={34}
              />
              <div>
                <div className="text-xs font-bold">沃利便携锅</div>
                <div className="text-[10px] opacity-80">含专属菜 · 耗时 -20%</div>
              </div>
            </button>
          </div>

          {/* 4 格锅槽 */}
          <div className="mt-4 grid grid-cols-4 gap-2.5">
            {slots.map((ingId, idx) => {
              const ing = ingId ? INGREDIENT_MAP[ingId] : null
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => ing && removeSlot(idx)}
                  title={ing ? `点击取出「${ing.nameZh}」` : `槽位 ${idx + 1}（空）`}
                  className={`relative flex flex-col items-center justify-center rounded-xl border-2 p-2 min-h-[88px] transition-all ${
                    ing
                      ? 'dst-slot border-[#966e46] hover:border-[#d65a47] cursor-pointer group'
                      : 'dst-slot-dark border-dashed border-[#5c4936] text-[#7c6852] cursor-default'
                  }`}
                >
                  <span className="absolute left-1.5 top-1 text-[10px] font-bold opacity-55">
                    {idx + 1}
                  </span>
                  {ing ? (
                    <>
                      <GameIcon src={ing.icon} alt={ing.nameZh} size={42} />
                      <span className="mt-1 w-full truncate text-center text-[11px] font-bold text-[#2b1d12]">
                        {ing.nameZh}
                      </span>
                      <span className="absolute right-1 top-1 hidden group-hover:flex h-4 w-4 items-center justify-center rounded-full bg-[#b83b2c] text-white">
                        <Trash2 className="h-2.5 w-2.5" />
                      </span>
                    </>
                  ) : (
                    <span className="text-xs font-medium">空槽</span>
                  )}
                </button>
              )
            })}
          </div>

          {/* 实时累计烹饪度数 */}
          <div className="mt-4 rounded-xl border border-[#443528] bg-[#1a1410]/90 p-3">
            <div className="text-[11px] font-bold text-[#a99377]">
              当前锅内累计属性度数
            </div>
            {activeTags.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {activeTags.map(([tag, val]) => (
                  <span
                    key={tag}
                    className={`rounded-md border px-2 py-0.5 text-xs font-bold tabular-nums ${
                      tag === 'monster' && val >= 2
                        ? 'border-[#b94139] bg-[#52211e] text-[#ffb6b0]'
                        : tag === 'inedible'
                          ? 'border-[#8f6a3f] bg-[#3f2f1d] text-[#f2d09c]'
                          : 'border-[#5a4634] bg-[#2c221a] text-[#f2e2c4]'
                    }`}
                  >
                    {TAG_LABELS[tag]} {val}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-[#7c6852]">
                请从右侧点击食材放入锅中（放满 4 格自动出结果）
              </p>
            )}
          </div>

          {/* 快捷体验示例 */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[#9b856a]">试一试：</span>
            {PRESET_EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  onPortablePotChange(ex.portable)
                  onSlotsChange([...ex.items])
                }}
                className="rounded-md border border-[#4e3d2d] bg-[#241c15] px-2 py-0.5 text-[11px] text-[#d8c3a3] hover:border-[#c97a3a] hover:text-[#ffe1ad] transition-colors cursor-pointer"
              >
                {ex.label}
              </button>
            ))}
          </div>
        </div>

        {/* 实时出锅结果卡片 */}
        <div className="dst-parchment rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold text-[#25180f]">
              出锅预测结果
            </h3>
            <span className="text-xs font-bold text-[#6c5339] tabular-nums">
              {filledIds.length} / 4 格
            </span>
          </div>

          {!simulation.isComplete ? (
            <div className="mt-3 rounded-xl border border-dashed border-[#a48a66] bg-[#f7ebd1]/70 p-5 text-center text-sm font-medium text-[#6f573d]">
              还需放入 <strong className="text-[#b54716]">{4 - filledIds.length}</strong>{' '}
              个食材才能开火烹饪
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {simulation.outcomes.length > 1 && (
                <div className="flex items-start gap-2 rounded-xl border border-[#c87928] bg-[#fce7bd] p-2.5 text-xs font-semibold text-[#7a3f06]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    命中 {simulation.outcomes.length} 道同优先级料理（P
                    {simulation.outcomes[0].recipe.priority}），每次烹饪将按以下概率随机产出：
                  </span>
                </div>
              )}

              {simulation.outcomes.map(({ recipe, probability }) => {
                const cookSec = isPortablePot
                  ? Math.round(recipe.cookTimeSec * 0.8)
                  : recipe.cookTimeSec
                return (
                  <div
                    key={recipe.id}
                    onClick={() => onInspectRecipe(recipe)}
                    className="group rounded-xl border-2 border-[#8c6b47] bg-[#fbf1db] p-3.5 hover:border-[#c95724] transition-colors cursor-pointer"
                  >
                    <div className="flex items-start gap-3">
                      <GameIcon
                        src={recipe.icon}
                        alt={recipe.nameZh}
                        size={54}
                        slot
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-display text-xl font-bold text-[#24170e] group-hover:text-[#b24515]">
                            {recipe.nameZh}
                          </h4>
                          <span
                            className={`rounded-md px-2 py-0.5 text-xs font-extrabold tabular-nums ${
                              probability < 1
                                ? 'bg-[#d9622b] text-white'
                                : 'bg-[#3f6f2e] text-[#f2ffe8]'
                            }`}
                          >
                            {Math.round(probability * 1000) / 10}% 出锅
                          </span>
                        </div>

                        <p className="text-xs text-[#6f573f]">
                          {recipe.nameEn} · 优先级 P{recipe.priority} · 耗时{' '}
                          {cookSec}s · 保质期 {formatPerish(recipe.perishDays)}
                        </p>

                        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-bold tabular-nums text-[#2c1e12]">
                          <span className="inline-flex items-center gap-1">
                            <GameIcon src="icons/ui/health.png" alt="生命" size={16} />
                            {formatStat(recipe.health)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <GameIcon src="icons/ui/hunger.png" alt="饥饿" size={16} />
                            {formatStat(recipe.hunger)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <GameIcon src="icons/ui/sanity.png" alt="理智" size={16} />
                            {formatStat(recipe.sanity)}
                          </span>
                        </div>

                        {recipe.specialEffect && (
                          <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-[#8c490e]">
                            <Sparkles className="h-3.5 w-3.5 shrink-0" />
                            {recipe.specialEffect}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}

              {/* 所有命中候选料理与优先级对比 */}
              {simulation.matchedRecipes.length > 1 && (
                <div className="rounded-xl border border-[#b69c77] bg-[#f4e5c7] p-3">
                  <div className="text-xs font-bold text-[#5d462e]">
                    本次组合满足的全部候选食谱（按优先级竞争）：
                  </div>
                  <div className="mt-2 space-y-1">
                    {simulation.matchedRecipes.map((r) => {
                      const isWinner =
                        r.priority === simulation.outcomes[0]?.recipe.priority
                      return (
                        <div
                          key={r.id}
                          onClick={() => onInspectRecipe(r)}
                          className={`flex items-center justify-between rounded-lg px-2 py-1 text-xs cursor-pointer ${
                            isWinner
                              ? 'bg-[#e6c993] font-bold text-[#2b1b0e]'
                              : 'text-[#6c553d] hover:bg-[#ebd7b1]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5">
                            <GameIcon src={r.icon} alt={r.nameZh} size={20} />
                            <span>{r.nameZh}</span>
                            {isWinner && (
                              <span className="rounded bg-[#9d4319] px-1.5 py-0.2 text-[10px] text-white">
                                胜出
                              </span>
                            )}
                          </span>
                          <span className="tabular-nums font-semibold">
                            优先级 {r.priority}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 右侧（7 栏）：可搜索、可分类的 63 种食材图标选择器 */}
      <section className="lg:col-span-7 dst-panel rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h3 className="font-display text-lg font-bold text-[#f7e9cc]">
              点击食材放入烹饪锅
            </h3>
            <p className="text-xs text-[#a99377]">
              {isPotFull
                ? '锅已放满 4 格，点击左侧任意槽位可取出替换'
                : '支持重复放入同一种食材（例如 1 怪物肉 + 3 冰）'}
            </p>
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9a8468]" />
            <input
              type="text"
              value={ingQuery}
              onChange={(e) => setIngQuery(e.target.value)}
              placeholder="筛选食材..."
              className="w-full rounded-lg border border-[#5a4735] bg-[#1a1410] py-1.5 pl-8 pr-3 text-xs text-[#f5e9d2] placeholder:text-[#7f6c56] focus:border-[#d97736] focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setActiveCat('all')}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              activeCat === 'all'
                ? 'bg-[#c95b28] text-[#fff6e8]'
                : 'bg-[#1f1813] text-[#bca78a] hover:bg-[#34281e]'
            }`}
          >
            全部
          </button>
          {INGREDIENT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCat(cat)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                activeCat === cat
                  ? 'bg-[#c95b28] text-[#fff6e8]'
                  : 'bg-[#1f1813] text-[#bca78a] hover:bg-[#34281e]'
              }`}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        <div className="mt-3.5 grid grid-cols-4 sm:grid-cols-6 md:grid-cols-7 gap-2">
          {visibleIngredients.map((ing) => {
            const countInPot = filledIds.filter((x) => x === ing.id).length
            return (
              <button
                key={ing.id}
                type="button"
                disabled={isPotFull}
                onClick={() => addIngredient(ing.id)}
                title={`${ing.nameZh} (${ing.nameEn})`}
                className="group relative flex flex-col items-center rounded-xl border border-[#4a392a] bg-[#211a14] p-2 transition-all hover:border-[#cf7d3a] hover:bg-[#33271d] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {countInPot > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#d9622b] text-[10px] font-extrabold text-white shadow">
                    ×{countInPot}
                  </span>
                )}
                <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#614b36] bg-[#eadbc0] group-hover:bg-[#f7ecd7]">
                  <GameIcon src={ing.icon} alt={ing.nameZh} size={34} />
                </span>
                <span className="mt-1 w-full truncate text-center text-[11px] font-semibold text-[#e6d5b8]">
                  {ing.nameZh}
                </span>
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
