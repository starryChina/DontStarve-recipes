import { INGREDIENT_MAP } from '../data/ingredients'
import { RECIPES } from '../data/recipes'
import type {
  CookingTag,
  PantryCraftableMatch,
  PantryMap,
  PantryNearMiss,
  Recipe,
  ValueGoal,
} from '../types/cookbook'
import { simulateCooking } from './cookingEngine'

/**
 * 食材稀缺/获取成本权重（越低越适合作为填充物消耗，越高越倾向保留给专属高价值料理）
 */
export const INGREDIENT_COST: Record<string, number> = {
  // 极廉价常见填充物
  ice: 0.8,
  twigs: 0.9,
  berries: 1.1,
  berries_juicy: 1.1,
  kelp: 1.2,
  monstermeat: 1.4,
  red_cap: 1.4,
  cutlichen: 1.5,
  acorn_cooked: 1.5,
  // 常见基础食材
  carrot: 1.8,
  green_cap: 1.8,
  blue_cap: 1.9,
  smallmeat: 2.0,
  froglegs: 2.0,
  drumstick: 2.0,
  bird_egg: 2.1,
  honey: 2.2,
  cactus_meat: 2.2,
  rock_avocado_fruit_ripe: 2.2,
  batwing: 2.3,
  barnacle: 2.3,
  forgetmelots: 2.3,
  // 农作物与中阶食材
  potato: 2.6,
  tomato: 2.6,
  corn: 2.7,
  pumpkin: 2.8,
  eggplant: 2.8,
  watermelon: 2.8,
  onion: 3.0,
  garlic: 3.0,
  pepper: 3.0,
  asparagus: 3.0,
  pomegranate: 3.2,
  cave_banana: 3.2,
  fig: 3.2,
  durian: 3.2,
  pondfish: 3.2,
  fishmeat_small: 3.2,
  moon_cap: 3.2,
  butterflywings: 3.0,
  moonbutterflywings: 3.5,
  boneshard: 3.0,
  // 高价值肉/海鲜/特殊原料
  meat: 3.8,
  plantmeat: 3.8,
  fishmeat: 4.2,
  mole: 4.5,
  eel: 5.5,
  cactus_flower: 5.0,
  wormlight_lesser: 5.0,
  batnose: 5.5,
  trunk_summer: 6.5,
  dragonfruit: 7.0,
  tallbirdegg: 7.5,
  wormlight: 8.0,
  wobster_sheller_land: 8.5,
  nightmarefuel: 6.0,
  goatmilk: 9.0,
  milkywhites: 9.0,
  refined_dust: 9.5,
  // 极稀有 Boss/顶级食材
  lightninggoathorn: 12.0,
  butter: 12.5,
  royal_jelly: 16.0,
  mandrake: 28.0,
}

export function getIngredientCost(id: string): number {
  return INGREDIENT_COST[id] ?? 3.0
}

/** 实用冰箱预设，方便玩家一键体验多食材高价值筛选 */
export const PANTRY_PRESETS: Array<{
  id: string
  label: string
  hint: string
  items: PantryMap
}> = [
  {
    id: 'early-camp',
    label: '前期开荒冰箱',
    hint: '怪物肉·冰·鸡蛋·浆果·蘑菇',
    items: {
      monstermeat: 4,
      ice: 10,
      bird_egg: 3,
      berries: 6,
      red_cap: 3,
      carrot: 2,
    },
  },
  {
    id: 'farm-harvest',
    label: '农田大丰收',
    hint: '土豆·番茄·洋葱·火龙果·蜂蜜',
    items: {
      potato: 4,
      tomato: 3,
      onion: 3,
      garlic: 2,
      dragonfruit: 2,
      honey: 5,
      twigs: 6,
      meat: 2,
    },
  },
  {
    id: 'boss-prep',
    label: '打 Boss 补给',
    hint: '鱼肉·鸡蛋·绿蘑菇·仙人掌·蜂王浆',
    items: {
      meat: 3,
      monstermeat: 3,
      bird_egg: 4,
      pondfish: 3,
      twigs: 4,
      cactus_meat: 4,
      green_cap: 4,
      ice: 8,
      royal_jelly: 1,
    },
  },
]

