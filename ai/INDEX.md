# 项目导航（AI Index）

- `index.html` / `src/main.tsx` / `src/App.tsx`：单页应用入口、顶部双模式切换、筛选排序与本地收藏状态管理。
- `src/types/cookbook.ts`：食材、烹饪标签、料理、模拟器结果与单食材反查的完整 TypeScript 类型定义。
- `src/data/ingredients.ts`：63 种 DST 常见食材数据、烹饪标签度数与分类元信息。
- `src/data/recipes.ts`：81 道 DST 料理（70 普通锅 + 11 沃利便携锅）的数值、配方条件、禁忌、推荐 4 格方案与精确 `test(names, tags)` 判定函数。
- `src/engine/cookingEngine.ts`：DST 4 格烹饪锅核心计算引擎（累计度数、普通/便携锅区分、优先级与同优先级均分概率）。
- `src/engine/searchEngine.ts`：中英文/拼音/别名模糊搜索与单食材三层反查引擎（核心指定 / 属性度数 / 填充物）。
- `src/engine/cookingEngine.test.ts`：Vitest 单元测试（校验全部 81 道料理推荐配方无抢锅误差、经典优先级冲突、反查与搜索）。
- `src/components/`：界面组件（`GameIcon` 图标与降级、`IngredientPickerBar` 双搜与单食材图标盘、`IngredientReverseView` 单食材分层反查看板、`RecipeCard` 料理卡片、`RecipeDetailModal` 羊皮纸详情弹窗、`CrockPotSimulator` 4 格烹饪锅模拟器）。
- `scripts/fetch-icons.mjs`：通过 `dontstarve.wiki.gg` MediaWiki API 批量下载并校验本地图标的脚本；图标存放在 `public/icons/{recipes,ingredients,ui}/`。
- `.github/workflows/deploy.yml`：GitHub Pages 自动测试、构建与发布工作流。
