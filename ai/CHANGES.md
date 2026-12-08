# 变更记录（AI Changes）

## 2026-12-08 — 初始化 DST 图文食谱与烹饪锅模拟器项目

- **目的**：初始化 Git 仓库（`Starry <starrynet@126.com>`），构建饥荒联机版（DST）完整版图文食谱网站，支持按单个食物分层反查、双向搜索与 4 格烹饪锅模拟。
- **涉及文件**：
  - 项目配置与部署：`.gitignore`、`package.json`、`vite.config.ts`、`tsconfig*.json`、`.github/workflows/deploy.yml`
  - 数据与引擎：`src/types/cookbook.ts`、`src/data/ingredients.ts`、`src/data/recipes.ts`、`src/engine/cookingEngine.ts`、`src/engine/searchEngine.ts`、`src/engine/cookingEngine.test.ts`
  - 图标脚本与素材：`scripts/fetch-icons.mjs`、`public/icons/**`（150 张 PNG，共 548 KB）
  - 界面：`index.html`、`src/index.css`、`src/App.tsx`、`src/utils/assetUrl.ts`、`src/components/*`
  - 文档：`README.md`、`CHANGELOG.md`、`ai/INDEX.md`、`ai/CHANGES.md`
- **关键实现细节**：
  - 全量单元测试逐一将 81 道料理的每一组推荐 4 格配方送入模拟器校验，实测排查并修正了 4 处高优先级抢锅配方（鱼肉玉米卷避开藤壶、海鲜浓汤避开冰与海鲜牛排、蛙腿三明治避开双冰防变炖兔子、芦笋汤避开冰防变蔬菜鸡尾酒）。
  - `vite.config.ts` 使用 `base: './'` 配合 `assetUrl()` 拼接 `import.meta.env.BASE_URL`，确保 GitHub Pages 仓库子路径部署时不出现图标 404。
- **实际验证结果**：
  - `npm run fetch-icons`：150/150 张官方图标下载成功（0 缺失、0 失败）。
  - `npm test`：10/10 用例全部通过。
  - `npm run build`：`tsc -b && vite build` 零错误通过。
  - 内置浏览器访问 `http://localhost:4173/` 实测：控制台 0 报错、0 裂图；依次验证了主图鉴页、点击单食材「叶肉」分层反查、打开「素食堡」羊皮纸详情弹窗、一键装入烹饪锅与「50% 冲突演示（炸鱼排 / 鱼肉玉米卷）」全部正常。

## 2026-12-08 — 界面重构为统一营地工作台 + 冰箱高价值筛选 + Ctrl+V 识图

- **目的**：按用户交互访谈与前端设计规范全面重构界面，消除图鉴/模拟器的双 Tab 割裂，新增多食材「我的冰箱」高价值料理筛选、昼夜双主题，以及支持 `Ctrl+V` 粘贴截图的食材与数量识别导入。
- **涉及文件**：
  - 类型与引擎：`src/types/cookbook.ts`、`src/engine/pantryEngine.ts`、`src/engine/pantryEngine.test.ts`、`src/engine/imageRecognizer.ts`
  - 样式与入口：`index.html`、`src/index.css`、`src/App.tsx`
  - 新组件：`src/components/PantryBar.tsx`、`src/components/CrockPotSidebar.tsx`、`src/components/RecipeDetailDrawer.tsx`、`src/components/ImageImportModal.tsx`、`src/components/VisionSettingsModal.tsx`
  - 重绘组件：`src/components/GameIcon.tsx`、`src/components/RecipeCard.tsx`、`src/components/IngredientReverseView.tsx`
  - 移除旧组件：`src/components/CrockPotSimulator.tsx`、`src/components/IngredientPickerBar.tsx`、`src/components/RecipeDetailModal.tsx`
  - 文档：`CHANGELOG.md`、`ai/INDEX.md`、`ai/CHANGES.md`
- **关键实现细节**：
  - 采用冷青「我的冰箱」与暖琥珀「营地烹饪锅」的冷暖视觉对撞，配套暗夜篝火（默认）与白昼羊皮双主题，主题切换时通过单帧 `.theme-switching` 避免按钮颜色过渡拖影。
  - `pantryEngine.ts` 在库存种类 `<=12` 时全局精确枚举、超过 12 种时按菜谱所需食材/标签裁剪并全部经 `simulateCooking` 真实验算，避免推荐出会被高优先级抢锅的错误方案。
  - `imageRecognizer.ts` 离线模式使用官方 PNG 透明通道掩码过滤饥荒新鲜度绿/黄/红底色，并支持 `auto / 1×1 / 3×3 / 2×4 / 横排 / 自定义` 切格预览与可选 OpenAI Vision 兼容接口。
- **实际验证结果**：
  - `npm test`：2 个测试文件共 15/15 用例全部通过（含大库存裁剪性能、回血排序、差 1 样食材检测与扣减库存测试）。
  - `npm run build`：`tsc -b && vite build` 零错误通过。
  - 内置浏览器访问 `http://localhost:4174/` 实测：控制台 0 报错、650/650 图片加载无裂图；实测暗夜/白昼双主题切换、前期冰箱预设高价值筛选、本地离线识图上传 `dragonfruit.png` 精准识别为「火龙果（85%）」并一键追加解锁「火龙果派」、右侧/底部 4 格烹饪锅「入锅」100% 预测与「火龙果派」详情侧抽屉全部正常。

## 2026-12-08 — 添加 GNU AGPL-3.0 强开源协议

- **目的**：为 Web 端开源项目配置最强 Copyleft 协议，防止二次修改并部署为在线服务时不公开源码。
- **涉及文件**：`LICENSE`、`package.json`、`README.md`、`CHANGELOG.md`、`ai/INDEX.md`、`ai/CHANGES.md`
- **关键实现细节**：
  - 从 GNU 官网（`https://www.gnu.org/licenses/agpl-3.0.txt`）原文写入 `LICENSE`（GNU AGPL v3.0，确保法律文本逐字准确且能被 GitHub 自动识别）。
  - 在 `package.json` 补充标准 SPDX 字段 `"license": "AGPL-3.0-only"`。
  - 在 `README.md` 明确区分本项目代码/数据（适用 AGPL-3.0）与 `public/icons/` 游戏图标素材（归 Klei Entertainment 所有，不适用 AGPL-3.0）。
- **实际验证结果**：
  - `npm test`：2 个测试文件共 15/15 用例全部通过。
  - `npm run build`：`tsc -b && vite build` 零错误通过。