const TRAP_RECIPE_IDS = new Set([
  'wetgoop',
  'monsterlasagna',
  'powcake',
  'shroombait',
  'beefalofeed',
  'beefalotreat',
  'dustmeringue',
])

export function isTrapRecipe(recipe: Recipe): boolean {
  if (TRAP_RECIPE_IDS.has(recipe.id)) return true
  if (recipe.foodType === 'inedible' || recipe.foodType === 'roughage') {
    return true
  }
  return (
    recipe.health <= 0 &&
    recipe.hunger <= 20 &&
    recipe.sanity <= 0 &&
    !recipe.specialEffect
  )
}

function comboCost(combo: string[]): number {
  let sum = 0
  for (const id of combo) sum += getIngredientCost(id)
  return Math.round(sum * 10) / 10
}

export function canBuildComboFromPantry(
  combo: string[],
  pantry: PantryMap,
): boolean {
  const needed: Record<string, number> = {}
  for (const id of combo) {
    needed[id] = (needed[id] ?? 0) + 1
    if ((pantry[id] ?? 0) < needed[id]) return false
  }
  return true
}

export function computeMaxBatches(combo: string[], pantry: PantryMap): number {
  const needed: Record<string, number> = {}
  for (const id of combo) {
    needed[id] = (needed[id] ?? 0) + 1
  }
  let batches = Number.POSITIVE_INFINITY
  for (const [id, req] of Object.entries(needed)) {
    const have = pantry[id] ?? 0
    batches = Math.min(batches, Math.floor(have / req))
  }
  return Number.isFinite(batches) ? batches : 0
}

export function computeRecipeValueScore(
  recipe: Recipe,
  goal: ValueGoal,
  ingredientCost: number,
  probability: number,
): number {
  const jellyBonus = recipe.id === 'jellybean' ? 122 : 0
  const effectiveHealth = recipe.health + jellyBonus
  const specialBonus = recipe.specialEffect ? 16 : 0
  const perishBonus =
    recipe.perishDays === null ? 14 : Math.min(recipe.perishDays, 20) * 0.6
  const penalty =
    (recipe.health < 0 ? Math.abs(recipe.health) * 2.4 : 0) +
    (recipe.sanity < 0 ? Math.abs(recipe.sanity) * 1.8 : 0)
  const reliabilityFactor = probability >= 1 ? 1 : 0.65

  let raw = 0
  switch (goal) {
    case 'heal':
      raw =
        effectiveHealth * 3.2 +
        recipe.hunger * 0.25 +
        recipe.sanity * 0.35 +
        specialBonus * 0.4 -
        ingredientCost * 1.4 -
        penalty
      break
    case 'hunger':
      raw =
        recipe.hunger * 2.4 +
        effectiveHealth * 0.5 +
        recipe.sanity * 0.3 -
        ingredientCost * 1.8 -
        penalty
      break
    case 'sanity':
      raw =
        recipe.sanity * 3.6 +
        effectiveHealth * 0.45 +
        recipe.hunger * 0.2 -
        ingredientCost * 1.4 -
        penalty
      break
    case 'perish': {
      const days = recipe.perishDays === null ? 60 : Math.min(recipe.perishDays, 40)
      raw =
        days * 4.5 +
        effectiveHealth * 0.9 +
        recipe.hunger * 0.6 +
        recipe.sanity * 0.8 -
        ingredientCost * 1.2 -
        penalty
      break
    }
    case 'balanced':
    default:
      raw =
        effectiveHealth * 1.45 +
        recipe.hunger * 0.78 +
        recipe.sanity * 1.35 +
        specialBonus +
        perishBonus -
        ingredientCost * 2.1 -
        penalty
      break
  }

  return Math.round(raw * reliabilityFactor * 10) / 10
}

