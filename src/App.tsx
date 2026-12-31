import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Moon,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Sun,
  Undo2,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import { CrockPotSidebar } from './components/CrockPotSidebar'
import { GameIcon } from './components/GameIcon'
import { ImageImportModal } from './components/ImageImportModal'
import { IngredientReverseView } from './components/IngredientReverseView'
import { PantryBar } from './components/PantryBar'
import { RecipeCard } from './components/RecipeCard'
import { RecipeDetailDrawer } from './components/RecipeDetailDrawer'
import { VisionSettingsModal } from './components/VisionSettingsModal'
import { INGREDIENT_MAP } from './data/ingredients'
import { RECIPES } from './data/recipes'
import { simulateCooking } from './engine/cookingEngine'
import {
  loadVisionConfig,
  saveVisionConfig,
  subscribeVisionConfig,
} from './engine/imageRecognizer'
import {
  analyzePantry,
  deductComboFromPantry,
} from './engine/pantryEngine'
import { searchIngredients, searchRecipes } from './engine/searchEngine'
import type {
  PantryMap,
  Recipe,
  ThemeMode,
  ValueGoal,
  VisionApiConfig,
} from './types/cookbook'

type DietFilter = 'all' | 'normal' | 'warly' | 'wigfrid' | 'wurt' | 'favorites'
type EffectFilter = 'all' | 'heal' | 'hunger' | 'sanity' | 'temp' | 'special'
type SortKey = 'default' | 'health' | 'hunger' | 'sanity' | 'perish' | 'cookTime'

const FAVORITES_STORAGE_KEY = 'dst-cookbook-favorites-v1'
const PANTRY_STORAGE_KEY = 'dst-cookbook-pantry-v1'
const THEME_STORAGE_KEY = 'dst-cookbook-theme-v1'

interface ToastMessage {
  id: number
  text: string
  undoLabel?: string
  onUndo?: () => void
}

function loadFavorites(): Set<string> {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((x) => typeof x === 'string'))
    }
  } catch {
    // ignore
  }
  return new Set()
}

function loadPantry(): PantryMap {
  try {
    const raw = localStorage.getItem(PANTRY_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const clean: PantryMap = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (INGREDIENT_MAP[k] && typeof v === 'number' && v > 0) {
        clean[k] = Math.floor(v)
      }
    }
    return clean
  } catch {
    return {}
  }
}

function loadTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY)
    if (raw === 'day' || raw === 'night') return raw
  } catch {
    // ignore
  }
  return 'night'
}

function readInitialUrlState() {
  const params = new URLSearchParams(window.location.search)
  return {
    query: params.get('q') ?? '',
    diet: (params.get('diet') as DietFilter) || 'all',
    effect: (params.get('effect') as EffectFilter) || 'all',
    sort: (params.get('sort') as SortKey) || 'default',
    goal: (params.get('goal') as ValueGoal) || 'balanced',
    ing: params.get('ing') || null,
  }
}

const VALUE_GOAL_TABS: Array<{ id: ValueGoal; label: string }> = [
  { id: 'balanced', label: '综合推荐' },
  { id: 'heal', label: '回血打架' },
  { id: 'hunger', label: '高饱续命' },
  { id: 'sanity', label: '回San理智' },
  { id: 'perish', label: '长保远行' },
]

