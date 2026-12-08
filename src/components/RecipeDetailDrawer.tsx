import { useEffect } from 'react'
import {
  AlertTriangle,
  Clock,
  Flame,
  Plus,
  Snowflake,
  Sparkles,
  Star,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import { INGREDIENT_MAP } from '../data/ingredients'
import type { Recipe } from '../types/cookbook'
import { GameIcon } from './GameIcon'
import { FOOD_TYPE_META, formatPerish, formatStat } from './RecipeCard'

interface RecipeDetailDrawerProps {
  recipe: Recipe | null
  isFavorite: boolean
  onClose: () => void
  onToggleFavorite: (recipeId: string) => void
  onLoadToPot: (ingredientIds: string[], portablePot: boolean) => void
  onAddIngredientToPantry: (ingredientId: string) => void
  onSelectIngredient: (ingredientId: string) => void
}

export function RecipeDetailDrawer({
  recipe,
  isFavorite,
  onClose,
  onToggleFavorite,
  onLoadToPot,
  onAddIngredientToPantry,
  onSelectIngredient,
}: RecipeDetailDrawerProps) {
  useEffect(() => {
    if (!recipe) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [recipe, onClose])

  if (!recipe) return null

  const foodMeta = FOOD_TYPE_META[recipe.foodType]
  const canWigfridEat =
    recipe.foodType === 'meat' || recipe.foodType === 'goodies'
  const canWurtEat =
    recipe.foodType === 'veggie' || recipe.foodType === 'goodies'
  const portableCookSec = Math.round(recipe.cookTimeSec * 0.8)
  const zhAliases = recipe.aliases
    .filter((a) => /[\u4e00-\u9fa5]/.test(a))
    .slice(0, 4)

  return (
    <div
      className="fixed inset-0 z-[60] flex justify-end bg-black/60"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="recipe-drawer-title"
    >
      <div
        className="dst-scroll-contain relative flex h-full w-full max-w-xl flex-col overflow-y-auto p-5 sm:p-6"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderLeft: '2px solid var(--border-strong)',
          boxShadow: 'var(--shadow-floating)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶栏动作 */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <GameIcon src={recipe.icon} alt={recipe.nameZh} size={60} slot priority />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="recipe-drawer-title"
                  className="font-display text-2xl font-bold leading-tight"
                >
                  {recipe.nameZh}
                </h2>
                {recipe.warlyOnly && (
                  <span
                    className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-bold"
                    style={{
                      backgroundColor: 'var(--accent-warly)',
                      color: '#ffffff',
                    }}
                  >
                    沃利便携锅专属
                  </span>
                )}
              </div>
              <p
                className="mt-0.5 text-xs font-medium"
                style={{ color: 'var(--ink-secondary)' }}
              >
                <span translate="no">{recipe.nameEn}</span>
                {zhAliases.length > 0 && (
                  <span className="ml-2">俗称：{zhAliases.join(' / ')}</span>
                )}
              </p>

              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
                <span
                  className="rounded px-2 py-0.5"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {foodMeta.label}
                </span>
                {canWigfridEat && (
                  <span
                    className="rounded px-2 py-0.5"
                    style={{
                      backgroundColor: 'var(--accent-crimson-soft)',
                      color: 'var(--accent-crimson-text)',
                    }}
                  >
                    薇格弗德可食
                  </span>
                )}
                {canWurtEat && (
                  <span
                    className="rounded px-2 py-0.5"
                    style={{
                      backgroundColor: 'var(--accent-moss-soft)',
                      color: 'var(--accent-moss-text)',
                    }}
                  >
                    沃特可食
                  </span>
                )}
                {recipe.tempEffect === 'hot' && (
                  <span
                    className="inline-flex items-center gap-1 rounded px-2 py-0.5"
                    style={{
                      backgroundColor: 'var(--accent-ember-soft)',
                      color: 'var(--accent-ember-text)',
                    }}
                  >
                    <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                    升温
                  </span>
                )}
                {recipe.tempEffect === 'cold' && (
                  <span
                    className="inline-flex items-center gap-1 rounded px-2 py-0.5"
                    style={{
                      backgroundColor: 'var(--accent-teal-soft)',
                      color: 'var(--accent-teal-text)',
                    }}
                  >
                    <Snowflake className="h-3.5 w-3.5" aria-hidden="true" />
                    降温
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onToggleFavorite(recipe.id)}
              aria-label={isFavorite ? '取消收藏' : '加入收藏'}
              className="inline-flex items-center gap-1 rounded-[7px] px-2.5 py-1.5 text-xs font-semibold transition-colors active:scale-[0.97] cursor-pointer"
              style={{
                backgroundColor: isFavorite
                  ? 'var(--bg-surface-2)'
                  : 'var(--bg-inset)',
                color: isFavorite ? 'var(--accent-gold)' : 'var(--ink-secondary)',
                border: '1px solid var(--border-strong)',
              }}
            >
              <Star
                className="h-3.5 w-3.5"
                fill={isFavorite ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
              <span>{isFavorite ? '已收藏' : '收藏'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭料理详情"
              className="rounded-[7px] p-1.5 transition-colors active:scale-[0.95] cursor-pointer"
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

        {/* 完整 6 项数值卡片 */}
        <div className="mt-5 grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
          {[
            {
              label: '生命',
              value: formatStat(recipe.health),
              icon: 'icons/ui/health.png',
              danger: recipe.health < 0,
            },
            {
              label: '饥饿',
              value: formatStat(recipe.hunger),
              icon: 'icons/ui/hunger.png',
              danger: false,
            },
            {
              label: '理智',
              value: formatStat(recipe.sanity),
              icon: 'icons/ui/sanity.png',
              danger: recipe.sanity < 0,
            },
            {
              label: '保质期',
              value: formatPerish(recipe.perishDays),
              icon: 'icons/ui/perish.png',
              danger: false,
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-[8px] p-2"
              style={{
                backgroundColor: 'var(--bg-inset)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div
                className="flex items-center justify-center gap-1 text-xs"
                style={{ color: 'var(--ink-secondary)' }}
              >
                <GameIcon src={stat.icon} alt={stat.label} size={14} decorative />
                <span>{stat.label}</span>
              </div>
              <div
                className="mt-1 text-sm font-bold tabular-nums"
                style={{
                  color: stat.danger
                    ? 'var(--accent-crimson-text)'
                    : 'var(--ink-primary)',
                }}
              >
                {stat.value}
              </div>
            </div>
          ))}

          <div
            className="rounded-[8px] p-2"
            style={{
              backgroundColor: 'var(--bg-inset)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div
              className="flex items-center justify-center gap-1 text-xs"
              style={{ color: 'var(--ink-secondary)' }}
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>耗时</span>
            </div>
            <div className="mt-1 text-sm font-bold tabular-nums">
              {recipe.cookTimeSec}s
              <span
                className="block text-[11px] font-normal"
                style={{ color: 'var(--ink-muted)' }}
              >
                大厨 {portableCookSec}s
              </span>
            </div>
          </div>

          <div
            className="rounded-[8px] p-2"
            style={{
              backgroundColor: 'var(--bg-inset)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
              优先级
            </div>
            <div className="mt-1 text-sm font-bold tabular-nums">
              P{recipe.priority}
            </div>
          </div>
        </div>

        {/* 特殊效果说明 */}
        {(recipe.statsNote || recipe.specialEffect) && (
          <div
            className="mt-4 rounded-[8px] p-3 text-sm"
            style={{
              backgroundColor: 'var(--accent-ember-soft)',
              border: '1px solid var(--accent-ember)',
              color: 'var(--accent-ember-text)',
            }}
          >
            <div className="flex items-start gap-2">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                {recipe.statsNote && (
                  <p className="font-semibold">{recipe.statsNote}</p>
                )}
                {recipe.specialEffect && <p>{recipe.specialEffect}</p>}
              </div>
            </div>
          </div>
        )}

        {/* 配方条件与防抢锅禁忌 */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div
            className="rounded-[8px] p-3.5"
            style={{
              backgroundColor: 'var(--bg-inset)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <h3
              className="text-xs font-bold"
              style={{ color: 'var(--ink-secondary)' }}
            >
              配方条件
            </h3>
            <p className="mt-1.5 text-sm font-semibold leading-relaxed">
              {recipe.requirementsText}
            </p>
          </div>

          <div
            className="rounded-[8px] p-3.5"
            style={{
              backgroundColor: 'var(--accent-crimson-soft)',
              border: '1px solid var(--accent-crimson)',
            }}
          >
            <h3
              className="flex items-center gap-1 text-xs font-bold"
              style={{ color: 'var(--accent-crimson-text)' }}
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              禁忌与防抢锅提醒
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed">
              {recipe.restrictionsText ||
                '无特殊禁用食材，注意不要触发更高优先级料理即可。'}
            </p>
          </div>
        </div>

        {/* 高性价比推荐方案 */}
        <div className="mt-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold">高性价比推荐方案</h3>
            <span className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              点击食材可反查，点 + 加入冰箱
            </span>
          </div>

          {recipe.recommendedRecipes.map((combo, index) => (
            <div
              key={index}
              className="rounded-[8px] p-3 space-y-2.5"
              style={{
                backgroundColor: 'var(--bg-inset)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className="text-xs font-bold"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  推荐方案 {index + 1}
                </span>

                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onLoadToPot(combo, recipe.warlyOnly)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-xs font-semibold transition-colors active:scale-[0.97] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-ember)',
                    color: '#ffffff',
                  }}
                >
                  <UtensilsCrossed className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>装入 4 格烹饪锅试煮</span>
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {combo.map((ingId, slotIdx) => {
                  const ing = INGREDIENT_MAP[ingId]
                  if (!ing) return null
                  return (
                    <div
                      key={`${ingId}-${slotIdx}`}
                      className="flex flex-col items-center rounded-[7px] p-2"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onClose()
                          onSelectIngredient(ing.id)
                        }}
                        title={`按「${ing.nameZh}」反查全部料理`}
                        className="flex flex-col items-center w-full cursor-pointer"
                      >
                        <GameIcon
                          src={ing.icon}
                          alt={ing.nameZh}
                          size={32}
                          slot
                          slotClassName="!p-0.5"
                          priority
                        />
                        <span className="mt-1 w-full truncate text-center text-xs font-semibold">
                          {ing.nameZh}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddIngredientToPantry(ing.id)}
                        title={`加入 1 个「${ing.nameZh}」到我的冰箱`}
                        className="mt-1 inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer"
                        style={{
                          backgroundColor: 'var(--accent-teal-soft)',
                          color: 'var(--accent-teal-text)',
                        }}
                      >
                        <Plus className="h-2.5 w-2.5" aria-hidden="true" />
                        <span>加冰箱</span>
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
