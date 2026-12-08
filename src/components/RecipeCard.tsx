import { Flame, Snowflake, Star, UtensilsCrossed } from 'lucide-react'
import { INGREDIENT_MAP } from '../data/ingredients'
import type { Recipe } from '../types/cookbook'
import { GameIcon } from './GameIcon'

interface RecipeCardProps {
  recipe: Recipe
  isFavorite: boolean
  onToggleFavorite: (recipeId: string) => void
  onSelect: (recipe: Recipe) => void
  onLoadToPot: (ingredientIds: string[], portablePot: boolean) => void
  highlightIngredientId?: string
}

export function formatStat(val: number): string {
  if (val > 0) return `+${val}`
  return String(val)
}

export function formatPerish(days: number | null): string {
  if (days === null) return '永不腐烂'
  if (days >= 1000) return `${days} 天`
  return `${days} 天`
}

export const FOOD_TYPE_META: Record<
  Recipe['foodType'],
  { label: string; className: string }
> = {
  meat: {
    label: '肉食',
    className: 'bg-[#5a2520] text-[#f8c6be] border-[#8b3e35]',
  },
  veggie: {
    label: '素食',
    className: 'bg-[#2a4224] text-[#c7e6b8] border-[#4b723f]',
  },
  goodies: {
    label: '好物',
    className: 'bg-[#4f381c] text-[#f6d99c] border-[#8b6634]',
  },
  roughage: {
    label: '粗粮(牛)',
    className: 'bg-[#3f3526] text-[#dfd0b1] border-[#6d5c42]',
  },
  inedible: {
    label: '非食用',
    className: 'bg-[#352f2b] text-[#c5b7a5] border-[#5b5049]',
  },
}

