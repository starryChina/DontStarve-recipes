import { Flame, Snowflake, Star, UtensilsCrossed } from 'lucide-react'
import { INGREDIENT_MAP } from '../data/ingredients'
import type { PantryCraftableMatch, Recipe } from '../types/cookbook'
import { GameIcon } from './GameIcon'

interface RecipeCardProps {
  recipe: Recipe
  isFavorite: boolean
  onToggleFavorite: (recipeId: string) => void
  onSelect: (recipe: Recipe) => void
  onLoadToPot: (ingredientIds: string[], portablePot: boolean) => void
  /** 若处于冰箱库存模式，传入匹配信息（动态最省配法、可做锅数、价值标签） */
  pantryMatch?: PantryCraftableMatch
  onCookBatchFromPantry?: (combo: string[], recipeName: string) => void
  highlightIngredientId?: string
}

export function formatStat(val: number): string {
  if (val > 0) return `+${val}`
  return String(val)
}

export function formatPerish(days: number | null): string {
  if (days === null) return '永不腐烂'
  return `${days} 天`
}

export const FOOD_TYPE_META: Record<
  Recipe['foodType'],
  { label: string; tone: 'crimson' | 'moss' | 'gold' | 'muted' }
> = {
  meat: { label: '肉食', tone: 'crimson' },
  veggie: { label: '素食', tone: 'moss' },
  goodies: { label: '好物', tone: 'gold' },
  roughage: { label: '粗粮', tone: 'muted' },
  inedible: { label: '非食用', tone: 'muted' },
}

