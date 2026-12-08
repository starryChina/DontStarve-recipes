import { useMemo, useState } from 'react'
import { ArrowLeft, Layers, Sparkles, UtensilsCrossed } from 'lucide-react'
import { CATEGORY_LABELS, TAG_LABELS } from '../data/ingredients'
import { reverseLookupByIngredient } from '../engine/searchEngine'
import type { CookingTag, Recipe } from '../types/cookbook'
import { GameIcon } from './GameIcon'
import { RecipeCard } from './RecipeCard'

interface IngredientReverseViewProps {
  ingredientId: string
  includeWarly: boolean
  onToggleWarly: (val: boolean) => void
  favorites: Set<string>
  onToggleFavorite: (recipeId: string) => void
  onSelectRecipe: (recipe: Recipe) => void
  onLoadToPot: (ingredientIds: string[], portablePot: boolean) => void
  onAddSingleToPot: (ingredientId: string) => void
  onClearIngredient: () => void
}

export function IngredientReverseView({
  ingredientId,
  includeWarly,
  onToggleWarly,
  favorites,
  onToggleFavorite,
  onSelectRecipe,
  onLoadToPot,
  onAddSingleToPot,
  onClearIngredient,
}: IngredientReverseViewProps) {
  const [showFillers, setShowFillers] = useState(false)

  const match = useMemo(
    () => reverseLookupByIngredient(ingredientId, includeWarly),
    [ingredientId, includeWarly],
  )

  if (!match) return null

  const { ingredient, directRecipes, tagRecipes, fillerRecipes } = match
  const tagEntries = (
    Object.entries(ingredient.tags) as [CookingTag, number][]
  ).filter(([, v]) => v > 0)

  return (
    <div className="space-y-6">
      {/* 当前选中单个食材名片 */}
      <div className="dst-parchment rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <GameIcon
              src={ingredient.icon}
              alt={ingredient.nameZh}
              size={60}
              slot
              slotClassName="!border-[#7c5e3f] !bg-[#fbf1db]"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-[#6b5035] px-2 py-0.5 text-[11px] font-bold text-[#fbf0d9]">
                  单食材反查 · {CATEGORY_LABELS[ingredient.category]}
                </span>
                <h2 className="font-display text-2xl font-bold text-[#25180f]">
                  {ingredient.nameZh}
                </h2>
                <span className="text-sm font-medium text-[#6f573f]">
                  {ingredient.nameEn}
                </span>
              </div>

              {/* 精确烹饪度数徽章 */}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {tagEntries.map(([tag, val]) => (
                  <span
                    key={tag}
                    className="rounded-md border border-[#967752] bg-[#f8ecd1] px-2 py-0.5 text-xs font-bold text-[#3f2a15] tabular-nums"
                  >
                    {TAG_LABELS[tag]} {val}
                  </span>
                ))}
              </div>

              {ingredient.note && (
                <p className="mt-2 text-xs font-medium text-[#5c452e]">
                  {ingredient.note}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onAddSingleToPot(ingredient.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#7b3a17] bg-[#c95724] px-3.5 py-2 text-xs font-bold text-[#fff5e8] hover:bg-[#b24717] transition-colors cursor-pointer"
            >
              <UtensilsCrossed className="h-3.5 w-3.5" />
              放进烹饪锅模拟
            </button>
            <button
              type="button"
              onClick={onClearIngredient}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#8c7050] bg-[#ebd8b5] px-3.5 py-2 text-xs font-bold text-[#422e1c] hover:bg-[#dfC496] transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回全部食谱
            </button>
          </div>
        </div>

        {/* 统计与开关栏 */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#b89f79] pt-3 text-xs font-semibold text-[#5a432d]">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              核心指定：<strong className="text-[#9f3f13]">{directRecipes.length}</strong> 道
            </span>
            <span>
              按属性度数参与：<strong className="text-[#25180f]">{tagRecipes.length}</strong> 道
            </span>
            <span>
              可作普通填充物：<strong className="text-[#6b543c]">{fillerRecipes.length}</strong> 道
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeWarly}
                onChange={(e) => onToggleWarly(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#7b4394]"
              />
              包含沃利便携锅专属
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showFillers}
                onChange={(e) => setShowFillers(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#c95724]"
              />
              显示可作为普通填充物的料理
            </label>
          </div>
        </div>
      </div>

      {/* 第一区：明确指定用到该食材 */}
      <section>
        <div className="mb-3 flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-[#f09b42]" />
          <h3 className="font-display text-xl font-bold text-[#f7e9cc]">
            核心指定料理（{directRecipes.length}）
          </h3>
          <span className="text-xs text-[#a89275]">
            配方直接点名要求「{ingredient.nameZh}」的专属/必选料理
          </span>
        </div>

        {directRecipes.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {directRecipes.map((recipe) => (
              <RecipeCard
                key={recipe.id}
                recipe={recipe}
                isFavorite={favorites.has(recipe.id)}
                onToggleFavorite={onToggleFavorite}
                onSelect={onSelectRecipe}
                onLoadToPot={onLoadToPot}
                highlightIngredientId={ingredient.id}
              />
            ))}
          </div>
        ) : (
          <div className="dst-panel rounded-xl p-5 text-sm text-[#b9a384]">
            没有料理强制指定必须放「{ingredient.nameZh}」，它主要凭借自身烹饪度数参与下方料理。
          </div>
        )}
      </section>

      {/* 第二区：按属性/度数参与 */}
      <section>
        <div className="mb-3 flex items-center gap-2">
          <Layers className="h-5 w-5 text-[#d4a54a]" />
          <h3 className="font-display text-xl font-bold text-[#f7e9cc]">
            可按属性度数参与的料理（{tagRecipes.length}）
          </h3>
          <span className="text-xs text-[#a89275]">
            利用「{tagEntries.map(([t]) => TAG_LABELS[t]).join(' / ')}」满足核心条件
          </span>
        </div>

        {tagRecipes.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {tagRecipes.map((recipe) => (
              <RecipeCard
                key={recipe.id}
                recipe={recipe}
                isFavorite={favorites.has(recipe.id)}
                onToggleFavorite={onToggleFavorite}
                onSelect={onSelectRecipe}
                onLoadToPot={onLoadToPot}
                highlightIngredientId={ingredient.id}
              />
            ))}
          </div>
        ) : (
          <div className="dst-panel rounded-xl p-5 text-sm text-[#b9a384]">
            暂无通过属性度数额外匹配的料理。
          </div>
        )}
      </section>

      {/* 第三区：可作为普通填充物（默认折叠，勾选展开） */}
      {showFillers && (
        <section>
          <div className="mb-3 flex items-center gap-2">
            <h3 className="font-display text-xl font-bold text-[#d9c4a3]">
              可作为普通填充物参与（{fillerRecipes.length}）
            </h3>
            <span className="text-xs text-[#9c876c]">
              不触犯该菜禁忌，但需注意不要凑够更高优先级料理条件
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {fillerRecipes.map((recipe) => (
              <RecipeCard
                key={recipe.id}
                recipe={recipe}
                isFavorite={favorites.has(recipe.id)}
                onToggleFavorite={onToggleFavorite}
                onSelect={onSelectRecipe}
                onLoadToPot={onLoadToPot}
                highlightIngredientId={ingredient.id}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