export function RecipeCard({
  recipe,
  isFavorite,
  onToggleFavorite,
  onSelect,
  onLoadToPot,
  highlightIngredientId,
}: RecipeCardProps) {
  const primaryCombo = recipe.recommendedRecipes[0]
  const foodMeta = FOOD_TYPE_META[recipe.foodType]

  return (
    <article
      onClick={() => onSelect(recipe)}
      className="dst-panel group relative flex flex-col justify-between rounded-xl p-3.5 cursor-pointer transition-all duration-150 hover:border-[#b57a43] hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(0,0,0,0.55)]"
    >
      {/* 顶部：图标 + 标题 + 收藏 */}
      <div className="flex items-start gap-3">
        <div className="relative shrink-0">
          <GameIcon src={recipe.icon} alt={recipe.nameZh} size={46} slot />
          {recipe.warlyOnly && (
            <span
              title="沃利便携烹饪锅专属"
              className="absolute -top-1.5 -left-1.5 rounded bg-[#7b4394] border border-[#c088db] px-1 py-0.5 text-[10px] font-bold leading-none text-[#f9eaff] shadow"
            >
              大厨
            </span>
          )}
          {recipe.tempEffect === 'hot' && (
            <span
              title="升温效果"
              className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#b93e1f] border border-[#f59b6d] text-[#fff2e6] shadow"
            >
              <Flame className="h-3 w-3" />
            </span>
          )}
          {recipe.tempEffect === 'cold' && (
            <span
              title="降温效果"
              className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#2a6b9e] border border-[#8ed0ff] text-[#eef8ff] shadow"
            >
              <Snowflake className="h-3 w-3" />
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1.5">
            <div className="min-w-0">
              <h3 className="truncate font-display text-lg font-bold leading-snug text-[#f7ebd2] group-hover:text-[#ffd285] transition-colors">
                {recipe.nameZh}
              </h3>
              <p className="truncate text-[11px] text-[#a79277]">
                {recipe.nameEn}
              </p>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onToggleFavorite(recipe.id)
              }}
              aria-label={isFavorite ? '取消收藏' : '加入收藏'}
              title={isFavorite ? '取消收藏' : '收藏此菜谱'}
              className={`shrink-0 rounded-md p-1 transition-colors cursor-pointer ${
                isFavorite
                  ? 'text-[#f2b844] bg-[#4a3920]'
                  : 'text-[#847058] hover:text-[#f2b844] hover:bg-[#382c22]'
              }`}
            >
              <Star
                className="h-4 w-4"
                fill={isFavorite ? 'currentColor' : 'none'}
              />
            </button>
          </div>

          {/* 食物类型 + 保质期 + 优先级 */}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span
              className={`rounded border px-1.5 py-0.5 leading-none font-medium ${foodMeta.className}`}
            >
              {foodMeta.label}
            </span>
            <span className="inline-flex items-center gap-0.5 text-[#bda789] tabular-nums">
              <GameIcon src="icons/ui/perish.png" alt="保质期" size={13} />
              {formatPerish(recipe.perishDays)}
            </span>
            <span className="text-[#8d7960] tabular-nums">
              P{recipe.priority}
            </span>
          </div>
        </div>
      </div>

      {/* 中部：三维数值条 */}
      <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-lg bg-[#1c1612]/90 border border-[#3d3024] px-2 py-1.5 text-xs font-semibold tabular-nums">
        <div
          className={`flex items-center justify-center gap-1 ${
            recipe.health < 0
              ? 'text-[#ef7067]'
              : recipe.health >= 40
                ? 'text-[#ff9c94]'
                : 'text-[#e5d5bc]'
          }`}
          title="生命值"
        >
          <GameIcon src="icons/ui/health.png" alt="生命" size={16} />
          <span>{formatStat(recipe.health)}</span>
        </div>
        <div
          className={`flex items-center justify-center gap-1 border-x border-[#352a20] ${
            recipe.hunger >= 75 ? 'text-[#ffd06b]' : 'text-[#e5d5bc]'
          }`}
          title="饥饿值"
        >
          <GameIcon src="icons/ui/hunger.png" alt="饥饿" size={16} />
          <span>{formatStat(recipe.hunger)}</span>
        </div>
        <div
          className={`flex items-center justify-center gap-1 ${
            recipe.sanity < 0
              ? 'text-[#ef7067]'
              : recipe.sanity >= 30
                ? 'text-[#8ec5ff]'
                : 'text-[#e5d5bc]'
          }`}
          title="理智值"
        >
          <GameIcon src="icons/ui/sanity.png" alt="理智" size={16} />
          <span>{formatStat(recipe.sanity)}</span>
        </div>
      </div>

      {/* 配方要点 */}
      <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[#d7c4a5]">
        {recipe.requirementsText}
      </p>

      {/* 底部：4 格推荐食材缩略图 + 一键入锅 */}
      {primaryCombo && (
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#3b2e23] pt-2.5">
          <div className="flex items-center gap-1">
            {primaryCombo.map((ingId, idx) => {
              const ing = INGREDIENT_MAP[ingId]
              if (!ing) return null
              const isHighlighted = highlightIngredientId === ingId
              return (
                <span
                  key={`${ingId}-${idx}`}
                  title={ing.nameZh}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-md border ${
                    isHighlighted
                      ? 'bg-[#f6e4bc] border-[#e88738] ring-2 ring-[#e88738]/60'
                      : 'bg-[#e6d6b5] border-[#614b36]'
                  }`}
                >
                  <GameIcon src={ing.icon} alt={ing.nameZh} size={24} />
                </span>
              )
            })}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onLoadToPot(primaryCombo, recipe.warlyOnly)
            }}
            title="装入 4 格烹饪锅试煮"
            className="inline-flex items-center gap-1 rounded-md border border-[#6a4c32] bg-[#3a2b1f] px-2 py-1 text-[11px] font-medium text-[#f2d7a7] hover:bg-[#523b28] hover:border-[#b97e46] transition-colors cursor-pointer"
          >
            <UtensilsCrossed className="h-3 w-3" />
            入锅
          </button>
        </div>
      )}
    </article>
  )
}
