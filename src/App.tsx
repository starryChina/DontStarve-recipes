import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDownWideNarrow,
  BookOpen,
  Flame,
  Heart,
  Sparkles,
  Star,
  UtensilsCrossed,
} from 'lucide-react'
import { CrockPotSimulator } from './components/CrockPotSimulator'
import { GameIcon } from './components/GameIcon'
import { IngredientPickerBar } from './components/IngredientPickerBar'
import { IngredientReverseView } from './components/IngredientReverseView'
import { RecipeCard } from './components/RecipeCard'
import { RecipeDetailModal } from './components/RecipeDetailModal'
import { INGREDIENTS } from './data/ingredients'
import { RECIPES } from './data/recipes'
import { searchRecipes } from './engine/searchEngine'
import type { Recipe } from './types/cookbook'

type MainTab = 'atlas' | 'simulator'
type DietFilter = 'all' | 'normal' | 'warly' | 'wigfrid' | 'wurt' | 'favorites'
type EffectFilter = 'all' | 'heal' | 'hunger' | 'sanity' | 'temp' | 'special'
type SortKey = 'default' | 'health' | 'hunger' | 'sanity' | 'perish' | 'cookTime'

const FAVORITES_STORAGE_KEY = 'dst-cookbook-favorites-v1'

function loadFavorites(): Set<string> {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return new Set(parsed.filter((x) => typeof x === 'string'))
  } catch {
    // 忽略隐私模式下 localStorage 异常
  }
  return new Set()
}

