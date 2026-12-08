import { INGREDIENT_MAP, INGREDIENTS } from '../data/ingredients'
import { RECIPES } from '../data/recipes'
import type {
  CookingTag,
  Ingredient,
  IngredientReverseMatch,
  Recipe,
} from '../types/cookbook'

export function normalizeQuery(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\s\-_'’·・,，.。()（）]/g, '')
}

function scoreMatch(query: string, targets: string[]): number {
  if (!query) return 1
  let best = 0
  for (const raw of targets) {
    const t = normalizeQuery(raw)
    if (!t) continue
    if (t === query) return 100
    if (t.startsWith(query)) best = Math.max(best, 80)
    else if (t.includes(query)) best = Math.max(best, 50)
  }
  return best
}

export function searchIngredients(query: string): Ingredient[] {
  const q = normalizeQuery(query)
  if (!q) return INGREDIENTS

  return INGREDIENTS.map((ing) => ({
    ing,
    score: scoreMatch(q, [ing.nameZh, ing.nameEn, ing.id, ...ing.aliases]),
  }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.ing)
}

export function searchRecipes(query: string, pool: Recipe[] = RECIPES): Recipe[] {
  const q = normalizeQuery(query)
  if (!q) return pool

  return pool
    .map((recipe) => {
      const score = scoreMatch(q, [
        recipe.nameZh,
        recipe.nameEn,
        recipe.id,
        ...recipe.aliases,
        recipe.specialEffect ?? '',
      ])
      return { recipe, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.recipe.priority - a.recipe.priority)
    .map((x) => x.recipe)
}

/** 固定占满 4 格、没有空余填充位的特殊料理 */
const NO_FILLER_SLOT_RECIPES = new Set(['shroomcake', 'nightmarepie'])

function violatesRestrictions(ingredient: Ingredient, recipe: Recipe): boolean {
  if (recipe.forbiddenIngredients?.includes(ingredient.id)) return true

  const ingTags = Object.keys(ingredient.tags) as CookingTag[]
  if (recipe.forbiddenTags) {
    for (const forbidden of recipe.forbiddenTags) {
      if ((ingredient.tags[forbidden] ?? 0) > 0) return true
    }
  }

  // 特殊数值上限校验：例如炖兔子要求肉度 < 1，单块 1.0 肉度的大肉无法作为其原料
  if (recipe.id === 'bunnystew' && (ingredient.tags.meat ?? 0) >= 1) return true

  // 骨头汤需要 2 个骨片 + 1 洋葱，第 4 格不能再是不可食用物
  if (
    recipe.id === 'bonesoup' &&
    ingredient.id !== 'boneshard' &&
    (ingredient.tags.inedible ?? 0) > 0
  ) {
    return true
  }

  // 树枝/不可食用物对“最多 1 根树枝”的菜不能当额外填充
  if (
    (recipe.id === 'fishsticks' || recipe.id === 'kabobs') &&
    ingredient.id !== 'twigs' &&
    ingTags.includes('inedible')
  ) {
    return true
  }

  return false
}

/**
 * 单食材分层反查：
 * 1. directRecipes：配方明确指定需要该食材（核心推荐）
 * 2. tagRecipes：利用该食材的属性度数（肉/菜/果/蛋/甜/鱼/乳/冰/怪物等）满足核心条件
 * 3. fillerRecipes：不触发禁忌、可作为锅内剩余空位普通填充物的料理
 */
export function reverseLookupByIngredient(
  ingredientId: string,
  includeWarly = true,
): IngredientReverseMatch | null {
  const ingredient = INGREDIENT_MAP[ingredientId]
  if (!ingredient) return null

  const pool = RECIPES.filter(
    (r) => r.id !== 'wetgoop' && (includeWarly || !r.warlyOnly),
  )

  const ingTags = (Object.keys(ingredient.tags) as CookingTag[]).filter(
    (t) => (ingredient.tags[t] ?? 0) > 0,
  )

  const directRecipes: Recipe[] = []
  const tagRecipes: Recipe[] = []
  const fillerRecipes: Recipe[] = []

  for (const recipe of pool) {
    const isDirect = recipe.requiredIngredients?.includes(ingredient.id) ?? false
    if (isDirect) {
      directRecipes.push(recipe)
      continue
    }

    if (violatesRestrictions(ingredient, recipe)) {
      continue
    }

    const matchesRequiredTag =
      recipe.requiredTags?.some((tag) => ingTags.includes(tag)) ?? false

    if (matchesRequiredTag) {
      tagRecipes.push(recipe)
      continue
    }

    if (!NO_FILLER_SLOT_RECIPES.has(recipe.id)) {
      fillerRecipes.push(recipe)
    }
  }

  const sortHelpful = (a: Recipe, b: Recipe) =>
    Number(a.warlyOnly) - Number(b.warlyOnly) ||
    b.health + b.hunger * 0.5 + b.sanity - (a.health + a.hunger * 0.5 + a.sanity)

  directRecipes.sort(sortHelpful)
  tagRecipes.sort(sortHelpful)
  fillerRecipes.sort(sortHelpful)

  return {
    ingredient,
    directRecipes,
    tagRecipes,
    fillerRecipes,
  }
}
