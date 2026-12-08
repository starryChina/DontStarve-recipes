import { useMemo, useState } from 'react'
import { ArrowLeft, Layers, Plus, Sparkles, UtensilsCrossed } from 'lucide-react'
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
  onAddToPantry: (ingredientId: string) => void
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
  onAddToPantry,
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
    <div className="space-y-5">
      {/* 单食材标本信息头 */}
      <div className="dst-plate rounded-[10px] p-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <GameIcon src={ingredient.icon} alt={ingredient.nameZh} size={54} slot />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="rounded px-2 py-0.5 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--accent-teal-soft)',
                    color: 'var(--accent-teal-text)',
                  }}
                >
                  单食材反查 · {CATEGORY_LABELS[ingredient.category]}
                </span>
                <h2 className="font-display text-xl font-bold">
                  {ingredient.nameZh}
                </h2>
                <span
                  className="text-xs font-medium"
                  style={{ color: 'var(--ink-muted)' }}
                  translate="no"
                >
                  {ingredient.nameEn}
                </span>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {tagEntries.map(([tag, val]) => (
                  <span
                    key={tag}
                    className="rounded px-2 py-0.5 text-xs font-semibold tabular-nums"
                    style={{
                      backgroundColor: 'var(--bg-inset)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    {TAG_LABELS[tag]} {val}
                  </span>
                ))}
              </div>

              {ingredient.note && (
                <p
                  className="mt-1.5 text-xs leading-relaxed"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  {ingredient.note}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onAddToPantry(ingredient.id)}
              className="inline-flex items-center gap-1 rounded-[7px] px-3 py-1.5 text-xs font-semibold transition-colors active:scale-[0.97] cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-teal)',
                color: '#ffffff',
              }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>加进冰箱</span>
            </button>
            <button
              type="button"
              onClick={() => onAddSingleToPot(ingredient.id)}
              className="inline-flex items-center gap-1 rounded-[7px] px-3 py-1.5 text-xs font-semibold transition-colors active:scale-[0.97] cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-ember)',
                color: '#ffffff',
              }}
            >
              <UtensilsCrossed className="h-3.5 w-3.5" aria-hidden="true" />
              <span>丢进烹饪锅</span>
            </button>
            <button
              type="button"
              onClick={onClearIngredient}
              className="inline-flex items-center gap-1 rounded-[7px] px-3 py-1.5 text-xs font-semibold transition-colors active:scale-[0.97] cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                border: '1px solid var(--border-strong)',
              }}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>返回列表</span>
            </button>
          </div>
        </div>

        <div
          className="mt-3.5 flex flex-wrap items-center justify-between gap-3 pt-3 text-xs"
          style={{
            borderTop: '1px solid var(--border-subtle)',
            color: 'var(--ink-secondary)',
          }}
        >
          <div className="flex flex-wrap items-center gap-3 tabular-nums">
            <span>
              核心指定：
              <strong style={{ color: 'var(--accent-ember-text)' }}>
                {directRecipes.length}
              </strong>{' '}
              道
            </span>
            <span>
              属性参与：
              <strong style={{ color: 'var(--ink-primary)' }}>
                {tagRecipes.length}
              </strong>{' '}
              道
            </span>
            <span>
              可作填充：
              <strong style={{ color: 'var(--ink-primary)' }}>
                {fillerRecipes.length}
              </strong>{' '}
              道
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeWarly}
                onChange={(e) => onToggleWarly(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--accent-warly)]"
              />
              <span>包含沃利专属</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showFillers}
                onChange={(e) => setShowFillers(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--accent-ember)]"
              />
              <span>显示普通填充物料理</span>
            </label>
          </div>
        </div>
      </div>

      {/* 第一区：核心指定 */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles
            className="h-4 w-4"
            style={{ color: 'var(--accent-ember)' }}
            aria-hidden="true"
          />
          <h3 className="font-display text-base font-bold">
            核心指定料理（{directRecipes.length}）
          </h3>
          <span className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            配方直接点名要求「{ingredient.nameZh}」的专属料理
          </span>
        </div>

        {directRecipes.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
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
          <div
            className="rounded-[8px] p-4 text-xs"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--ink-secondary)',
            }}
          >
            没有料理强制指定必须放「{ingredient.nameZh}」，它主要凭借自身属性度数参与下方料理。
          </div>
        )}
      </section>

      {/* 第二区：按属性参与 */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Layers
            className="h-4 w-4"
            style={{ color: 'var(--accent-teal)' }}
            aria-hidden="true"
          />
          <h3 className="font-display text-base font-bold">
            按属性度数参与（{tagRecipes.length}）
          </h3>
          <span className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            凭借「{tagEntries.map(([t]) => TAG_LABELS[t]).join(' / ')}」满足配方条件
          </span>
        </div>

        {tagRecipes.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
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
          <div
            className="rounded-[8px] p-4 text-xs"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--ink-secondary)',
            }}
          >
            暂无按属性度数额外匹配的料理。
          </div>
        )}
      </section>

      {/* 第三区：填充物 */}
      {showFillers && fillerRecipes.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="font-display text-base font-bold">
            可作普通填充物参与（{fillerRecipes.length}）
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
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
