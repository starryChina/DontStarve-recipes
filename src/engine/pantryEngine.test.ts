import { describe, expect, it } from 'vitest'
import { simulateCooking } from './cookingEngine'
import {
  analyzePantry,
  deductComboFromPantry,
  PANTRY_PRESETS,
} from './pantryEngine'

describe('多食材冰箱（Pantry）高价值筛选与最省配法引擎', () => {
  it('前期库存能精准算出饺子与肉丸，且每一组 bestCombo 均能实际做出对应料理', () => {
    const pantry = PANTRY_PRESETS[0].items // monstermeat:4, ice:10, bird_egg:3, berries:6, red_cap:3, carrot:2
    const res = analyzePantry(pantry, {
      isPortablePot: false,
      goal: 'balanced',
      hideTraps: true,
    })

    expect(res.craftable.length).toBeGreaterThanOrEqual(3)
    const ids = res.craftable.map((m) => m.recipe.id)
    expect(ids).toContain('perogies')
    expect(ids).toContain('meatballs')
    // 默认隐藏潮湿黏糊与怪物千层饼
    expect(ids).not.toContain('wetgoop')
    expect(ids).not.toContain('monsterlasagna')

    // 校验每条推荐的 bestCombo 丢进真实烹饪锅模拟器确实能出锅
    for (const match of res.craftable) {
      const sim = simulateCooking(match.bestCombo, false)
      expect(sim.isComplete).toBe(true)
      expect(sim.outcomes.map((o) => o.recipe.id)).toContain(match.recipe.id)
      expect(match.maxBatches).toBeGreaterThanOrEqual(1)
    }
  })

  it('按回血目标排序时饺子排在肉丸前面', () => {
    const res = analyzePantry(
      { monstermeat: 2, bird_egg: 2, red_cap: 2, ice: 6 },
      { goal: 'heal', hideTraps: true },
    )
    const perogiesIdx = res.craftable.findIndex((m) => m.recipe.id === 'perogies')
    const meatballsIdx = res.craftable.findIndex((m) => m.recipe.id === 'meatballs')
    expect(perogiesIdx).toBeGreaterThanOrEqual(0)
    expect(meatballsIdx).toBeGreaterThanOrEqual(0)
    expect(perogiesIdx).toBeLessThan(meatballsIdx)
  })

  it('大库存（>12 种食材）走裁剪求解路径仍保持精准且不超时', () => {
    const bigPantry = {
      meat: 3,
      smallmeat: 3,
      monstermeat: 4,
      bird_egg: 4,
      ice: 12,
      berries: 8,
      carrot: 4,
      potato: 4,
      tomato: 4,
      onion: 4,
      garlic: 3,
      honey: 6,
      dragonfruit: 2,
      twigs: 6,
      pondfish: 3,
      froglegs: 3,
    }
    const start = performance.now()
    const res = analyzePantry(bigPantry, {
      isPortablePot: false,
      goal: 'balanced',
      hideTraps: true,
    })
    const elapsed = performance.now() - start

    expect(elapsed).toBeLessThan(500)
    const ids = res.craftable.map((m) => m.recipe.id)
    expect(ids).toContain('perogies')
    expect(ids).toContain('dragonpie')
    expect(ids).toContain('honeyham')
    expect(ids).toContain('bonestew')

    for (const match of res.craftable.slice(0, 10)) {
      const sim = simulateCooking(match.bestCombo, false)
      expect(sim.outcomes.map((o) => o.recipe.id)).toContain(match.recipe.id)
    }
  })

  it('能够检测「只差 1 样食材就能做的高价值料理」', () => {
    // 有怪物肉、红蘑菇、冰，只差 1 个鸡蛋就能做饺子
    const res = analyzePantry(
      { monstermeat: 2, red_cap: 2, ice: 4 },
      { isPortablePot: false, goal: 'heal', hideTraps: true },
    )
    const perogiesNear = res.nearMisses.find((n) => n.recipe.id === 'perogies')
    expect(perogiesNear).toBeDefined()
    expect(perogiesNear?.missingIngredientId).toBe('bird_egg')
  })

  it('做一锅扣减库存能准确减少对应食材数量并清理归零项', () => {
    const next = deductComboFromPantry(
      { monstermeat: 1, ice: 4 },
      ['monstermeat', 'ice', 'ice', 'ice'],
    )
    expect(next).toEqual({ ice: 1 })
  })
})