export default function App() {
  const initialUrl = useMemo(() => readInitialUrlState(), [])

  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme())
  const [query, setQuery] = useState(initialUrl.query)
  const [selectedIngredientId, setSelectedIngredientId] = useState<string | null>(
    initialUrl.ing && INGREDIENT_MAP[initialUrl.ing] ? initialUrl.ing : null,
  )
  const [includeWarlyInReverse, setIncludeWarlyInReverse] = useState(true)

  const [dietFilter, setDietFilter] = useState<DietFilter>(initialUrl.diet)
  const [effectFilter, setEffectFilter] = useState<EffectFilter>(
    initialUrl.effect,
  )
  const [sortBy, setSortBy] = useState<SortKey>(initialUrl.sort)

  // 我的冰箱（多食材库存与价值筛选）
  const [pantry, setPantry] = useState<PantryMap>(() => loadPantry())
  const [valueGoal, setValueGoal] = useState<ValueGoal>(initialUrl.goal)
  const [hideTraps, setHideTraps] = useState(true)
  const [nearMissOpen, setNearMissOpen] = useState(true)

  // 常驻 4 格烹饪锅
  const [potSlots, setPotSlots] = useState<(string | null)[]>([
    null,
    null,
    null,
    null,
  ])
  const [isPortablePot, setIsPortablePot] = useState(false)
  const [mobilePotOpen, setMobilePotOpen] = useState(false)

  // 收藏与详情抽屉
  const [favorites, setFavorites] = useState<Set<string>>(() => loadFavorites())
  const [detailRecipe, setDetailRecipe] = useState<Recipe | null>(null)

  // 识图弹窗与 API 配置
  const [visionConfig, setVisionConfig] = useState<VisionApiConfig>(() =>
    loadVisionConfig(),
  )
  const [visionSettingsOpen, setVisionSettingsOpen] = useState(false)
  const [importImageUrl, setImportImageUrl] = useState<string | null>(null)
  const [pauseAiForCurrentImage, setPauseAiForCurrentImage] = useState(false)

  useEffect(() => subscribeVisionConfig((next) => {
    setVisionConfig(next)
    // 其他标签页修改配置不代表同意上传本页已经打开的截图。
    setPauseAiForCurrentImage(true)
  }), [])

  // 轻量反馈与撤销条
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const headerFileInputRef = useRef<HTMLInputElement>(null)

  const showToast = useCallback(
    (text: string, undo?: { label: string; action: () => void }) => {
      setToast({
        id: Date.now(),
        text,
        undoLabel: undo?.label,
        onUndo: undo?.action,
      })
    },
    [],
  )

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 5000)
    return () => window.clearTimeout(timer)
  }, [toast])

  // 同步主题到 DOM 与 meta theme-color（瞬间切换，无过渡拖影）
  useEffect(() => {
    const root = document.documentElement
    root.classList.add('theme-switching')
    root.dataset.theme = theme
    const meta = document.getElementById('theme-color-meta')
    if (meta) {
      meta.setAttribute('content', theme === 'night' ? '#151412' : '#f2eae0')
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // ignore
    }
    const raf = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        root.classList.remove('theme-switching')
      })
    })
    return () => window.cancelAnimationFrame(raf)
  }, [theme])

  // 持久化收藏与冰箱库存
  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify([...favorites]))
    } catch {
      // ignore
    }
  }, [favorites])

  useEffect(() => {
    try {
      localStorage.setItem(PANTRY_STORAGE_KEY, JSON.stringify(pantry))
    } catch {
      // ignore
    }
  }, [pantry])

  // URL 查询参数同步（深链与刷新保持状态）
  useEffect(() => {
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    if (dietFilter !== 'all') params.set('diet', dietFilter)
    if (effectFilter !== 'all') params.set('effect', effectFilter)
    if (sortBy !== 'default') params.set('sort', sortBy)
    if (valueGoal !== 'balanced') params.set('goal', valueGoal)
    if (selectedIngredientId) params.set('ing', selectedIngredientId)
    const qs = params.toString()
    const nextUrl = qs
      ? `${window.location.pathname}?${qs}`
      : window.location.pathname
    window.history.replaceState(null, '', nextUrl)
  }, [query, dietFilter, effectFilter, sortBy, valueGoal, selectedIngredientId])

  const openImageFileForRecognition = useCallback((file: File) => {
    const objectUrl = URL.createObjectURL(file)
    setVisionConfig(loadVisionConfig())
    setPauseAiForCurrentImage(false)
    setImportImageUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return objectUrl
    })
  }, [])

  const closeImageImport = useCallback(() => {
    setImportImageUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
  }, [])

  // 全局 Ctrl+V 粘贴图片监听（绝不阻断普通文本粘贴） + "/" 快捷键秒搜
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items
      if (!items) return
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file) {
            e.preventDefault()
            openImageFileForRecognition(file)
            return
          }
        }
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement) &&
        !(e.target instanceof HTMLSelectElement)
      ) {
        e.preventDefault()
        searchInputRef.current?.focus()
        searchInputRef.current?.select()
      }
    }

    window.addEventListener('paste', onPaste)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [openImageFileForRecognition])

  // 冰箱库存操作
  const handleAddToPantry = useCallback(
    (id: string, delta = 1) => {
      const ing = INGREDIENT_MAP[id]
      if (!ing) return
      setPantry((prev) => ({
        ...prev,
        [id]: Math.min(999, (prev[id] ?? 0) + delta),
      }))
    },
    [],
  )

  const handleSetPantryQuantity = useCallback((id: string, qty: number) => {
    setPantry((prev) => {
      const next = { ...prev }
      if (qty <= 0) delete next[id]
      else next[id] = Math.min(999, Math.floor(qty))
      return next
    })
  }, [])

  const handleClearPantry = useCallback(() => {
    const snapshot = { ...pantry }
    if (Object.keys(snapshot).length === 0) return
    setPantry({})
    showToast('已清空我的冰箱库存', {
      label: '撤销清空',
      action: () => setPantry(snapshot),
    })
  }, [pantry, showToast])

  const handleApplyPreset = useCallback(
    (items: PantryMap, label: string) => {
      const snapshot = { ...pantry }
      setPantry({ ...items })
      setSelectedIngredientId(null)
      showToast(`已填入「${label}」库存并筛选高价值料理`, {
        label: '撤销',
        action: () => setPantry(snapshot),
      })
    },
    [pantry, showToast],
  )

  const handleConfirmImageImport = useCallback(
    (imported: PantryMap, mode: 'append' | 'replace') => {
      const snapshot = { ...pantry }
      setPantry((prev) => {
        if (mode === 'replace') return { ...imported }
        const next: PantryMap = { ...prev }
        for (const [id, count] of Object.entries(imported)) {
          next[id] = Math.min(999, (next[id] ?? 0) + count)
        }
        return next
      })
      setSelectedIngredientId(null)
      closeImageImport()
      const kindCount = Object.keys(imported).length
      showToast(
        mode === 'replace'
          ? `已用识图结果替换冰箱（${kindCount} 种食材）`
          : `已追加 ${kindCount} 种识图食材到冰箱`,
        {
          label: '撤销导入',
          action: () => setPantry(snapshot),
        },
      )
    },
    [pantry, closeImageImport, showToast],
  )

  const handleCookBatchFromPantry = useCallback(
    (combo: string[], recipeName: string) => {
      const snapshot = { ...pantry }
      setPantry((prev) => deductComboFromPantry(prev, combo))
      showToast(`已扣减 1 锅「${recipeName}」所需食材`, {
        label: '撤销扣减',
        action: () => setPantry(snapshot),
      })
    },
    [pantry, showToast],
  )

  const toggleFavorite = useCallback((recipeId: string) => {
    setFavorites((prev) => {
      const next = new Set(prev)
      if (next.has(recipeId)) next.delete(recipeId)
      else next.add(recipeId)
      return next
    })
  }, [])

  const handleLoadToPot = useCallback(
    (ingredientIds: string[], portablePot: boolean) => {
      setPotSlots([
        ingredientIds[0] ?? null,
        ingredientIds[1] ?? null,
        ingredientIds[2] ?? null,
        ingredientIds[3] ?? null,
      ])
      setIsPortablePot(portablePot)
      if (window.innerWidth < 960) {
        setMobilePotOpen(true)
      }
      showToast('已装入 4 格烹饪锅，可直接查看度数与冲突概率')
    },
    [showToast],
  )

  const handleAddSingleToPot = useCallback((ingredientId: string) => {
    setPotSlots((prev) => {
      const emptyIdx = prev.findIndex((s) => s === null)
      if (emptyIdx === -1) return [ingredientId, null, null, null]
      const next = [...prev]
      next[emptyIdx] = ingredientId
      return next
    })
    if (window.innerWidth < 1024) {
      setMobilePotOpen(true)
    }
  }, [])

  // 搜索框输入命中单个食材时的快捷胶囊
  const matchedSearchIngredients = useMemo(() => {
    if (!query.trim()) return []
    return searchIngredients(query).slice(0, 6)
  }, [query])

  // 冰箱库存分析（是否启用高价值筛选模式：库存总数 >= 4）
  const pantryAnalysis = useMemo(
    () =>
      analyzePantry(pantry, {
        isPortablePot: dietFilter === 'warly' ? true : isPortablePot,
        goal: valueGoal,
        hideTraps,
      }),
    [pantry, dietFilter, isPortablePot, valueGoal, hideTraps],
  )

  const isPantryMode = pantryAnalysis.totalItems >= 4

  // 通用角色/锅具/收藏过滤器
  const passesDietFilter = useCallback(
    (r: Recipe): boolean => {
      switch (dietFilter) {
        case 'normal':
          return !r.warlyOnly
        case 'warly':
          return r.warlyOnly
        case 'wigfrid':
          return r.foodType === 'meat' || r.foodType === 'goodies'
        case 'wurt':
          return r.foodType === 'veggie' || r.foodType === 'goodies'
        case 'favorites':
          return favorites.has(r.id)
        default:
          return true
      }
    },
    [dietFilter, favorites],
  )

  // 冰箱模式下的筛选结果
  const visiblePantryMatches = useMemo(() => {
    if (!isPantryMode) return []
    let list = pantryAnalysis.craftable.filter((m) => passesDietFilter(m.recipe))
    if (query.trim()) {
      const matchedIds = new Set(searchRecipes(query, RECIPES).map((r) => r.id))
      list = list.filter((m) => matchedIds.has(m.recipe.id))
    }
    return list
  }, [isPantryMode, pantryAnalysis.craftable, passesDietFilter, query])

  const visibleNearMisses = useMemo(() => {
    if (!isPantryMode) return []
    return pantryAnalysis.nearMisses.filter((n) => passesDietFilter(n.recipe))
  }, [isPantryMode, pantryAnalysis.nearMisses, passesDietFilter])

  // 图鉴模式下的筛选结果
  const filteredAtlasRecipes = useMemo(() => {
    if (isPantryMode) return []
    let list = query.trim() ? searchRecipes(query, RECIPES) : [...RECIPES]
    list = list.filter(passesDietFilter)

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
  }, [isPantryMode, query, passesDietFilter, effectFilter, sortBy])

  // 移动端底部常驻锅坞实时预览
  const potFilledIds = useMemo(
    () => potSlots.filter((id): id is string => Boolean(id)),
    [potSlots],
  )
  const potPreview = useMemo(
    () => simulateCooking(potFilledIds, isPortablePot),
    [potFilledIds, isPortablePot],
  )

  const hasVisionApi = Boolean(visionConfig.enabled && visionConfig.apiKey.trim())

  return (
    <div className="min-h-screen flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-[6px] focus:px-3 focus:py-1.5 focus:text-xs focus:font-bold"
        style={{ backgroundColor: 'var(--accent-ember)', color: '#ffffff' }}
      >
        跳至主内容
      </a>

      {/* 极简粘性顶栏：站点标识 + 统一命令搜索（带识图入口）+ 昼夜主题切换 */}
      <header
        className="sticky top-0 z-30"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderBottom: '1.5px solid var(--border-subtle)',
        }}
      >
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-3 px-4 py-2.5">
          {/* 站点标识 */}
          <button
            type="button"
            onClick={() => {
              setSelectedIngredientId(null)
              setQuery('')
            }}
            className="flex items-center gap-2.5 text-left shrink-0 cursor-pointer"
          >
            <GameIcon
              src="icons/ui/crock_pot.png"
              alt="饥荒烹饪锅"
              size={30}
              slot
              slotClassName="!p-0.5"
              priority
            />
            <div>
              <h1 className="font-display text-lg font-bold leading-tight tracking-tight">
                饥荒联机版 · 营地食谱
              </h1>
              <p
                className="text-[11px] hidden sm:block"
                style={{ color: 'var(--ink-muted)' }}
              >
                81 道料理 · 冰箱高价值筛选 · Ctrl+V 识图
              </p>
            </div>
          </button>

          {/* 中央统一搜索框 */}
          <div className="order-3 sm:order-2 flex-1 basis-full sm:basis-auto max-w-xl mx-auto">
            <div className="relative flex items-center">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 h-4 w-4"
                style={{ color: 'var(--ink-muted)' }}
              />
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  if (e.target.value.trim() && selectedIngredientId) {
                    setSelectedIngredientId(null)
                  }
                }}
                name="global-cookbook-search"
                autoComplete="off"
                spellCheck={false}
                aria-label="搜索料理名、食材名、拼音或特殊效果"
                placeholder="搜菜名、食材或拼音（如 饺子 / hlg / 怪物肉）… 按 / 聚焦"
                className="w-full rounded-[8px] py-2 pl-9 pr-24 text-sm"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  border: '1.5px solid var(--border-strong)',
                }}
              />

              <div className="absolute right-1.5 flex items-center gap-1">
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="清空搜索词"
                    className="rounded p-1 cursor-pointer"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => headerFileInputRef.current?.click()}
                  title="上传截图或直接按 Ctrl+V 粘贴图片识图"
                  aria-label="上传图片识别食材"
                  className="inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-xs font-semibold transition-colors cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-teal-soft)',
                    color: 'var(--accent-teal-text)',
                  }}
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden md:inline">识图</span>
                </button>
                <input
                  ref={headerFileInputRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  aria-label="从顶栏上传截图进行识图"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) openImageFileForRecognition(file)
                    e.target.value = ''
                  }}
                />
              </div>
            </div>
          </div>

          {/* 右侧：昼夜主题切换 + 识图设置 */}
          <div className="order-2 sm:order-3 ml-auto sm:ml-0 flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                setTheme((prev) => (prev === 'night' ? 'day' : 'night'))
              }
              aria-label={
                theme === 'night' ? '切换为白昼羊皮主题' : '切换为暗夜篝火主题'
              }
              title={
                theme === 'night' ? '切换为白昼羊皮主题' : '切换为暗夜篝火主题'
              }
              className="inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-xs font-semibold transition-colors active:scale-[0.97] cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1.5px solid var(--border-subtle)',
              }}
            >
              {theme === 'night' ? (
                <>
                  <Sun
                    className="h-3.5 w-3.5"
                    style={{ color: 'var(--accent-gold)' }}
                    aria-hidden="true"
                  />
                  <span className="hidden md:inline">白昼羊皮</span>
                </>
              ) : (
                <>
                  <Moon
                    className="h-3.5 w-3.5"
                    style={{ color: 'var(--accent-teal)' }}
                    aria-hidden="true"
                  />
                  <span className="hidden md:inline">暗夜篝火</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setVisionSettingsOpen(true)}
              aria-label="配置可选 AI 视觉识图接口"
              title="配置可选 AI 视觉识图接口"
              className="relative inline-flex items-center gap-1 rounded-[7px] px-2.5 py-1.5 text-xs font-semibold transition-colors active:scale-[0.97] cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1.5px solid var(--border-subtle)',
              }}
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">识图设置</span>
              {hasVisionApi && (
                <span
                  aria-label="已启用 AI 视觉"
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: 'var(--accent-moss)' }}
                />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* 统一单页双栏工作台（>=960px 即启用左右双栏，完美适配 1080p 半屏副屏） */}
      <main
        id="main-content"
        className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 pb-24 min-[960px]:pb-8"
      >
        <div className="grid grid-cols-1 min-[960px]:grid-cols-12 gap-5 items-start">
          {/* 左主栏（8 栏）：我的冰箱库存 + 精简筛选 + 高价值菜谱流 */}
          <div className="min-[960px]:col-span-8 space-y-4 min-w-0">
            {/* 搜索词命中食材时的极速动作条 */}
            {matchedSearchIngredients.length > 0 && !selectedIngredientId && (
              <div
                className="dst-plate rounded-[9px] p-2.5 flex flex-wrap items-center gap-2"
                aria-label="搜索命中的食材"
              >
                <span
                  className="text-xs font-semibold shrink-0"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  命中食材：
                </span>
                {matchedSearchIngredients.map((ing) => (
                  <div
                    key={ing.id}
                    className="inline-flex items-center gap-1 rounded-[6px] p-1"
                    style={{
                      backgroundColor: 'var(--bg-inset)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <GameIcon src={ing.icon} alt={ing.nameZh} size={20} />
                    <span className="text-xs font-semibold px-0.5">
                      {ing.nameZh}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        handleAddToPantry(ing.id, 1)
                        showToast(`已将「${ing.nameZh}」+1 加入我的冰箱`)
                      }}
                      className="rounded px-1.5 py-0.5 text-[11px] font-semibold cursor-pointer"
                      style={{
                        backgroundColor: 'var(--accent-teal-soft)',
                        color: 'var(--accent-teal-text)',
                      }}
                    >
                      +冰箱
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIngredientId(ing.id)
                        setQuery('')
                      }}
                      className="rounded px-1.5 py-0.5 text-[11px] font-semibold cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-surface-2)',
                        color: 'var(--ink-primary)',
                      }}
                    >
                      反查
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* 我的冰箱（多食材库存与识图入口） */}
            <PantryBar
              pantry={pantry}
              onAddIngredient={handleAddToPantry}
              onSetQuantity={handleSetPantryQuantity}
              onApplyPreset={handleApplyPreset}
              onClearPantry={handleClearPantry}
              onInspectIngredient={(id) => {
                setSelectedIngredientId(id)
                setQuery('')
              }}
              onImageFileSelected={openImageFileForRecognition}
            />

            {/* 单食材分层反查视图 OR 主食谱流 */}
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
                onAddToPantry={(id) => {
                  handleAddToPantry(id, 1)
                  const name = INGREDIENT_MAP[id]?.nameZh ?? '食材'
                  showToast(`已将「${name}」+1 加入我的冰箱`)
                }}
                onClearIngredient={() => setSelectedIngredientId(null)}
              />
            ) : isPantryMode ? (
              /* =============== 冰箱库存高价值筛选视图 =============== */
              <div className="space-y-4">
                <section
                  aria-label="高价值料理筛选条"
                  className="flex flex-wrap items-center justify-between gap-2.5 rounded-[9px] px-3.5 py-2.5 dst-plate"
                >
                  <div className="flex flex-wrap items-center gap-1">
                    {VALUE_GOAL_TABS.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setValueGoal(tab.id)}
                        className="rounded-[6px] px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
                        style={
                          valueGoal === tab.id
                            ? {
                                backgroundColor: 'var(--accent-ember)',
                                color: '#ffffff',
                              }
                            : {
                                backgroundColor: 'var(--bg-inset)',
                                color: 'var(--ink-secondary)',
                              }
                        }
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={hideTraps}
                        onChange={(e) => setHideTraps(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--accent-ember)]"
                      />
                      <span style={{ color: 'var(--ink-secondary)' }}>
                        隐藏陷阱菜
                      </span>
                    </label>

                    <label className="sr-only" htmlFor="pantry-diet-select">
                      角色与锅具筛选
                    </label>
                    <select
                      id="pantry-diet-select"
                      value={dietFilter}
                      onChange={(e) =>
                        setDietFilter(e.target.value as DietFilter)
                      }
                      className="rounded-[6px] px-2 py-1 text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-inset)',
                        color: 'var(--ink-primary)',
                        border: '1px solid var(--border-strong)',
                      }}
                    >
                      <option value="all">全部角色/锅具</option>
                      <option value="normal">仅普通锅</option>
                      <option value="warly">沃利专属锅</option>
                      <option value="wigfrid">薇格弗德 (荤)</option>
                      <option value="wurt">沃特 (素)</option>
                      <option value="favorites">我的收藏 ({favorites.size})</option>
                    </select>

                    <span
                      className="font-semibold tabular-nums"
                      style={{ color: 'var(--accent-moss-text)' }}
                    >
                      可做 {visiblePantryMatches.length} 道
                    </span>
                  </div>
                </section>

                {visiblePantryMatches.length > 0 ? (
                  <section
                    aria-label="当前冰箱可做的高价值料理"
                    className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3"
                  >
                    {visiblePantryMatches.map((match) => (
                      <RecipeCard
                        key={match.recipe.id}
                        recipe={match.recipe}
                        pantryMatch={match}
                        isFavorite={favorites.has(match.recipe.id)}
                        onToggleFavorite={toggleFavorite}
                        onSelect={setDetailRecipe}
                        onLoadToPot={handleLoadToPot}
                        onCookBatchFromPantry={handleCookBatchFromPantry}
                      />
                    ))}
                  </section>
                ) : (
                  <div className="dst-plate rounded-[10px] p-8 text-center space-y-2">
                    <p className="font-display text-base font-bold">
                      当前库存组合暂无匹配的高价值料理
                    </p>
                    <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                      可以尝试取消勾选「隐藏陷阱菜」、放宽角色筛选，或补充常见填充物（如冰、浆果、鸡蛋、蔬菜）。
                    </p>
                    <div className="pt-2 flex justify-center gap-2">
                      {hideTraps && (
                        <button
                          type="button"
                          onClick={() => setHideTraps(false)}
                          className="rounded-[7px] px-3 py-1.5 text-xs font-semibold cursor-pointer"
                          style={{
                            backgroundColor: 'var(--bg-surface-2)',
                            border: '1px solid var(--border-strong)',
                          }}
                        >
                          显示全部可做料理
                        </button>
                      )}
                      {dietFilter !== 'all' && (
                        <button
                          type="button"
                          onClick={() => setDietFilter('all')}
                          className="rounded-[7px] px-3 py-1.5 text-xs font-semibold cursor-pointer"
                          style={{
                            backgroundColor: 'var(--accent-ember)',
                            color: '#ffffff',
                          }}
                        >
                          恢复全部角色
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* 只差 1 样食材就能解锁的高价值神菜 */}
                {visibleNearMisses.length > 0 && (
                  <section
                    aria-label="只差 1 样食材即可解锁的高价值料理"
                    className="dst-plate rounded-[10px] p-3.5 space-y-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => setNearMissOpen((v) => !v)}
                      className="flex w-full items-center justify-between text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <Sparkles
                          className="h-4 w-4"
                          style={{ color: 'var(--accent-gold)' }}
                          aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-bold">
                          只差 1 样食材就能解锁的高价值料理（{visibleNearMisses.length}）
                        </h3>
                      </div>
                      {nearMissOpen ? (
                        <ChevronUp className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>

                    {nearMissOpen && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {visibleNearMisses.map((miss) => {
                          const missingIng =
                            INGREDIENT_MAP[miss.missingIngredientId]
                          if (!missingIng) return null
                          return (
                            <div
                              key={miss.recipe.id}
                              className="flex items-center justify-between gap-2 rounded-[8px] p-2.5"
                              style={{
                                backgroundColor: 'var(--bg-inset)',
                                border: '1px solid var(--border-subtle)',
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => setDetailRecipe(miss.recipe)}
                                className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                              >
                                <GameIcon
                                  src={miss.recipe.icon}
                                  alt={miss.recipe.nameZh}
                                  size={34}
                                  slot
                                  slotClassName="!p-0.5"
                                />
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-bold">
                                    {miss.recipe.nameZh}
                                  </div>
                                  <div
                                    className="flex items-center gap-1 text-xs"
                                    style={{ color: 'var(--ink-secondary)' }}
                                  >
                                    <span>差 1 个</span>
                                    <GameIcon
                                      src={missingIng.icon}
                                      alt={missingIng.nameZh}
                                      size={15}
                                    />
                                    <strong style={{ color: 'var(--accent-ember-text)' }}>
                                      {missingIng.nameZh}
                                    </strong>
                                  </div>
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  handleAddToPantry(missingIng.id, 1)
                                  showToast(
                                    `已补入 1 个「${missingIng.nameZh}」，解锁「${miss.recipe.nameZh}」`,
                                  )
                                }}
                                className="inline-flex items-center gap-1 shrink-0 rounded-[6px] px-2.5 py-1.5 text-xs font-semibold transition-colors active:scale-[0.97] cursor-pointer"
                                style={{
                                  backgroundColor: 'var(--accent-teal-soft)',
                                  color: 'var(--accent-teal-text)',
                                  border: '1px solid var(--accent-teal-border)',
                                }}
                              >
                                <Plus className="h-3 w-3" aria-hidden="true" />
                                <span>补 1 个</span>
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </section>
                )}
              </div>
            ) : (
              /* =============== 完整 81 道图鉴极速浏览视图 =============== */
              <div className="space-y-4">
                <section
                  aria-label="食谱筛选与排序条"
                  className="dst-plate flex flex-wrap items-center justify-between gap-2 rounded-[9px] px-3.5 py-2.5"
                >
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: 'all', label: `全部 (${RECIPES.length})` },
                        { id: 'normal', label: '普通锅' },
                        { id: 'warly', label: '沃利专属' },
                        { id: 'wigfrid', label: '女武神(荤)' },
                        { id: 'wurt', label: '沃特(素)' },
                        { id: 'favorites', label: `收藏 (${favorites.size})` },
                      ] as Array<{ id: DietFilter; label: string }>
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setDietFilter(tab.id)}
                        className="rounded-[6px] px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
                        style={
                          dietFilter === tab.id
                            ? {
                                backgroundColor:
                                  tab.id === 'warly'
                                    ? 'var(--accent-warly)'
                                    : 'var(--accent-ember)',
                                color: '#ffffff',
                              }
                            : {
                                backgroundColor: 'var(--bg-inset)',
                                color: 'var(--ink-secondary)',
                              }
                        }
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <label className="sr-only" htmlFor="effect-select">
                      功效筛选
                    </label>
                    <select
                      id="effect-select"
                      value={effectFilter}
                      onChange={(e) =>
                        setEffectFilter(e.target.value as EffectFilter)
                      }
                      className="rounded-[6px] px-2 py-1 text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-inset)',
                        color: 'var(--ink-primary)',
                        border: '1px solid var(--border-strong)',
                      }}
                    >
                      <option value="all">全部功效</option>
                      <option value="heal">回血神菜 (≥30)</option>
                      <option value="hunger">高饱腹 (≥75)</option>
                      <option value="sanity">高回San (≥20)</option>
                      <option value="temp">升温 / 降温</option>
                      <option value="special">特殊增益效果</option>
                    </select>

                    <label className="sr-only" htmlFor="sort-select">
                      排序方式
                    </label>
                    <select
                      id="sort-select"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortKey)}
                      className="rounded-[6px] px-2 py-1 text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-inset)',
                        color: 'var(--ink-primary)',
                        border: '1px solid var(--border-strong)',
                      }}
                    >
                      <option value="default">默认排序</option>
                      <option value="health">回血最高 ↓</option>
                      <option value="hunger">饱食最高 ↓</option>
                      <option value="sanity">回理智最高 ↓</option>
                      <option value="perish">保质期最长 ↓</option>
                      <option value="cookTime">耗时最快 ↑</option>
                    </select>

                    <span
                      className="tabular-nums font-semibold"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      {filteredAtlasRecipes.length} 道
                    </span>
                  </div>
                </section>

                {filteredAtlasRecipes.length > 0 ? (
                  <section
                    aria-label="全部料理图鉴列表"
                    className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3"
                  >
                    {filteredAtlasRecipes.map((recipe) => (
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
                  <div className="dst-plate rounded-[10px] p-10 text-center space-y-2">
                    <p className="font-display text-base font-bold">
                      没有找到符合条件的料理
                    </p>
                    <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                      {dietFilter === 'favorites'
                        ? '收藏夹目前为空，点击任意菜谱卡片右上角的星标即可收藏常用菜。'
                        : '可以清空关键词或重置角色/功效筛选重新查看全部 81 道料理。'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('')
                        setDietFilter('all')
                        setEffectFilter('all')
                        setSortBy('default')
                      }}
                      className="mt-2 rounded-[7px] px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: 'var(--accent-ember)',
                        color: '#ffffff',
                      }}
                    >
                      重置所有筛选
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 右侧常驻栏（桌面端 4 栏）：4 格烹饪锅精测台 */}
          <aside
            aria-label="常驻 4 格烹饪锅精测台"
            className="hidden min-[960px]:block min-[960px]:col-span-4 sticky top-[70px]"
          >
            <CrockPotSidebar
              slots={potSlots}
              isPortablePot={isPortablePot}
              pantry={pantry}
              onSlotsChange={setPotSlots}
              onPortablePotChange={setIsPortablePot}
              onInspectRecipe={setDetailRecipe}
            />
          </aside>
        </div>
      </main>

      {/* 移动端底部常驻烹饪锅停靠坞 */}
      <div
        className="min-[960px]:hidden fixed bottom-0 inset-x-0 z-30 px-3 py-2"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderTop: '1.5px solid var(--border-strong)',
          paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMobilePotOpen(true)}
            className="flex flex-1 min-w-0 items-center gap-2 text-left cursor-pointer"
          >
            <div className="flex items-center gap-1 shrink-0">
              {potSlots.map((id, idx) => {
                const ing = id ? INGREDIENT_MAP[id] : null
                return (
                  <span
                    key={idx}
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-[5px] ${
                      ing ? 'dst-well' : 'dst-well-empty'
                    }`}
                  >
                    {ing && <GameIcon src={ing.icon} alt={ing.nameZh} size={22} />}
                  </span>
                )
              })}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-bold">
                {potPreview.isComplete && potPreview.outcomes[0]
                  ? `出锅：${potPreview.outcomes.map((o) => o.recipe.nameZh).join(' / ')}`
                  : `4 格烹饪锅 (${potFilledIds.length}/4)`}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                点击展开完整试锅面板
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMobilePotOpen(true)}
            className="inline-flex items-center gap-1 rounded-[7px] px-3 py-2 text-xs font-semibold shrink-0 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-ember)',
              color: '#ffffff',
            }}
          >
            <UtensilsCrossed className="h-3.5 w-3.5" aria-hidden="true" />
            <span>烹饪锅</span>
          </button>
        </div>
      </div>

      {/* 移动端底部烹饪锅展开抽屉 */}
      {mobilePotOpen && (
        <div
          className="min-[960px]:hidden fixed inset-0 z-[60] flex items-end bg-black/70"
          onClick={() => setMobilePotOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="4 格烹饪锅面板"
        >
          <div
            className="dst-scroll-contain max-h-[86vh] w-full overflow-y-auto rounded-t-[14px] p-4"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderTop: '2px solid var(--border-strong)',
              paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="font-display text-base font-bold">
                营地 4 格烹饪锅
              </span>
              <button
                type="button"
                onClick={() => setMobilePotOpen(false)}
                aria-label="关闭烹饪锅面板"
                className="rounded-[6px] p-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-secondary)',
                }}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <CrockPotSidebar
              slots={potSlots}
              isPortablePot={isPortablePot}
              pantry={pantry}
              onSlotsChange={setPotSlots}
              onPortablePotChange={setIsPortablePot}
              onInspectRecipe={(r) => {
                setMobilePotOpen(false)
                setDetailRecipe(r)
              }}
            />
          </div>
        </div>
      )}

      {/* 页脚 */}
      <footer
        className="mt-8 py-4 text-center text-xs"
        style={{
          borderTop: '1px solid var(--border-subtle)',
          color: 'var(--ink-muted)',
        }}
      >
        <div className="mx-auto max-w-[1440px] px-4">
          饥荒联机版（<span translate="no">Don&apos;t Starve Together</span>）营地食谱与识图模拟器 · 游戏贴图版权归{' '}
          <span translate="no">Klei Entertainment</span> 所有
        </div>
      </footer>

      {/* 料理详情右侧滑出抽屉 */}
      <RecipeDetailDrawer
        recipe={detailRecipe}
        isFavorite={detailRecipe ? favorites.has(detailRecipe.id) : false}
        onClose={() => setDetailRecipe(null)}
        onToggleFavorite={toggleFavorite}
        onLoadToPot={handleLoadToPot}
        onAddIngredientToPantry={(ingId) => {
          handleAddToPantry(ingId, 1)
          const name = INGREDIENT_MAP[ingId]?.nameZh ?? '食材'
          showToast(`已将「${name}」+1 加入我的冰箱`)
        }}
        onSelectIngredient={(ingId) => {
          setSelectedIngredientId(ingId)
          setQuery('')
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }}
      />

      {/* Ctrl+V / 上传图片识图确认弹窗 */}
      <ImageImportModal
        imageUrl={importImageUrl}
        visionConfig={visionConfig}
        pauseAi={pauseAiForCurrentImage}
        onResumeAi={() => {
          setVisionConfig(loadVisionConfig())
          setPauseAiForCurrentImage(false)
        }}
        onClose={closeImageImport}
        onOpenVisionSettings={() => setVisionSettingsOpen(true)}
        onConfirmImport={handleConfirmImageImport}
      />

      {/* 可选 AI 视觉 API 设置弹窗 */}
      <VisionSettingsModal
        open={visionSettingsOpen}
        config={visionConfig}
        onClose={() => setVisionSettingsOpen(false)}
        onSave={(next) => {
          setVisionConfig(next)
          setPauseAiForCurrentImage(false)
          saveVisionConfig(next)
          showToast(
            next.enabled
              ? '已保存并启用 AI 视觉识图接口'
              : '已切换为本地离线识图模式',
          )
        }}
      />

      {/* 非侵入式 Toast + 撤销动作（满足无障碍 aria-live） */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed bottom-20 min-[960px]:bottom-5 left-4 z-40 flex flex-col gap-2"
      >
        {toast && (
          <div
            className="pointer-events-auto flex items-center gap-3 rounded-[8px] px-3.5 py-2.5 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              color: 'var(--ink-primary)',
              border: '1.5px solid var(--border-strong)',
              boxShadow: 'var(--shadow-floating)',
            }}
          >
            <span>{toast.text}</span>
            {toast.onUndo && toast.undoLabel && (
              <button
                type="button"
                onClick={() => {
                  toast.onUndo?.()
                  setToast(null)
                }}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-bold cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-ember)',
                  color: '#ffffff',
                }}
              >
                <Undo2 className="h-3 w-3" aria-hidden="true" />
                <span>{toast.undoLabel}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
