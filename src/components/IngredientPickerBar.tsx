import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react'
import {
  CATEGORY_LABELS,
  INGREDIENT_CATEGORIES,
  INGREDIENTS,
  TAG_LABELS,
} from '../data/ingredients'
import { searchIngredients } from '../engine/searchEngine'
import type { CookingTag, Ingredient, IngredientCategory } from '../types/cookbook'
import { GameIcon } from './GameIcon'

interface IngredientPickerBarProps {
  query: string
  onQueryChange: (val: string) => void
  selectedIngredientId: string | null
  onSelectIngredient: (id: string | null) => void
}

function summarizeTags(ing: Ingredient): string {
  return (Object.entries(ing.tags) as [CookingTag, number][])
    .filter(([, v]) => v > 0)
    .map(([k, v]) => `${TAG_LABELS[k]}${v}`)
    .join(' · ')
}

export function IngredientPickerBar({
  query,
  onQueryChange,
  selectedIngredientId,
  onSelectIngredient,
}: IngredientPickerBarProps) {
  const [activeCat, setActiveCat] = useState<IngredientCategory | 'all'>('meat')
  const [expanded, setExpanded] = useState(true)

  const matchedIngredients = useMemo(() => {
    if (!query.trim()) return []
    return searchIngredients(query).slice(0, 10)
  }, [query])

  const categoryIngredients = useMemo(() => {
    if (activeCat === 'all') return INGREDIENTS
    return INGREDIENTS.filter((i) => i.category === activeCat)
  }, [activeCat])

  return (
    <section className="dst-panel rounded-2xl p-4 sm:p-5">
      {/* 双向智能搜索栏 */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a99377]" />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="搜单个食材（火龙果 / 蜂蜜 / 怪物肉 / hlg）或料理名（饺子 / 肉丸 / pierogi）..."
            className="w-full rounded-xl border-2 border-[#594635] bg-[#1a1410] py-2.5 pl-10 pr-10 text-sm text-[#f7ecd6] placeholder:text-[#86725b] focus:border-[#d97736] focus:outline-none transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label="清空搜索"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#a99377] hover:bg-[#33271e] hover:text-[#f7ecd6] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-[#5c4836] bg-[#30251c] px-3.5 py-2.5 text-xs font-bold text-[#ead7b7] hover:border-[#a97848] hover:bg-[#3c2e23] transition-colors cursor-pointer shrink-0"
        >
          <span>按单个食材点选 ({INGREDIENTS.length})</span>
          {expanded ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* 当搜索词匹配到单个食材时，浮现快速“按该食材反查”胶囊 */}
      {matchedIngredients.length > 0 && (
        <div className="mt-3 rounded-xl border border-[#5e4730] bg-[#1d1712]/90 p-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-[#c9ab80]">
            <span>命中食材 —— 点击即可按该单个食材反查可做料理：</span>
            {selectedIngredientId && (
              <button
                type="button"
                onClick={() => onSelectIngredient(null)}
                className="text-[#ef8f52] hover:underline cursor-pointer"
              >
                退出单食材反查
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {matchedIngredients.map((ing) => {
              const isSelected = selectedIngredientId === ing.id
              return (
                <button
                  key={ing.id}
                  type="button"
                  onClick={() =>
                    onSelectIngredient(isSelected ? null : ing.id)
                  }
                  className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#e8853a] bg-[#52351f] text-[#fff3de] ring-1 ring-[#e8853a]'
                      : 'border-[#503f2e] bg-[#2a2119] text-[#ead9bc] hover:border-[#b97e46] hover:bg-[#382b20]'
                  }`}
                >
                  <GameIcon src={ing.icon} alt={ing.nameZh} size={24} />
                  <div>
                    <div className="text-xs font-bold leading-none">
                      {ing.nameZh}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#b49d7d]">
                      {summarizeTags(ing)}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* 可折叠的单食材图标选择器 */}
      {expanded && (
        <div className="mt-3.5 border-t border-[#403226] pt-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveCat('all')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                activeCat === 'all'
                  ? 'bg-[#c95b28] text-[#fff6e8]'
                  : 'bg-[#1f1813] text-[#bca78a] hover:bg-[#34281e] hover:text-[#f2e2c6]'
              }`}
            >
              全部 ({INGREDIENTS.length})
            </button>
            {INGREDIENT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCat(cat)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  activeCat === cat
                    ? 'bg-[#c95b28] text-[#fff6e8]'
                    : 'bg-[#1f1813] text-[#bca78a] hover:bg-[#34281e] hover:text-[#f2e2c6]'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-4 sm:grid-cols-6 md:grid-cols-9 lg:grid-cols-11 gap-1.5">
            {categoryIngredients.map((ing) => {
              const isSelected = selectedIngredientId === ing.id
              return (
                <button
                  key={ing.id}
                  type="button"
                  onClick={() =>
                    onSelectIngredient(isSelected ? null : ing.id)
                  }
                  title={`${ing.nameZh} (${ing.nameEn}) — ${summarizeTags(ing)}`}
                  className={`group flex flex-col items-center rounded-xl border p-1.5 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#ee893b] bg-[#53351d] ring-2 ring-[#ee893b]/50 -translate-y-0.5'
                      : 'border-[#463628] bg-[#211a14] hover:border-[#a97848] hover:bg-[#31261d]'
                  }`}
                >
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-lg border ${
                      isSelected
                        ? 'bg-[#fbf0d9] border-[#d97736]'
                        : 'bg-[#e9dac0] border-[#614b36] group-hover:bg-[#f5ead4]'
                    }`}
                  >
                    <GameIcon src={ing.icon} alt={ing.nameZh} size={32} />
                  </span>
                  <span
                    className={`mt-1 w-full truncate text-center text-[11px] font-medium ${
                      isSelected ? 'text-[#ffe5b4] font-bold' : 'text-[#d9c7aa]'
                    }`}
                  >
                    {ing.nameZh}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
