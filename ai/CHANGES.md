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
