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

## 2026-12-08 — 重写本地离线识图引擎并新增按格子交互微调

- **目的**：解决实机 5×3 冰箱截图本地识图命中率低、误判为仙人掌肉/西瓜、右下角堆叠数字读不出且无法按格调整的问题。
- **涉及文件**：
  - `src/types/cookbook.ts`：新增 `SlotRect` 与 `RecognizedSlotResult` 类型。
  - `src/engine/imageRecognizer.ts`：重写为本地离线识图 v2（暗边框投影自动切格吸附、右下角+顶部居中白字黑描边数字识别与数字区遮罩、边缘泛洪新鲜度底板剥离、多尺度微偏移联合打分、单格即时重识 `recognizeSingleSlotLocally`）。
  - `src/engine/imageRecognizer.test.ts`：新增本地识图单测，直接解码 `public/icons/ingredients/` 全部 63 张 PNG 验证 5×3 自动切格、15 格目标食材、63 种全量绿底/黄底/红底与空槽识别。
  - `src/components/ImageImportModal.tsx`：支持左图按格点击选中、拖动平移、四角缩放裁切框并即时重识该格，新增「全局框线微调」滑块与右侧选中格对照精调面板（格内原图 vs 官图、Top-5 候选、单格搜索替换、数量调整与标为空格）。
  - `CHANGELOG.md`、`ai/INDEX.md`、`ai/CHANGES.md`。
- **关键实现细节**：
  - 饥荒物品贴图均带闭合手绘黑描边，边缘泛洪（BFS）从四边向内吃掉绿/黄/红新鲜度底与顶部米色损耗条时会被黑描边自然拦住，从而保护玉米、绿蘑菇等绿色食材不被误删。
  - 堆叠数字检测改为先找右下角再找顶部居中，通过周围 1~2px 暗描边校验排除鸡蛋/冰块/洋葱等浅色食材本体，并把数字框回传给图标比对阶段进行像素屏蔽。
- **实际验证结果**：
  - `npm test`：3 个测试文件共 18/18 用例全部通过（5×3 复刻测试 15/15 命中，全部 63 种食材绿底+衰减条 Top-1 ≥ 60/63）。
  - `npm run build`：`tsc -b && vite build` 零错误通过。
  - 内置浏览器实测 `http://localhost:4175/`：合成 5×3 含右下角白字黑描边数字（`5, 6, 39, 4, 1, 7, 40, 14, 3, 2, 5, 2, 2, 2, 27`，总计 159 个）的冰箱截图上传后，自动切格识别为 5×3，15/15 食材与 15/15 数量全部精确命中（总计 15 种共 159 个，匹配度 75%~94%），点击单格与拖拽框线触发单格重识及复原框线正常。
  - 补充 8 种冰箱常见不可入锅负样本（`src/data/nonCookables.ts`、`public/icons/non-cookable/*.png`）并将自动导入阈值提升至 `0.45` 后复测：`npm run fetch-icons` 8/8 成功、`npm test` 18/18 通过（完整复刻用户 5×3 真实冰箱阵容：13 种可入锅食材含小肉 13/13 命中，花瓣与种子自动标记为非入锅跳过）、`npm run build` 零错误通过。
  - 扩充非入锅负样本至 50 种常见武器/工具/护甲/基础材料/冰箱杂物 + 复用 81 道成品料理图标（共 131 张负样本），叠加四维严格门控（`confidence >= 0.58`、`rgbNcc >= 0.42`、`edgeSim >= 0.36`、`iou >= 0.46`）并加强 AI 视觉提示词后复测：`npm run fetch-icons` 42/42 新增图标成功、`npm test` 19/19 通过（50/50 已知武器道具 100% 排除、代表性成品料理 100% 排除、无负样本盲测未收录道具拦截率 ≥ 96%、63 种食材严格门控下 Top-1 ≥ 60/63）、`npm run build` 零错误通过。

## 2026-12-21 — 改进本地堆叠数量与食材匹配

- `src/engine/imageRecognizer.ts` 统一数字模板与截图采样，按字体和字号独立匹配，约束数字行与位置。图标匹配增加对角偏移、颜色补选、按行底色合成半透明模板，并限制泛洪起点。保留原有四项入库阈值。
- `src/engine/imageRecognizer.test.ts` 增加缩放、对角偏移和顶部遮挡组合测试。新增 `scripts/ocr-check.html`，启动 Vite 后访问同名路径，使用真实 Canvas 渲染 63 种图标 × 5 组单格。同步更新 CHANGELOG.md 和 ai/INDEX.md。
- 本机 Chrome 合成 PNG 数量正确（含无数字默认 1）从 233/315 到 315/315，食材首选正确且通过入库判定从 257/315 到 315/315。加 `?jpeg` 使用质量 0.82，数量 315/315，食材通过 313/315，月蛾翅膀两格首选正确但被过滤。这些数据未覆盖实机截图或整图切格。
- `npm test` 20/20 通过，含已知和未收录非食材拦截测试。`npm run build` 通过。
