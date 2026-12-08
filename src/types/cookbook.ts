export type CookingTag =
  | 'meat'
  | 'veggie'
  | 'fruit'
  | 'egg'
  | 'sweetener'
  | 'fish'
  | 'dairy'
  | 'monster'
  | 'inedible'
  | 'frozen'
  | 'fat'
  | 'magic'
  | 'decoration'
  | 'seed'
  | 'precook'

export type IngredientCategory =
  | 'meat'
  | 'fish'
  | 'veggie'
  | 'fruit'
  | 'egg'
  | 'sweet'
  | 'monster'
  | 'filler'

export type FoodType = 'meat' | 'veggie' | 'goodies' | 'roughage' | 'inedible'

export type TempEffect = 'hot' | 'cold' | 'none'

export interface Ingredient {
  id: string
  nameZh: string
  nameEn: string
  aliases: string[]
  category: IngredientCategory
  tags: Partial<Record<CookingTag, number>>
  /** dontstarve.wiki.gg 上对应的 File 文件名 */
  wikiFile: string
  /** 相对于 public/ 的本地图标路径 */
  icon: string
  /** 若为熟食或干货形态，记录同族基础食材 id */
  familyId?: string
  note?: string
}

export type IngredientCounts = Record<string, number>
export type CookingTagTotals = Record<CookingTag, number>

export interface Recipe {
  id: string
  nameZh: string
  nameEn: string
  aliases: string[]
  /** 是否为沃利便携烹饪锅专属料理 */
  warlyOnly: boolean
  foodType: FoodType
  health: number
  hunger: number
  sanity: number
  /** 特殊数值说明（如彩虹糖豆持续回血、牛奶帽缓慢回饥饿、琥珀美食不可食用） */
  statsNote?: string
  /** 保质期（天），null 表示永不腐烂 */
  perishDays: number | null
  /** 基础烹饪时间（秒，便携锅会快 20%） */
  cookTimeSec: number
  priority: number
  tempEffect: TempEffect
  /** 特殊效果说明（升温/降温/发光/防潮/带电攻击/换血换san等） */
  specialEffect?: string
  /** 人话版配方条件 */
  requirementsText: string
  /** 人话版禁忌条件 */
  restrictionsText?: string
  /** 明确指定需要的食材 ID（或同族 ID），用于单食材反查的“核心指定”分层 */
  requiredIngredients?: string[]
  /** 配方显式依赖的核心属性标签，用于单食材反查的“属性参与”分层 */
  requiredTags?: CookingTag[]
  /** 配方明确禁止的属性标签 */
  forbiddenTags?: CookingTag[]
  /** 配方明确禁止的食材 ID */
  forbiddenIngredients?: string[]
  /** 1~2 组高性价比 4 格推荐配方（每项必须是 4 个 Ingredient.id） */
  recommendedRecipes: string[][]
  wikiFile: string
  icon: string
  /** 与 DST preparedfoods.lua 一致的真实锅具判定函数 */
  test: (names: IngredientCounts, tags: CookingTagTotals) => boolean
}

export interface SimulationOutcome {
  recipe: Recipe
  /** 命中概率（0 ~ 1），同优先级多菜命中时均分 */
  probability: number
}

export interface SimulationResult {
  ingredients: Ingredient[]
  totals: CookingTagTotals
  /** 所有满足条件的候选料理（按优先级降序） */
  matchedRecipes: Recipe[]
  /** 最终可能出锅的料理列表（最高优先级集合） */
  outcomes: SimulationOutcome[]
  isComplete: boolean
}

export interface IngredientReverseMatch {
  ingredient: Ingredient
  /** 明确指定用到该食材（或同族）的料理 */
  directRecipes: Recipe[]
  /** 利用该食材的属性度数（如肉度/菜度/果度/蛋度/甜度等）可参与制作的料理 */
  tagRecipes: Recipe[]
  /** 仅作为普通填充物（不被禁用）可塞进锅里的其余料理 */
  fillerRecipes: Recipe[]
}
