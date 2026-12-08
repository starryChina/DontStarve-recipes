import { useEffect } from 'react'
import {
  AlertTriangle,
  Clock,
  Flame,
  Snowflake,
  Sparkles,
  Star,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import { INGREDIENT_MAP } from '../data/ingredients'
import type { Recipe } from '../types/cookbook'
import { GameIcon } from './GameIcon'
import { FOOD_TYPE_META, formatPerish, formatStat } from './RecipeCard'

interface RecipeDetailModalProps {
  recipe: Recipe | null
  isFavorite: boolean
  onClose: () => void
  onToggleFavorite: (recipeId: string) => void
  onLoadToPot: (ingredientIds: string[], portablePot: boolean) => void
  onSelectIngredient: (ingredientId: string) => void
}

export function RecipeDetailModal({
  recipe,
  isFavorite,
  onClose,
  onToggleFavorite,
  onLoadToPot,
  onSelectIngredient,
}: RecipeDetailModalProps) {
  useEffect(() => {
    if (!recipe) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [recipe, onClose])

  if (!recipe) return null

  const foodMeta = FOOD_TYPE_META[recipe.foodType]
  const canWigfridEat = recipe.foodType === 'meat' || recipe.foodType === 'goodies'
  const canWurtEat = recipe.foodType === 'veggie' || recipe.foodType === 'goodies'
  const portableCookSec = Math.round(recipe.cookTimeSec * 0.8)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-5 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${recipe.nameZh} 料理详情`}
    >
      <div
        className="dst-parchment relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-5 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 右上角关闭与收藏 */}
        <div className="absolute right-4 top-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleFavorite(recipe.id)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
              isFavorite
                ? 'border-[#b97d1d] bg-[#f8dc95] text-[#6d4506]'
                : 'border-[#9d8362] bg-[#ebd8b5] text-[#5e4731] hover:bg-[#e3ca9f]'
            }`}
          >
            <Star
              className="h-3.5 w-3.5"
              fill={isFavorite ? 'currentColor' : 'none'}
            />
            {isFavorite ? '已收藏' : '收藏'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭详情"
            className="rounded-lg border border-[#9d8362] bg-[#ebd8b5] p-1.5 text-[#493624] hover:bg-[#dec394] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 头部信息 */}
        <div className="flex flex-col sm:flex-row items-start gap-4 pr-24">
          <GameIcon
            src={recipe.icon}
            alt={recipe.nameZh}
            size={68}
            slot
            slotClassName="!border-[#7c5e3f] !bg-[#fbf1db]"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#25180f]">
                {recipe.nameZh}
              </h2>
              {recipe.warlyOnly && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#6e3a87] px-2 py-0.5 text-xs font-bold text-[#f9eaff]">
                  <GameIcon
                    src="icons/ui/portable_crock_pot.png"
                    alt="便携锅"
                    size={14}
                  />
                  沃利便携锅专属
                </span>
              )}
            </div>
            <p className="mt-0.5 text-sm font-medium text-[#69523c]">
              {recipe.nameEn}
              {recipe.aliases.length > 0 && (
                <span className="ml-2 text-xs text-[#8a7054]">
                  俗称：
                  {recipe.aliases
                    .filter((a) => /[\u4e00-\u9fa5]/.test(a))
                    .slice(0, 4)
                    .join(' / ') || '无'}
                </span>
              )}
            </p>

            {/* 角色忌口与类型徽章 */}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
              <span
                className={`rounded border px-2 py-0.5 ${foodMeta.className}`}
              >
                {foodMeta.label}
              </span>
              {canWigfridEat && (
                <span className="rounded border border-[#8e3f32] bg-[#f7d4ce] px-2 py-0.5 text-[#7a2519]">
                  薇格弗德可食
                </span>
              )}
              {canWurtEat && (
                <span className="rounded border border-[#4a7a3e] bg-[#d6eccf] px-2 py-0.5 text-[#26541d]">
                  沃特可食
                </span>
              )}
              {recipe.tempEffect === 'hot' && (
                <span className="inline-flex items-center gap-1 rounded border border-[#c25b28] bg-[#fce0cf] px-2 py-0.5 text-[#9a360d]">
                  <Flame className="h-3.5 w-3.5" /> 升温
                </span>
              )}
              {recipe.tempEffect === 'cold' && (
                <span className="inline-flex items-center gap-1 rounded border border-[#3a7dad] bg-[#d7ecf9] px-2 py-0.5 text-[#1c5782]">
                  <Snowflake className="h-3.5 w-3.5" /> 降温
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 核心属性网格 */}
        <div className="mt-5 grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
          <div className="rounded-lg border border-[#b49a74] bg-[#fbf2de]/90 p-2">
            <div className="flex items-center justify-center gap-1 text-[11px] font-semibold text-[#6e563e]">
              <GameIcon src="icons/ui/health.png" alt="生命" size={16} /> 生命
            </div>
            <div
              className={`mt-1 text-base font-bold tabular-nums ${
                recipe.health < 0 ? 'text-[#b52c24]' : 'text-[#25180f]'
              }`}
            >
              {formatStat(recipe.health)}
            </div>
          </div>

          <div className="rounded-lg border border-[#b49a74] bg-[#fbf2de]/90 p-2">
            <div className="flex items-center justify-center gap-1 text-[11px] font-semibold text-[#6e563e]">
              <GameIcon src="icons/ui/hunger.png" alt="饥饿" size={16} /> 饥饿
            </div>
            <div className="mt-1 text-base font-bold tabular-nums text-[#25180f]">
              {formatStat(recipe.hunger)}
            </div>
          </div>

          <div className="rounded-lg border border-[#b49a74] bg-[#fbf2de]/90 p-2">
            <div className="flex items-center justify-center gap-1 text-[11px] font-semibold text-[#6e563e]">
              <GameIcon src="icons/ui/sanity.png" alt="理智" size={16} /> 理智
            </div>
            <div
              className={`mt-1 text-base font-bold tabular-nums ${
                recipe.sanity < 0 ? 'text-[#b52c24]' : 'text-[#25180f]'
              }`}
            >
              {formatStat(recipe.sanity)}
            </div>
          </div>

          <div className="rounded-lg border border-[#b49a74] bg-[#fbf2de]/90 p-2">
            <div className="flex items-center justify-center gap-1 text-[11px] font-semibold text-[#6e563e]">
              <GameIcon src="icons/ui/perish.png" alt="保质期" size={15} /> 保质期
            </div>
            <div className="mt-1 text-sm font-bold tabular-nums text-[#25180f]">
              {formatPerish(recipe.perishDays)}
            </div>
          </div>

          <div className="rounded-lg border border-[#b49a74] bg-[#fbf2de]/90 p-2">
            <div className="flex items-center justify-center gap-1 text-[11px] font-semibold text-[#6e563e]">
              <Clock className="h-3.5 w-3.5" /> 耗时
            </div>
            <div
              className="mt-1 text-sm font-bold tabular-nums text-[#25180f]"
              title={`便携烹饪锅耗时：${portableCookSec} 秒`}
            >
              {recipe.cookTimeSec}s
              <span className="block text-[10px] font-normal text-[#7e674d]">
                大厨 {portableCookSec}s
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-[#b49a74] bg-[#fbf2de]/90 p-2">
            <div className="text-[11px] font-semibold text-[#6e563e]">
              优先级
            </div>
            <div className="mt-1 text-base font-bold tabular-nums text-[#25180f]">
              {recipe.priority}
            </div>
          </div>
        </div>

        {/* 特殊数值/效果提示 */}
        {(recipe.statsNote || recipe.specialEffect) && (
          <div className="mt-4 rounded-xl border border-[#b88642] bg-[#f8e7c0] p-3 text-sm text-[#4a3112]">
            <div className="flex items-start gap-2">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#b76615]" />
              <div className="space-y-1">
                {recipe.statsNote && (
                  <p className="font-semibold">{recipe.statsNote}</p>
                )}
                {recipe.specialEffect && <p>{recipe.specialEffect}</p>}
              </div>
            </div>
          </div>
        )}

        {/* 配方条件与禁忌 */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-[#ae936e] bg-[#faf0da] p-3.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#745a3d]">
              配方条件
            </h3>
            <p className="mt-1.5 text-sm font-semibold text-[#2a1c11]">
              {recipe.requirementsText}
            </p>
          </div>

          <div className="rounded-xl border border-[#c58e7a] bg-[#f9e7df] p-3.5">
            <h3 className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-[#923c26]">
              <AlertTriangle className="h-3.5 w-3.5" /> 禁忌与防抢锅提醒
            </h3>
            <p className="mt-1.5 text-sm font-medium text-[#5e2315]">
              {recipe.restrictionsText || '无特殊禁用食材（注意高优先级配方冲突即可）'}
            </p>
          </div>
        </div>

        {/* 推荐 4 格配方（支持点击单食材反查 + 一键入锅） */}
        <div className="mt-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold text-[#2b1d12]">
              高性价比推荐配方
            </h3>
            <span className="text-xs text-[#7b6247]">
              点击任意食材图标可按该单个食材反查
            </span>
          </div>

          <div className="mt-2.5 space-y-2.5">
            {recipe.recommendedRecipes.map((combo, index) => (
              <div
                key={index}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ae936e] bg-[#f8edd5] p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[#7c6142]">
                    方案 {index + 1}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {combo.map((ingId, slotIdx) => {
                      const ing = INGREDIENT_MAP[ingId]
                      if (!ing) return null
                      return (
                        <button
                          key={`${ingId}-${slotIdx}`}
                          type="button"
                          onClick={() => {
                            onClose()
                            onSelectIngredient(ing.id)
                          }}
                          title={`点击按「${ing.nameZh}」反查料理`}
                          className="group/ing flex flex-col items-center rounded-lg border border-[#8e7150] bg-[#efe0bf] px-2 py-1.5 hover:border-[#c96228] hover:bg-[#faf1dc] transition-colors cursor-pointer"
                        >
                          <GameIcon src={ing.icon} alt={ing.nameZh} size={32} />
                          <span className="mt-0.5 max-w-[56px] truncate text-[10px] font-semibold text-[#3f2c1b] group-hover/ing:text-[#b44b14]">
                            {ing.nameZh}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onLoadToPot(combo, recipe.warlyOnly)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border-2 border-[#7b3a17] bg-[#c95724] px-3.5 py-2 text-xs font-bold text-[#fff5e8] shadow-sm hover:bg-[#b24717] transition-colors cursor-pointer"
                >
                  <UtensilsCrossed className="h-3.5 w-3.5" />
                  一键装入烹饪锅试煮
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
