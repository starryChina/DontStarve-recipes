import { INGREDIENT_MAP } from '../data/ingredients'
import { RECIPES } from '../data/recipes'
import type {
  CookingTag,
  CookingTagTotals,
  Ingredient,
  IngredientCounts,
  Recipe,
  SimulationOutcome,
  SimulationResult,
} from '../types/cookbook'

export const EMPTY_TAGS: CookingTagTotals = {
  meat: 0,
  veggie: 0,
  fruit: 0,
  egg: 0,
  sweetener: 0,
  fish: 0,
  dairy: 0,
  monster: 0,
  inedible: 0,
  frozen: 0,
  fat: 0,
  magic: 0,
  decoration: 0,
  seed: 0,
  precook: 0,
}

const ALL_TAGS = Object.keys(EMPTY_TAGS) as CookingTag[]

export function computeIngredientStats(ingredientIds: string[]): {
  ingredients: Ingredient[]
  names: IngredientCounts
  totals: CookingTagTotals
} {
  const names: IngredientCounts = {}
  const totals: CookingTagTotals = { ...EMPTY_TAGS }
  const ingredients: Ingredient[] = []

  for (const id of ingredientIds) {
    const ing = INGREDIENT_MAP[id]
    if (!ing) continue
    ingredients.push(ing)
    names[id] = (names[id] ?? 0) + 1
    for (const tag of ALL_TAGS) {
      const val = ing.tags[tag]
      if (val) {
        // 避免 JS 浮点相加误差（如 0.25 + 0.5）
        totals[tag] = Math.round((totals[tag] + val) * 1000) / 1000
      }
    }
  }

  return { ingredients, names, totals }
}

/**
 * 完整 DST 烹饪锅模拟器：
 * - 普通烹饪锅排除 warlyOnly 料理，便携烹饪锅包含全部料理
 * - 当放入恰好 4 个食材时计算所有命中料理，取最高 priority 的集合均分概率
 */
export function simulateCooking(
  ingredientIds: string[],
  isPortablePot = false,
): SimulationResult {
  const { ingredients, names, totals } = computeIngredientStats(ingredientIds)
  const isComplete = ingredients.length === 4

  if (!isComplete) {
    return {
      ingredients,
      totals,
      matchedRecipes: [],
      outcomes: [],
      isComplete: false,
    }
  }

  const candidatePool: Recipe[] = isPortablePot
    ? RECIPES
    : RECIPES.filter((r) => !r.warlyOnly)

  const matchedRecipes = candidatePool
    .filter((recipe) => recipe.test(names, totals))
    .sort((a, b) => b.priority - a.priority || b.hunger - a.hunger)

  if (matchedRecipes.length === 0) {
    return {
      ingredients,
      totals,
      matchedRecipes: [],
      outcomes: [],
      isComplete: true,
    }
  }

  const maxPriority = matchedRecipes[0].priority
  const winners = matchedRecipes.filter((r) => r.priority === maxPriority)
  const probability = 1 / winners.length

  const outcomes: SimulationOutcome[] = winners.map((recipe) => ({
    recipe,
    probability,
  }))

  return {
    ingredients,
    totals,
    matchedRecipes,
    outcomes,
    isComplete: true,
  }
}