export function deriveValueLabel(
  recipe: Recipe,
  ingredientCost: number,
  isTrap: boolean,
): string {
  if (isTrap) return '陷阱/非食用'
  if (recipe.id === 'jellybean') return '持续回血神品'
  if (recipe.health >= 40) return '回血神菜'
  if (recipe.hunger >= 100) return '超高饱腹'
  if (recipe.sanity >= 33) return '强力回 San'
  if (recipe.specialEffect) return '特殊增益'
  if (recipe.hunger >= 60 && ingredientCost <= 7.5) return '高性价比口粮'
  if (recipe.perishDays === null || recipe.perishDays >= 15) return '耐存远行'
  return '实用料理'
}

/** 枚举从给定候选 ID 池中选 4 个（允许重复，受库存数量限制）的所有组合 */
function enumerateCombos(
  poolIds: string[],
  pantry: PantryMap,
  onCombo: (combo: string[]) => void,
) {
  const n = poolIds.length
  const picked: string[] = ['', '', '', '']

  function dfs(startIdx: number, depth: number, used: Record<string, number>) {
    if (depth === 4) {
      onCombo([picked[0], picked[1], picked[2], picked[3]])
      return
    }
    for (let i = startIdx; i < n; i++) {
      const id = poolIds[i]
      const count = used[id] ?? 0
      if (count >= (pantry[id] ?? 0)) continue
      used[id] = count + 1
      picked[depth] = id
      dfs(i, depth + 1, used)
      used[id] = count
    }
  }

  dfs(0, 0, {})
}

function isIngredientAllowedForRecipe(ingId: string, recipe: Recipe): boolean {
  const ing = INGREDIENT_MAP[ingId]
  if (!ing) return false
  if (recipe.forbiddenIngredients?.includes(ingId)) return false
  if (recipe.forbiddenTags) {
    for (const tag of recipe.forbiddenTags) {
      if ((ing.tags[tag] ?? 0) > 0) return false
    }
  }
  return true
}

/** 为单道菜裁剪最相关的库存子集（最多 10 种，保证快速且找到极省方案） */
function buildPrunedPoolForRecipe(
  recipe: Recipe,
  pantryIdsSortedByCost: string[],
): string[] {
  const selected = new Set<string>()

  // 1. 必选指定食材优先全部纳入
  if (recipe.requiredIngredients) {
    for (const reqId of recipe.requiredIngredients) {
      if (pantryIdsSortedByCost.includes(reqId)) selected.add(reqId)
    }
  }

  // 2. 匹配核心标签的最便宜食材
  if (recipe.requiredTags && recipe.requiredTags.length > 0) {
    for (const tag of recipe.requiredTags) {
      let added = 0
      for (const id of pantryIdsSortedByCost) {
        if (selected.size >= 10) break
        if (!isIngredientAllowedForRecipe(id, recipe)) continue
        const ing = INGREDIENT_MAP[id]
        if ((ing?.tags[tag as CookingTag] ?? 0) > 0) {
          selected.add(id)
          added++
          if (added >= 3) break
        }
      }
    }
  }

  // 3. 补足最便宜的合法填充物（凑满 4 格防抢锅）
  for (const id of pantryIdsSortedByCost) {
    if (selected.size >= 10) break
    if (!isIngredientAllowedForRecipe(id, recipe)) continue
    selected.add(id)
  }

  return [...selected]
}

interface BestComboCandidate {
  combo: string[]
  probability: number
  cost: number
}

function shouldReplaceBest(
  current: BestComboCandidate | undefined,
  next: BestComboCandidate,
): boolean {
  if (!current) return true
  // 优先 100% 确定出锅（不抢锅）
  if (next.probability > current.probability + 0.001) return true
  if (current.probability > next.probability + 0.001) return false
  // 同概率下选最省成本的 4 格组合
  return next.cost < current.cost
}

