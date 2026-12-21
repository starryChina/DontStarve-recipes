# 项目导航（AI Index）

- `index.html` / `src/main.tsx` / `src/index.css` / `src/App.tsx`：统一单页双栏工作台入口、昼夜双主题 CSS 变量系统（暗夜篝火 / 白昼羊皮）、全局 `Ctrl+V` 贴图识图监听、`/` 快捷搜索、URL 状态同步与撤销反馈条。
- `src/types/cookbook.ts`：食材、烹饪标签、料理、模拟器结果、冰箱库存分析、识图候选与视觉接口配置的 TypeScript 类型定义。
- `src/data/ingredients.ts`：63 种 DST 常见食材数据、烹饪标签度数与分类元信息。
- `src/data/nonCookables.ts`：50 种背包/物品栏/冰箱常见不可入锅物品负样本（武器、工具、照明、护甲帽子、基础材料与种子/花瓣/腐烂物等），配合 81 道成品料理图标与多维严格门控用于离线识图自动排除非入锅物品。
- `src/data/recipes.ts`：81 道 DST 料理（70 普通锅 + 11 沃利便携锅）的数值、配方条件、禁忌、推荐 4 格方案与精确 `test(names, tags)` 判定函数。
- `src/engine/cookingEngine.ts`：DST 4 格烹饪锅核心计算引擎（累计度数、普通/便携锅区分、优先级与同优先级均分概率）。
- `src/engine/pantryEngine.ts`：多食材冰箱高价值筛选引擎（食材稀缺成本权重、动态最省 4 格库存组合求解、可做锅数、陷阱菜过滤、5 档价值评分、差 1 样解锁推荐与库存扣减）。
- `src/engine/imageRecognizer.ts`：双轨截图识图引擎（本地离线 v2：暗边框投影自动切格吸附 + 右下角/顶部多字体多字号堆叠数字识别与数字区屏蔽 + 边缘泛洪新鲜度底板剥离 + 半透明模板逐行合成与多尺度对角偏移匹配 + 单格即时重识，以及可选 OpenAI Vision 兼容多模态 API 调用）。
- `src/engine/searchEngine.ts`：中英文/拼音/别名模糊搜索与单食材三层反查引擎（核心指定 / 属性度数 / 填充物）。
- `src/engine/*.test.ts`：Vitest 单元测试（`cookingEngine.test.ts` + `pantryEngine.test.ts` + `imageRecognizer.test.ts`，共 20 项用例校验配方自洽、库存求解、63 种食材离线识图精度与非入锅武器/道具排除率）。
- `src/components/`：核心界面组件（`PantryBar` 我的冰箱库存与折叠选料屉、`RecipeCard` 精简决策卡片、`CrockPotSidebar` 常驻 4 格烹饪锅精测台、`RecipeDetailDrawer` 右侧滑出详情抽屉、`IngredientReverseView` 单食材分层反查、`ImageImportModal` 支持按格拖拽/缩放框线与逐格精调的识图预览弹窗、`VisionSettingsModal` 可选 AI 视觉配置弹窗、`GameIcon` 贴图容器）。
- `scripts/ocr-check.html`：通过 Vite 开启的浏览器 Canvas 单格回归页，覆盖数量、图标匹配与自动导入判定，加 `?jpeg` 测压缩截图。
- `scripts/fetch-icons.mjs`：通过 `dontstarve.wiki.gg` MediaWiki API 批量下载并校验本地图标的脚本；图标存放在 `public/icons/{recipes,ingredients,ui}/`。
- `.github/workflows/deploy.yml`：GitHub Pages 自动测试、构建与发布工作流。
- `LICENSE`：GNU Affero General Public License v3.0（`AGPL-3.0-only`）强传染性开源协议全文。