export function RecipeCard({
  recipe,
  isFavorite,
  onToggleFavorite,
  onSelect,
  onLoadToPot,
  pantryMatch,
  onCookBatchFromPantry,
  highlightIngredientId,
}: RecipeCardProps) {
  const activeCombo = pantryMatch?.bestCombo ?? recipe.recommendedRecipes[0]
  const foodMeta = FOOD_TYPE_META[recipe.foodType]

  return (
    <article className="dst-plate dst-card-cv flex flex-col justify-between rounded-[9px] p-3.5 transition-colors hover:border-[var(--border-strong)]">
      {/* 头部：图标 + 标题 + 收藏（点击主体按钮展开详情抽屉） */}
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          onClick={() => onSelect(recipe)}
          className="group flex flex-1 min-w-0 items-start gap-2.5 text-left cursor-pointer rounded-[6px]"
        >
          <div className="relative shrink-0">
            <GameIcon src={recipe.icon} alt={recipe.nameZh} size={42} slot />
            {recipe.warlyOnly && (
              <span
                title="沃利便携烹饪锅专属"
                className="absolute -top-1.5 -left-1.5 rounded px-1 py-0.5 text-[11px] font-bold leading-none"
                style={{
                  backgroundColor: 'var(--accent-warly)',
                  color: '#ffffff',
                }}
              >
                大厨
              </span>
            )}
            {recipe.tempEffect === 'hot' && (
              <span
                title="升温料理"
                aria-label="升温料理"
                className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full"
                style={{
                  backgroundColor: 'var(--accent-ember)',
                  color: '#ffffff',
                }}
              >
                <Flame className="h-2.5 w-2.5" aria-hidden="true" />
              </span>
            )}
            {recipe.tempEffect === 'cold' && (
              <span
                title="降温料理"
                aria-label="降温料理"
                className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full"
                style={{
                  backgroundColor: 'var(--accent-teal)',
                  color: '#ffffff',
                }}
              >
                <Snowflake className="h-2.5 w-2.5" aria-hidden="true" />
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="truncate font-display text-[16px] font-bold leading-snug transition-colors group-hover:text-[var(--accent-ember)]">
              {recipe.nameZh}
            </h3>

            {pantryMatch ? (
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <span
                  className="rounded px-1.5 py-0.5 font-bold tabular-nums leading-none"
                  style={{
                    backgroundColor: 'var(--accent-moss-soft)',
                    color: 'var(--accent-moss-text)',
                  }}
                >
                  可做 ×{pantryMatch.maxBatches} 锅
                </span>
                <span
                  className="truncate font-medium"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  {pantryMatch.valueLabel}
                </span>
                {pantryMatch.probability < 1 && (
                  <span
                    className="rounded px-1 py-0.5 text-[11px] font-bold tabular-nums leading-none"
                    style={{
                      backgroundColor: 'var(--accent-ember-soft)',
                      color: 'var(--accent-ember-text)',
                    }}
                  >
                    {Math.round(pantryMatch.probability * 100)}%
                  </span>
                )}
              </div>
            ) : (
              <div
                className="mt-1 flex items-center gap-2 text-xs"
                style={{ color: 'var(--ink-secondary)' }}
              >
                <span>{foodMeta.label}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {formatPerish(recipe.perishDays)}
                </span>
                {recipe.specialEffect && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className="truncate font-medium"
                      style={{ color: 'var(--accent-ember-text)' }}
                    >
                      特效
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onToggleFavorite(recipe.id)}
          aria-label={isFavorite ? `取消收藏 ${recipe.nameZh}` : `收藏 ${recipe.nameZh}`}
          title={isFavorite ? '取消收藏' : '收藏此料理'}
          className="shrink-0 rounded-[6px] p-1.5 transition-colors active:scale-[0.95] cursor-pointer"
          style={{
            color: isFavorite ? 'var(--accent-gold)' : 'var(--ink-muted)',
            backgroundColor: isFavorite ? 'var(--bg-surface-2)' : 'transparent',
          }}
        >
          <Star
            className="h-4 w-4"
            fill={isFavorite ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        </button>
      </div>

      {/* 中部：三维数值条（一眼决策） */}
      <div
        className="mt-2.5 grid grid-cols-3 rounded-[7px] px-1.5 py-1.5 text-xs font-bold tabular-nums"
        style={{
          backgroundColor: 'var(--bg-inset)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div
          className="flex items-center justify-center gap-1"
          style={{
            color:
              recipe.health < 0
                ? 'var(--accent-crimson-text)'
                : recipe.health >= 40
                  ? 'var(--accent-crimson-text)'
                  : 'var(--ink-primary)',
          }}
          title="生命值"
        >
          <GameIcon src="icons/ui/health.png" alt="生命" size={15} decorative />
          <span>{formatStat(recipe.health)}</span>
        </div>

        <div
          className="flex items-center justify-center gap-1"
          style={{
            borderLeft: '1px solid var(--border-subtle)',
            borderRight: '1px solid var(--border-subtle)',
            color:
              recipe.hunger >= 75
                ? 'var(--accent-ember-text)'
                : 'var(--ink-primary)',
          }}
          title="饥饿值"
        >
          <GameIcon src="icons/ui/hunger.png" alt="饥饿" size={15} decorative />
          <span>{formatStat(recipe.hunger)}</span>
        </div>

        <div
          className="flex items-center justify-center gap-1"
          style={{
            color:
              recipe.sanity < 0
                ? 'var(--accent-crimson-text)'
                : recipe.sanity >= 20
                  ? 'var(--accent-teal-text)'
                  : 'var(--ink-primary)',
          }}
          title="理智值"
        >
          <GameIcon src="icons/ui/sanity.png" alt="理智" size={15} decorative />
          <span>{formatStat(recipe.sanity)}</span>
        </div>
      </div>

      {/* 底部：4 格最省配方缩略图 + 入锅 / 做一锅 */}
      {activeCombo && (
        <div
          className="mt-2.5 flex items-center justify-between gap-2 pt-2.5"
          style={{ borderTop: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center gap-1 min-w-0">
            {activeCombo.map((ingId, idx) => {
              const ing = INGREDIENT_MAP[ingId]
              if (!ing) return null
              const isHighlighted = highlightIngredientId === ingId
              return (
                <span
                  key={`${ingId}-${idx}`}
                  title={ing.nameZh}
                  className="dst-well inline-flex h-7 w-7 items-center justify-center rounded-[5px] shrink-0"
                  style={
                    isHighlighted
                      ? {
                          borderColor: 'var(--accent-ember)',
                          boxShadow: '0 0 0 1px var(--accent-ember)',
                        }
                      : undefined
                  }
                >
                  <GameIcon src={ing.icon} alt={ing.nameZh} size={22} />
                </span>
              )
            })}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onLoadToPot(activeCombo, recipe.warlyOnly)}
              title="将这 4 个食材装入右侧烹饪锅精测"
              className="inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-xs font-semibold transition-colors active:scale-[0.97] cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                color: 'var(--ink-primary)',
                border: '1px solid var(--border-strong)',
              }}
            >
              <UtensilsCrossed className="h-3 w-3" aria-hidden="true" />
              <span>入锅</span>
            </button>

            {pantryMatch && onCookBatchFromPantry && (
              <button
                type="button"
                onClick={() =>
                  onCookBatchFromPantry(activeCombo, recipe.nameZh)
                }
                title="从冰箱库存扣减这 4 个食材，模拟做一锅"
                className="rounded-[6px] px-2 py-1 text-xs font-semibold transition-colors active:scale-[0.97] cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-ember)',
                  color: '#ffffff',
                }}
              >
                做一锅
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  )
}
