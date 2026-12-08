export type NonCookableCategory = 'fridge' | 'weapon' | 'tool' | 'armor' | 'resource'

export interface NonCookableItem {
  id: string
  nameZh: string
  category: NonCookableCategory
  wikiFile: string
  icon: string
}

/**
 * 冰箱、背包与快捷栏中常见但不可入烹饪锅的物品负样本（武器、工具、护甲、基础材料与冰箱杂物）。
 * 离线识图命中这些模板时，会自动标记为“非入锅物品”并跳过导入，防止误认成树枝、骨片、大肉等相近食材。
 */
export const NON_COOKABLE_ITEMS: NonCookableItem[] = [
  // ============ 冰箱常见非入锅物 ============
  {
    id: 'seeds',
    nameZh: '种子',
    category: 'fridge',
    wikiFile: 'Seeds.png',
    icon: 'icons/non-cookable/seeds.png',
  },
  {
    id: 'petals',
    nameZh: '花瓣',
    category: 'fridge',
    wikiFile: 'Petals.png',
    icon: 'icons/non-cookable/petals.png',
  },
  {
    id: 'petals_evil',
    nameZh: '深色花瓣',
    category: 'fridge',
    wikiFile: 'Dark Petals.png',
    icon: 'icons/non-cookable/petals_evil.png',
  },
  {
    id: 'spoiled_food',
    nameZh: '腐烂物',
    category: 'fridge',
    wikiFile: 'Rot.png',
    icon: 'icons/non-cookable/spoiled_food.png',
  },
  {
    id: 'lightbulb',
    nameZh: '荧光果',
    category: 'fridge',
    wikiFile: 'Light Bulb.png',
    icon: 'icons/non-cookable/lightbulb.png',
  },
  {
    id: 'heatrock',
    nameZh: '暖石',
    category: 'fridge',
    wikiFile: 'Thermal Stone.png',
    icon: 'icons/non-cookable/heatrock.png',
  },
  {
    id: 'foliage',
    nameZh: '蕨叶',
    category: 'fridge',
    wikiFile: 'Foliage.png',
    icon: 'icons/non-cookable/foliage.png',
  },
  {
    id: 'succulent_picked',
    nameZh: '多肉植物',
    category: 'fridge',
    wikiFile: 'Succulent.png',
    icon: 'icons/non-cookable/succulent_picked.png',
  },

  // ============ 常见武器 ============
  {
    id: 'spear',
    nameZh: '长矛',
    category: 'weapon',
    wikiFile: 'Spear.png',
    icon: 'icons/non-cookable/spear.png',
  },
  {
    id: 'hambat',
    nameZh: '火腿棒',
    category: 'weapon',
    wikiFile: 'Ham Bat.png',
    icon: 'icons/non-cookable/hambat.png',
  },
  {
    id: 'tentaclespike',
    nameZh: '触手尖刺',
    category: 'weapon',
    wikiFile: 'Tentacle Spike.png',
    icon: 'icons/non-cookable/tentaclespike.png',
  },
  {
    id: 'nightsword',
    nameZh: '暗夜剑',
    category: 'weapon',
    wikiFile: 'Dark Sword.png',
    icon: 'icons/non-cookable/nightsword.png',
  },
  {
    id: 'spear_wathgrithr',
    nameZh: '战斗长矛',
    category: 'weapon',
    wikiFile: 'Battle Spear.png',
    icon: 'icons/non-cookable/spear_wathgrithr.png',
  },
  {
    id: 'glasscutter',
    nameZh: '玻璃刀',
    category: 'weapon',
    wikiFile: 'Glass Cutter.png',
    icon: 'icons/non-cookable/glasscutter.png',
  },
  {
    id: 'boomerang',
    nameZh: '回旋镖',
    category: 'weapon',
    wikiFile: 'Boomerang.png',
    icon: 'icons/non-cookable/boomerang.png',
  },
  {
    id: 'whip',
    nameZh: '三尾猫鞭',
    category: 'weapon',
    wikiFile: "Tail o' Three Cats.png",
    icon: 'icons/non-cookable/whip.png',
  },

  // ============ 常见工具与照明 ============
  {
    id: 'axe',
    nameZh: '斧头',
    category: 'tool',
    wikiFile: 'Axe.png',
    icon: 'icons/non-cookable/axe.png',
  },
  {
    id: 'goldenaxe',
    nameZh: '黄金斧头',
    category: 'tool',
    wikiFile: 'Luxury Axe.png',
    icon: 'icons/non-cookable/goldenaxe.png',
  },
  {
    id: 'pickaxe',
    nameZh: '鹤嘴锄',
    category: 'tool',
    wikiFile: 'Pickaxe.png',
    icon: 'icons/non-cookable/pickaxe.png',
  },
  {
    id: 'goldenpickaxe',
    nameZh: '黄金鹤嘴锄',
    category: 'tool',
    wikiFile: 'Opulent Pickaxe.png',
    icon: 'icons/non-cookable/goldenpickaxe.png',
  },
  {
    id: 'shovel',
    nameZh: '铲子',
    category: 'tool',
    wikiFile: 'Shovel.png',
    icon: 'icons/non-cookable/shovel.png',
  },
  {
    id: 'hammer',
    nameZh: '锤子',
    category: 'tool',
    wikiFile: 'Hammer.png',
    icon: 'icons/non-cookable/hammer.png',
  },
  {
    id: 'pitchfork',
    nameZh: '干草叉',
    category: 'tool',
    wikiFile: 'Pitchfork.png',
    icon: 'icons/non-cookable/pitchfork.png',
  },
  {
    id: 'razor',
    nameZh: '剃刀',
    category: 'tool',
    wikiFile: 'Razor.png',
    icon: 'icons/non-cookable/razor.png',
  },
  {
    id: 'torch',
    nameZh: '火把',
    category: 'tool',
    wikiFile: 'Torch.png',
    icon: 'icons/non-cookable/torch.png',
  },
  {
    id: 'lantern',
    nameZh: '提灯',
    category: 'tool',
    wikiFile: 'Lantern.png',
    icon: 'icons/non-cookable/lantern.png',
  },
  {
    id: 'cane',
    nameZh: '步行手杖',
    category: 'tool',
    wikiFile: 'Walking Cane.png',
    icon: 'icons/non-cookable/cane.png',
  },
  {
    id: 'bugnet',
    nameZh: '捕虫网',
    category: 'tool',
    wikiFile: 'Bug Net.png',
    icon: 'icons/non-cookable/bugnet.png',
  },
  {
    id: 'fishingrod',
    nameZh: '钓竿',
    category: 'tool',
    wikiFile: 'Freshwater Fishing Rod.png',
    icon: 'icons/non-cookable/fishingrod.png',
  },

  // ============ 常见护甲与装备 ============
  {
    id: 'armorwood',
    nameZh: '木甲',
    category: 'armor',
    wikiFile: 'Log Suit.png',
    icon: 'icons/non-cookable/armorwood.png',
  },
  {
    id: 'footballhat',
    nameZh: '橄榄球头盔',
    category: 'armor',
    wikiFile: 'Football Helmet.png',
    icon: 'icons/non-cookable/footballhat.png',
  },
  {
    id: 'wathgrithrhat',
    nameZh: '战斗头盔',
    category: 'armor',
    wikiFile: 'Battle Helm.png',
    icon: 'icons/non-cookable/wathgrithrhat.png',
  },
  {
    id: 'minerhat',
    nameZh: '矿工帽',
    category: 'armor',
    wikiFile: 'Miner Hat.png',
    icon: 'icons/non-cookable/minerhat.png',
  },
  {
    id: 'umbrella',
    nameZh: '雨伞',
    category: 'armor',
    wikiFile: 'Umbrella.png',
    icon: 'icons/non-cookable/umbrella.png',
  },
  {
    id: 'eyebrellahat',
    nameZh: '眼球伞',
    category: 'armor',
    wikiFile: 'Eyebrella.png',
    icon: 'icons/non-cookable/eyebrellahat.png',
  },
  {
    id: 'strawhat',
    nameZh: '草帽',
    category: 'armor',
    wikiFile: 'Straw Hat.png',
    icon: 'icons/non-cookable/strawhat.png',
  },

  // ============ 常见基础材料与药品 ============
  {
    id: 'cutgrass',
    nameZh: '采下的草',
    category: 'resource',
    wikiFile: 'Cut Grass.png',
    icon: 'icons/non-cookable/cutgrass.png',
  },
  {
    id: 'log',
    nameZh: '木头',
    category: 'resource',
    wikiFile: 'Log.png',
    icon: 'icons/non-cookable/log.png',
  },
  {
    id: 'rocks',
    nameZh: '石头',
    category: 'resource',
    wikiFile: 'Rocks.png',
    icon: 'icons/non-cookable/rocks.png',
  },
  {
    id: 'flint',
    nameZh: '燧石',
    category: 'resource',
    wikiFile: 'Flint.png',
    icon: 'icons/non-cookable/flint.png',
  },
  {
    id: 'goldnugget',
    nameZh: '金块',
    category: 'resource',
    wikiFile: 'Gold Nugget.png',
    icon: 'icons/non-cookable/goldnugget.png',
  },
  {
    id: 'nitre',
    nameZh: '硝石',
    category: 'resource',
    wikiFile: 'Nitre.png',
    icon: 'icons/non-cookable/nitre.png',
  },
  {
    id: 'charcoal',
    nameZh: '木炭',
    category: 'resource',
    wikiFile: 'Charcoal.png',
    icon: 'icons/non-cookable/charcoal.png',
  },
  {
    id: 'silk',
    nameZh: '蜘蛛丝',
    category: 'resource',
    wikiFile: 'Silk.png',
    icon: 'icons/non-cookable/silk.png',
  },
  {
    id: 'rope',
    nameZh: '绳子',
    category: 'resource',
    wikiFile: 'Rope.png',
    icon: 'icons/non-cookable/rope.png',
  },
  {
    id: 'poop',
    nameZh: '粪肥',
    category: 'resource',
    wikiFile: 'Manure.png',
    icon: 'icons/non-cookable/poop.png',
  },
  {
    id: 'pigskin',
    nameZh: '猪皮',
    category: 'resource',
    wikiFile: 'Pig Skin.png',
    icon: 'icons/non-cookable/pigskin.png',
  },
  {
    id: 'spidergland',
    nameZh: '蜘蛛腺',
    category: 'resource',
    wikiFile: 'Spider Gland.png',
    icon: 'icons/non-cookable/spidergland.png',
  },
  {
    id: 'healingsalve',
    nameZh: '治疗药膏',
    category: 'resource',
    wikiFile: 'Healing Salve.png',
    icon: 'icons/non-cookable/healingsalve.png',
  },
  {
    id: 'gears',
    nameZh: '齿轮',
    category: 'resource',
    wikiFile: 'Gears.png',
    icon: 'icons/non-cookable/gears.png',
  },
]