export interface PantryAnalysisResult {
  totalItems: number
  distinctCount: number
  craftable: PantryCraftableMatch[]
  nearMisses: PantryNearMiss[]
}

/**
 * 多食材冰箱分析引擎：
 * 1. 计算当前库存下所有能实际出锅的料理，并为每道料理找到仅用库存拼出的最省 4 格配法；
 * 2. 结合价值目标排序，支持隐藏陷阱/负收益料理；
 * 3. 额外找出「只差 1 样食材就能解锁」的高价值料理。
 */
export function analyzePantry(
  rawPantry: PantryMap,
  options: {
    isPortablePot?: boolean
    goal?: ValueGoal
    hideTraps?: boolean
  } = {},
): PantryAnalysisResult {
  const { isPortablePot = false, goal = 'balanced', hideTraps = true } = options

  // 清洗非法或数量 <= 0 的条目
  const pantry: PantryMap = {}
  let totalItems = 0
  for (const [id, qty] of Object.entries(rawPantry)) {
    if (INGREDIENT_MAP[id] && qty > 0) {
      const cleanQty = Math.floor(qty)
      pantry[id] = cleanQty
      totalItems += cleanQty
    }
  }

  const distinctIds = Object.keys(pantry).sort(
    (a, b) => getIngredientCost(a) - getIngredientCost(b),
  )

  const bestByRecipe = new Map<string, BestComboCandidate>()

  if (totalItems >= 4) {
    if (distinctIds.length <= 12) {
      // 库存种类 <= 12 时直接全局精确枚举（最多 1365 次模拟，耗时 < 5ms）
      enumerateCombos(distinctIds, pantry, (combo) => {
        const sim = simulateCooking(combo, isPortablePot)
        if (!sim.isComplete || sim.outcomes.length === 0) return
        const cost = comboCost(combo)
        for (const outcome of sim.outcomes) {
          const id = outcome.recipe.id
          const candidate: BestComboCandidate = {
            combo: [...combo],
            probability: outcome.probability,
            cost,
          }
          if (shouldReplaceBest(bestByRecipe.get(id), candidate)) {
            bestByRecipe.set(id, candidate)
          }
        }
      })
    } else {
      // 库存种类 > 12 时按菜谱裁剪最相关子集求解 + 先验校验官方推荐配方
      const candidateRecipes = isPortablePot
        ? RECIPES
        : RECIPES.filter((r) => !r.warlyOnly)

      for (const recipe of candidateRecipes) {
        // 先检查官方推荐配方能否直接用库存做出
        for (const recCombo of recipe.recommendedRecipes) {
          if (!canBuildComboFromPantry(recCombo, pantry)) continue
          const sim = simulateCooking(recCombo, isPortablePot)
          const hit = sim.outcomes.find((o) => o.recipe.id === recipe.id)
          if (hit) {
            const candidate: BestComboCandidate = {
              combo: [...recCombo],
              probability: hit.probability,
              cost: comboCost(recCombo),
            }
            if (shouldReplaceBest(bestByRecipe.get(recipe.id), candidate)) {
              bestByRecipe.set(recipe.id, candidate)
            }
          }
        }

        // 若该菜明确要求某些指定食材而库存一个都没有，直接跳过枚举
        if (
          recipe.requiredIngredients &&
          recipe.requiredIngredients.length > 0 &&
          !recipe.requiredIngredients.some((reqId) => (pantry[reqId] ?? 0) > 0)
        ) {
          continue
        }

        const prunedPool = buildPrunedPoolForRecipe(recipe, distinctIds)
        const prunedTotal = prunedPool.reduce((s, id) => s + (pantry[id] ?? 0), 0)
        if (prunedTotal < 4) continue

        enumerateCombos(prunedPool, pantry, (combo) => {
          const sim = simulateCooking(combo, isPortablePot)
          if (!sim.isComplete) return
          const hit = sim.outcomes.find((o) => o.recipe.id === recipe.id)
          if (!hit) return
          const candidate: BestComboCandidate = {
            combo: [...combo],
            probability: hit.probability,
            cost: comboCost(combo),
          }
          if (shouldReplaceBest(bestByRecipe.get(recipe.id), candidate)) {
            bestByRecipe.set(recipe.id, candidate)
          }
        })
      }
    }
  }

  const recipeById = new Map(RECIPES.map((r) => [r.id, r]))
  const craftable: PantryCraftableMatch[] = []

  for (const [recipeId, best] of bestByRecipe.entries()) {
    const recipe = recipeById.get(recipeId)
    if (!recipe) continue
    const trap = isTrapRecipe(recipe)
    if (hideTraps && trap) continue

    const valueScore = computeRecipeValueScore(
      recipe,
      goal,
      best.cost,
      best.probability,
    )

    craftable.push({
      recipe,
      bestCombo: best.combo,
      probability: best.probability,
      maxBatches: computeMaxBatches(best.combo, pantry),
      ingredientCost: best.cost,
      valueScore,
      isTrap: trap,
      valueLabel: deriveValueLabel(recipe, best.cost, trap),
    })
  }

  craftable.sort(
    (a, b) =>
      Number(a.isTrap) - Number(b.isTrap) ||
      b.valueScore - a.valueScore ||
      b.recipe.health + b.recipe.hunger - (a.recipe.health + a.recipe.hunger),
  )

  // 计算「只差 1 样食材就能做的高价值料理」
  const nearMisses: PantryNearMiss[] = []
  if (totalItems >= 2) {
    const pool = isPortablePot ? RECIPES : RECIPES.filter((r) => !r.warlyOnly)

    for (const recipe of pool) {
      if (bestByRecipe.has(recipe.id)) continue
      if (isTrapRecipe(recipe)) continue
      // 只推荐真正有价值的菜
      const worthShowing =
        recipe.health >= 20 ||
        recipe.hunger >= 60 ||
        recipe.sanity >= 15 ||
        Boolean(recipe.specialEffect)
      if (!worthShowing) continue

      let foundMissing: { missingId: string; combo: string[]; cost: number } | null =
        null

      for (const recCombo of recipe.recommendedRecipes) {
        const missing: string[] = []
        const tempCount: Record<string, number> = {}
        for (const ingId of recCombo) {
          tempCount[ingId] = (tempCount[ingId] ?? 0) + 1
          if ((pantry[ingId] ?? 0) < tempCount[ingId]) {
            missing.push(ingId)
          }
        }
        if (missing.length === 1) {
          const cost = comboCost(recCombo)
          if (!foundMissing || cost < foundMissing.cost) {
            foundMissing = { missingId: missing[0], combo: recCombo, cost }
          }
        }
      }

      if (foundMissing) {
        nearMisses.push({
          recipe,
          missingIngredientId: foundMissing.missingId,
          combo: foundMissing.combo,
          valueScore: computeRecipeValueScore(recipe, goal, foundMissing.cost, 1),
        })
      }
    }

    nearMisses.sort((a, b) => b.valueScore - a.valueScore)
  }

  return {
    totalItems,
    distinctCount: distinctIds.length,
    craftable,
    nearMisses: nearMisses.slice(0, 8),
  }
}

/** 从库存中扣减 1 锅（4 个食材），返回新库存 */
export function deductComboFromPantry(
  pantry: PantryMap,
  combo: string[],
): PantryMap {
  const next: PantryMap = { ...pantry }
  for (const id of combo) {
    const remain = (next[id] ?? 0) - 1
    if (remain <= 0) delete next[id]
    else next[id] = remain
  }
  return next
}