export default function App() {
  const [activeTab, setActiveTab] = useState<MainTab>('atlas')
  const [query, setQuery] = useState('')
  const [selectedIngredientId, setSelectedIngredientId] = useState<string | null>(null)
  const [includeWarlyInReverse, setIncludeWarlyInReverse] = useState(true)

  const [dietFilter, setDietFilter] = useState<DietFilter>('all')
  const [effectFilter, setEffectFilter] = useState<EffectFilter>('all')
  const [sortBy, setSortBy] = useState<SortKey>('default')

  const [favorites, setFavorites] = useState<Set<string>>(() => loadFavorites())
  const [detailRecipe, setDetailRecipe] = useState<Recipe | null>(null)

  const [potSlots, setPotSlots] = useState<(string | null)[]>([
    null,
    null,
    null,
    null,
  ])
  const [isPortablePot, setIsPortablePot] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify([...favorites]))
    } catch {
      // ignore storage quota / privacy errors
    }
  }, [favorites])

  const toggleFavorite = (recipeId: string) => {
    setFavorites((prev) => {
      const next = new Set(prev)
      if (next.has(recipeId)) next.delete(recipeId)
      else next.add(recipeId)
      return next
    })
  }

  const handleLoadToPot = (ingredientIds: string[], portablePot: boolean) => {
    const padded: (string | null)[] = [
      ingredientIds[0] ?? null,
      ingredientIds[1] ?? null,
      ingredientIds[2] ?? null,
      ingredientIds[3] ?? null,
    ]
    setPotSlots(padded)
    setIsPortablePot(portablePot)
    setActiveTab('simulator')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleAddSingleToPot = (ingredientId: string) => {
    setPotSlots((prev) => {
      const emptyIdx = prev.findIndex((s) => s === null)
      if (emptyIdx === -1) return [ingredientId, null, null, null]
      const next = [...prev]
      next[emptyIdx] = ingredientId
      return next
    })
    setActiveTab('simulator')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const filteredRecipes = useMemo(() => {
    let list = query.trim() ? searchRecipes(query, RECIPES) : [...RECIPES]

    switch (dietFilter) {
      case 'normal':
        list = list.filter((r) => !r.warlyOnly)
        break
      case 'warly':
        list = list.filter((r) => r.warlyOnly)
        break
      case 'wigfrid':
        list = list.filter(
          (r) => r.foodType === 'meat' || r.foodType === 'goodies',
        )
        break
      case 'wurt':
        list = list.filter(
          (r) => r.foodType === 'veggie' || r.foodType === 'goodies',
        )
        break
      case 'favorites':
        list = list.filter((r) => favorites.has(r.id))
        break
      default:
        break
    }

    switch (effectFilter) {
      case 'heal':
        list = list.filter((r) => r.health >= 30)
        break
      case 'hunger':
        list = list.filter((r) => r.hunger >= 75)
        break
      case 'sanity':
        list = list.filter((r) => r.sanity >= 20)
        break
      case 'temp':
        list = list.filter((r) => r.tempEffect !== 'none')
        break
      case 'special':
        list = list.filter((r) => Boolean(r.specialEffect))
        break
      default:
        break
    }

    if (sortBy !== 'default') {
      list = [...list].sort((a, b) => {
        switch (sortBy) {
          case 'health':
            return b.health - a.health || b.hunger - a.hunger
          case 'hunger':
            return b.hunger - a.hunger || b.health - a.health
          case 'sanity':
            return b.sanity - a.sanity || b.health - a.health
          case 'perish': {
            const pa = a.perishDays === null ? Number.POSITIVE_INFINITY : a.perishDays
            const pb = b.perishDays === null ? Number.POSITIVE_INFINITY : b.perishDays
            return pb - pa
          }
          case 'cookTime':
            return a.cookTimeSec - b.cookTimeSec
          default:
            return 0
        }
      })
    }

    return list
  }, [query, dietFilter, effectFilter, sortBy, favorites])

  const normalCount = useMemo(
    () => RECIPES.filter((r) => !r.warlyOnly).length,
    [],
  )
  const warlyCount = RECIPES.length - normalCount

  return (
    <div className="min-h-screen flex flex-col">
      {/* 顶部导航栏 */}
      <header className="sticky top-0 z-30 border-b-2 border-[#4a392a] bg-[#1a1410]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          {/* 站点标识 */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('atlas')
              setSelectedIngredientId(null)
            }}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <GameIcon
              src="icons/ui/crock_pot.png"
              alt="饥荒烹饪锅"
              size={38}
              slot
              slotClassName="!p-1 !bg-[#ecdcc0]"
            />
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-wide text-[#f9ebd1] group-hover:text-[#ffd285] transition-colors">
                饥荒联机版 · 烹饪图鉴
              </h1>
              <p className="text-[11px] text-[#ad9779]">
                DST 完整版 {RECIPES.length} 道料理 · {INGREDIENTS.length} 种食材反查与模拟器
              </p>
            </div>
          </button>

          {/* 主模式切换 */}
          <nav className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('atlas')}
              className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-3.5 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                activeTab === 'atlas'
                  ? 'border-[#e07b39] bg-[#c95724] text-[#fff6e8] shadow'
                  : 'border-[#4d3c2d] bg-[#282019] text-[#d6c2a3] hover:border-[#8c6744] hover:text-[#fff1d6]'
              }`}
            >
              <BookOpen className="h-4 w-4" />
              食谱图鉴 & 单食材搜索
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('simulator')}
              className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-3.5 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                activeTab === 'simulator'
                  ? 'border-[#e07b39] bg-[#c95724] text-[#fff6e8] shadow'
                  : 'border-[#4d3c2d] bg-[#282019] text-[#d6c2a3] hover:border-[#8c6744] hover:text-[#fff1d6]'
              }`}
            >
              <UtensilsCrossed className="h-4 w-4" />
              烹饪锅模拟器
              {potSlots.some(Boolean) && (
                <span className="rounded-full bg-[#1a1410]/40 px-1.5 py-0.5 text-[10px] tabular-nums">
                  {potSlots.filter(Boolean).length}/4
                </span>
              )}
            </button>
          </nav>
        </div>
      </header>

      {/* 主体内容区 */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:py-6 space-y-5">
        {activeTab === 'atlas' ? (
          <>
            {/* 双向搜索与单食材点选条 */}
            <IngredientPickerBar
              query={query}
              onQueryChange={(val) => {
                setQuery(val)
                if (val.trim() && selectedIngredientId) {
                  setSelectedIngredientId(null)
                }
              }}
              selectedIngredientId={selectedIngredientId}
              onSelectIngredient={(id) => {
                setSelectedIngredientId(id)
                if (id) setQuery('')
              }}
            />

            {/* 选中单个食材时进入分层反查视图；否则展示完整食谱图鉴与多维筛选 */}
            {selectedIngredientId ? (
              <IngredientReverseView
                ingredientId={selectedIngredientId}
                includeWarly={includeWarlyInReverse}
                onToggleWarly={setIncludeWarlyInReverse}
                favorites={favorites}
                onToggleFavorite={toggleFavorite}
                onSelectRecipe={setDetailRecipe}
                onLoadToPot={handleLoadToPot}
                onAddSingleToPot={handleAddSingleToPot}
                onClearIngredient={() => setSelectedIngredientId(null)}
              />
            ) : (
              <>
                {/* 筛选与排序控制台 */}
                <section className="dst-panel rounded-2xl p-3.5 sm:p-4 space-y-3">
                  {/* 第一行：锅具 / 角色忌口 / 收藏 */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'all', label: `全部 (${RECIPES.length})` },
                          { id: 'normal', label: `普通锅 (${normalCount})` },
                          { id: 'warly', label: `沃利专属 (${warlyCount})` },
                          { id: 'wigfrid', label: '薇格弗德(荤)' },
                          { id: 'wurt', label: '沃特(素)' },
                          {
                            id: 'favorites',
                            label: `我的收藏 (${favorites.size})`,
                          },
                        ] as { id: DietFilter; label: string }[]
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setDietFilter(tab.id)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                            dietFilter === tab.id
                              ? tab.id === 'warly'
                                ? 'border-[#b87cd6] bg-[#6c3a85] text-[#f9eaff]'
                                : 'border-[#df813b] bg-[#c95724] text-[#fff6e8]'
                              : 'border-[#4a3a2b] bg-[#1e1712] text-[#cab697] hover:border-[#856544] hover:text-[#f7e9cf]'
                          }`}
                        >
                          {tab.id === 'favorites' && (
                            <Star
                              className="h-3 w-3"
                              fill={
                                dietFilter === 'favorites'
                                  ? 'currentColor'
                                  : 'none'
                              }
                            />
                          )}
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {/* 排序选择器 */}
                    <div className="flex items-center gap-1.5 text-xs">
                      <ArrowDownWideNarrow className="h-3.5 w-3.5 text-[#a99377]" />
                      <label htmlFor="sort-select" className="text-[#a99377]">
                        排序
                      </label>
                      <select
                        id="sort-select"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as SortKey)}
                        className="rounded-lg border border-[#5a4735] bg-[#1a1410] px-2.5 py-1 text-xs font-semibold text-[#f2e2c4] focus:border-[#d97736] focus:outline-none cursor-pointer"
                      >
                        <option value="default">默认推荐</option>
                        <option value="health">最高回血 ↓</option>
                        <option value="hunger">最高饱食 ↓</option>
                        <option value="sanity">最高回理智 ↓</option>
                        <option value="perish">最长保质期 ↓</option>
                        <option value="cookTime">最快烹饪 ↑</option>
                      </select>
                    </div>
                  </div>

                  {/* 第二行：实用功效快筛 */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#3b2e23] pt-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-[#988267]">
                        功效快筛：
                      </span>
                      {(
                        [
                          { id: 'all', label: '不限', icon: null },
                          { id: 'heal', label: '回血神菜 (≥30)', icon: Heart },
                          { id: 'hunger', label: '高饱腹 (≥75)', icon: null },
                          { id: 'sanity', label: '高回San (≥20)', icon: null },
                          { id: 'temp', label: '升温 / 降温', icon: Flame },
                          { id: 'special', label: '特殊效果', icon: Sparkles },
                        ] as const
                      ).map((eff) => {
                        const Icon = eff.icon
                        return (
                          <button
                            key={eff.id}
                            type="button"
                            onClick={() => setEffectFilter(eff.id)}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                              effectFilter === eff.id
                                ? 'bg-[#5a4128] text-[#ffdfa6] border border-[#b87f44]'
                                : 'bg-[#1d1712] text-[#b49f82] border border-transparent hover:bg-[#31251c]'
                            }`}
                          >
                            {Icon && <Icon className="h-3 w-3" />}
                            {eff.label}
                          </button>
                        )
                      })}
                    </div>

                    <div className="text-xs text-[#a99377] tabular-nums">
                      共找到{' '}
                      <strong className="text-[#f8d79c]">
                        {filteredRecipes.length}
                      </strong>{' '}
                      道料理
                    </div>
                  </div>
                </section>

                {/* 料理卡片列表 */}
                {filteredRecipes.length > 0 ? (
                  <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {filteredRecipes.map((recipe) => (
                      <RecipeCard
                        key={recipe.id}
                        recipe={recipe}
                        isFavorite={favorites.has(recipe.id)}
                        onToggleFavorite={toggleFavorite}
                        onSelect={setDetailRecipe}
                        onLoadToPot={handleLoadToPot}
                      />
                    ))}
                  </section>
                ) : (
                  <div className="dst-panel rounded-2xl p-10 text-center">
                    <p className="font-display text-lg font-bold text-[#ecd8b4]">
                      没有找到符合条件的料理
                    </p>
                    <p className="mt-1.5 text-xs text-[#a58f73]">
                      {dietFilter === 'favorites'
                        ? '你还没有收藏任何菜谱，点击任意料理卡片右上角星标即可收藏。'
                        : '试试清空筛选条件，或在上方直接点击单个食材图标按食材反查。'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('')
                        setDietFilter('all')
                        setEffectFilter('all')
                        setSortBy('default')
                      }}
                      className="mt-4 rounded-xl border border-[#8d6138] bg-[#48301c] px-4 py-2 text-xs font-bold text-[#ffe6bc] hover:bg-[#5c3d23] cursor-pointer"
                    >
                      重置所有筛选
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <CrockPotSimulator
            slots={potSlots}
            isPortablePot={isPortablePot}
            onSlotsChange={setPotSlots}
            onPortablePotChange={setIsPortablePot}
            onInspectRecipe={setDetailRecipe}
          />
        )}
      </main>

      {/* 页脚 */}
      <footer className="mt-10 border-t border-[#362a20] bg-[#15100d] py-5 text-center text-xs text-[#8b775f]">
        <div className="mx-auto max-w-7xl px-4">
          饥荒联机版（Don&apos;t Starve Together）烹饪图鉴与模拟器 · 游戏贴图版权归 Klei Entertainment 所有
        </div>
      </footer>

      {/* 料理详情羊皮纸弹窗 */}
      <RecipeDetailModal
        recipe={detailRecipe}
        isFavorite={detailRecipe ? favorites.has(detailRecipe.id) : false}
        onClose={() => setDetailRecipe(null)}
        onToggleFavorite={toggleFavorite}
        onLoadToPot={handleLoadToPot}
        onSelectIngredient={(ingId) => {
          setActiveTab('atlas')
          setSelectedIngredientId(ingId)
          setQuery('')
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }}
      />
    </div>
  )
}
