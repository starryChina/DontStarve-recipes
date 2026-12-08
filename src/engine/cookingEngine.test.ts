import { describe, expect, it } from 'vitest'
import { INGREDIENT_MAP, INGREDIENTS } from '../data/ingredients'
import { RECIPES } from '../data/recipes'
import { simulateCooking } from './cookingEngine'
import {
  reverseLookupByIngredient,
  searchIngredients,
  searchRecipes,
} from './searchEngine'

describe('DST 烹饪锅数据完整性与推荐配方自洽测试', () => {
  it('包含完整 81 道 DST 料理（70 普通锅 + 11 沃利便携锅）', () => {
    const normal = RECIPES.filter((r) => !r.warlyOnly)
    const warly = RECIPES.filter((r) => r.warlyOnly)
    expect(normal.length).toBe(70)
    expect(warly.length).toBe(11)
    expect(INGREDIENTS.length).toBeGreaterThanOrEqual(60)
  })

  it('每道料理的每一组推荐配方都能精准做出该料理且无意外抢锅', () => {
    for (const recipe of RECIPES) {
      expect(recipe.recommendedRecipes.length).toBeGreaterThanOrEqual(1)

      for (const combo of recipe.recommendedRecipes) {
        expect(combo.length, `${recipe.id} 推荐配方必须为 4 格`).toBe(4)
        for (const ingId of combo) {
          expect(
            INGREDIENT_MAP[ingId],
            `${recipe.id} 引用了不存在的食材 ${ingId}`,
          ).toBeDefined()
        }

        const sim = simulateCooking(combo, recipe.warlyOnly)
        expect(sim.isComplete).toBe(true)
        const outcomeIds = sim.outcomes.map((o) => o.recipe.id)
        expect(
          outcomeIds,
          `料理 [${recipe.nameZh}(${recipe.id})] 使用推荐配方 [${combo.join(', ')}] 实际出锅 [${outcomeIds.join(', ')}]`,
        ).toEqual([recipe.id])
      }
    }
  })
})

describe('DST 烹饪锅优先级、冲突概率与锅具切换逻辑', () => {
  it('同优先级并列时平分概率（淡水鱼 + 蛙腿 + 玉米 + 树枝 -> 50% 炸鱼排 / 50% 鱼肉玉米卷）', () => {
    const sim = simulateCooking(['pondfish', 'froglegs', 'corn', 'twigs'], false)
    const ids = sim.outcomes.map((o) => o.recipe.id).sort()
    expect(ids).toEqual(['fishsticks', 'fishtacos'])
    expect(sim.outcomes[0].probability).toBeCloseTo(0.5)
    expect(sim.outcomes[1].probability).toBeCloseTo(0.5)
  })

  it('高优先级胜出：4 大肉出炖肉汤（P0）而不是肉丸（P-1）', () => {
    const sim = simulateCooking(['meat', 'meat', 'meat', 'meat'], false)
    expect(sim.outcomes.map((o) => o.recipe.id)).toEqual(['bonestew'])
  })

  it('1 小肉 + 3 冰出炖兔子，1 大肉 + 3 冰出肉丸', () => {
    const bunny = simulateCooking(['smallmeat', 'ice', 'ice', 'ice'], false)
    expect(bunny.outcomes.map((o) => o.recipe.id)).toEqual(['bunnystew'])

    const meatballs = simulateCooking(['meat', 'ice', 'ice', 'ice'], false)
    expect(meatballs.outcomes.map((o) => o.recipe.id)).toEqual(['meatballs'])
  })

  it('2 怪物肉 + 2 冰在普通锅出怪物千层饼，在沃利便携锅出怪物鞑靼', () => {
    const normal = simulateCooking(
      ['monstermeat', 'monstermeat', 'ice', 'ice'],
      false,
    )
    expect(normal.outcomes.map((o) => o.recipe.id)).toEqual(['monsterlasagna'])

    const portable = simulateCooking(
      ['monstermeat', 'monstermeat', 'ice', 'ice'],
      true,
    )
    expect(portable.outcomes.map((o) => o.recipe.id)).toEqual(['monstertartare'])
  })

  it('4 树枝出蒸树枝（P-5），4 冰出潮湿黏糊（P-10）', () => {
    const twigs = simulateCooking(['twigs', 'twigs', 'twigs', 'twigs'], false)
    expect(twigs.outcomes.map((o) => o.recipe.id)).toEqual(['beefalofeed'])

    const goop = simulateCooking(['ice', 'ice', 'ice', 'ice'], false)
    expect(goop.outcomes.map((o) => o.recipe.id)).toEqual(['wetgoop'])
  })
})

describe('单食材分层反查与双向搜索', () => {
  it('反查火龙果：直接指定命中火龙果派与辣龙椒沙拉', () => {
    const res = reverseLookupByIngredient('dragonfruit', true)
    expect(res).not.toBeNull()
    const directIds = res!.directRecipes.map((r) => r.id)
    expect(directIds).toContain('dragonpie')
    expect(directIds).toContain('dragonchilisalad')

    const noWarly = reverseLookupByIngredient('dragonfruit', false)
    expect(noWarly!.directRecipes.map((r) => r.id)).toEqual(['dragonpie'])
  })

  it('反查大肉：属性匹配含肉丸/炖肉汤/饺子，但不含炖兔子或火龙果派', () => {
    const res = reverseLookupByIngredient('meat', true)!
    const tagIds = res.tagRecipes.map((r) => r.id)
    expect(tagIds).toContain('meatballs')
    expect(tagIds).toContain('bonestew')
    expect(tagIds).toContain('perogies')
    expect(tagIds).not.toContain('bunnystew')
    expect(tagIds).not.toContain('dragonpie')
  })

  it('支持中文、英文、拼音和别名双向搜索', () => {
    expect(searchRecipes('饺子')[0].id).toBe('perogies')
    expect(searchRecipes('jiaozi')[0].id).toBe('perogies')
    expect(searchRecipes('pierogi')[0].id).toBe('perogies')
    expect(searchRecipes('大肉汤')[0].id).toBe('bonestew')
    expect(searchIngredients('hlg')[0].id).toBe('dragonfruit')
    expect(searchIngredients('怪物肉')[0].id).toBe('monstermeat')
  })
})
