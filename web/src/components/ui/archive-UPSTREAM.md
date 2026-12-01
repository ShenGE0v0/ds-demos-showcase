# ArchiveShowcase 主站维护说明

## 来源与当前状态

- 来源仓：`RhineLabUI_Deepdemos`，初始导入提交为 `8bd2eb33fed70face7755205f0ae2d56b1fbb5d3`。
- 当前源码由 DS 主站维护，位置是 `web/src/components/ui/archive/`；上游同路径文档只说明来源，不再代表主站实现状态。
- 主站接入修复由源仓 issue #2 跟踪；场景异步编译与卸载竞态由源仓 issue #3 跟踪，修复边界见 `docs/已知松点.md` 第 78 条。
- 源码复制范围是上游组件运行所需模块，不含 `src/preview/`、`src/main.tsx`、`src/test/`、`__tests__/`、`.local-test-data/`、`reference/` 或真实档案数据。
- 本次冻结时源码子树共 136 个文件、1,486,901 字节，包含 108 个 `.ts`、18 个 `.tsx`、8 个 `.css`、1 个 `.json` 和 MIT `LICENSE`。

## 模块拆分

- 公共入口是 `web/src/components/ui/archive/index.ts`，业务组件子树位于 `components/archive-showcase/`。
- `scene.ts` 保留场景门面，当前 773 行；运行时逻辑拆到 `scene-runtime/` 的 18 个模块，覆盖加载、状态、输入、帧更新、总览、详情相机与卡片等职责。
- `ArchiveShowcase.tsx` 当前 642 行，周围已拆出 dataset sync、lifecycle、navigation、presentation、runtime、viewport、输入和 imperative handle 等 hooks/controllers。
- `detail-card-surface.ts` 保留 69 行门面，具体绘制拆到 card、model、primitives、sticker 和 text 模块。
- `data.ts` 保留 48 行门面，数据类型、归一化、排序、store 与 stats 拆到独立模块。
- `fonts.css` 是生成的大体积字体声明，由 `web/.prettierignore` 排除普通格式化；不要展开或重排其中 `unicode-range` 清单。

## 依赖与构建

- 主站 `web/package.json` 固定 `three@0.183.0`，devDependencies 固定 `@types/three@0.183.0`。
- `web/tsconfig.json` 启用 `allowImportingTsExtensions`，用于源码保留的显式 `.ts` 相对导入。
- 场景入口 `styles/global.css` 只保留档案字体声明；上游 Tailwind theme/utilities 不进入主站，避免重复全局样式。
- 主站 wrapper `web/src/components/ui/archive-showcase.tsx` 通过动态 `import('./archive')` 加载场景。Three 只在 `/explore` 场景或 Dev Room 示例实际挂载时进入加载链。
- 场景加载或 WebGL 初始化失败时显示中文 fallback 与作品库入口；每次重试会创建新的 lazy loader，避免复用首次失败结果。

## 主站接入

- `/explore` 页面位于 `web/src/routes/ExplorePage.tsx`，保留主站 `Page` 标题、说明和导航，在内容区挂载档案组件。
- 页面使用 `listDemos` 读取公开 Summary，分页大小 50，页码写入 URL，并显示当前页数量与公开作品总数。
- 默认选中的 Summary 通过匿名 `getDemo` 读取；列表与详情请求均使用 `credentials: 'omit'`。详情 Query key 标记 `public` 与 slug。
- 详情只在列表 Summary 的 slug 上使用方法公开数据补齐，公开 Summary 的标题、封面、创建时间与分类保持列表版本，避免跨版本混合。
- 只有 lifecycle 为 `published` 且标题非空的详情可 hydrate。每个 slug 还必须满足 TanStack Query state 为 `success`；refetch 失败、403、非公开或旧 data 仍被保留时，该 slug 从 dataset 剔除并保持摘要占位。
- 已浏览详情直接从现有 TanStack Query cache 复用，不逐条预拉，也不维护第二份手写缓存。
- 组件已从 `web/src/components/ui/index.ts` 导出，并在 `registry.tsx` 登记默认、空态和减弱动效三个 Dev Room 变体。Dev Room fixture 使用 `example.test` 虚构记录。
- `modelVotes` 首轮固定为 `null`，不把作品评分换算成模型票数。

## 数据边界

- Summary 只提供 slug、标题、封面、创建时间与分类；详情才提供简介、作者、模型、评分和下载数。
- 详情未加载时明确显示“作品简介未加载”“作者信息未加载”“模型信息未加载”；Detail 的空模型数组显示“未声明模型”。
- 当前 API 没有 prompt 字段，适配器传 `null`，不复制简介充当提示词。
- 分类按 `genre → technique → subject` 的维度优先级选择主分类，没有分类时使用“未分类”；columns 与 categories 去重且每个记录只落一个主分类。
- 作品来源链接使用当前页面 origin 加 `/demos/{encodeURIComponent(slug)}` 的绝对地址。
- 不含 `.local-test-data/` 或真实档案；`content/archives.json` 是不带业务记录的本地空结构。

## 资源与许可

- `web/public/archive/` 本次冻结时为 607 个文件、20,087,877 字节，包含 565 个 WOFF2 字体、35 个供应商 SVG、1 个 GLB、1 个 PDF 与相关文本许可文件。
- 卡匣模型位于 `web/public/archive/assets/archive-cassette.glb`，供应商图标位于 `web/public/archive/assets/model-providers/`，字体及声明位于 `web/public/archive/fonts/`。
- `asset-url.ts` 通过 `resolveArchiveAssetUrl(path, base)` 把路径映射到 `${BASE_URL}/archive/`，会归一斜杠、去重 `archive` 前缀并阻止路径跳出资源根。
- 源码与卡匣资产沿用上游 MIT 许可，完整文本见 `web/src/components/ui/archive/LICENSE`，版权声明为 `Copyright (c) 2026 LBEILC`。
- 供应商图标来自 `@lobehub/icons-static-svg` 1.104.0，采用 MIT 许可；来源、版本、原名映射和品牌声明见 `web/public/archive/licenses/lobe-icons.txt`。
- MiSans 的字体许可与 notices 位于 `web/public/archive/fonts/MiSans-license.pdf` 和 `web/public/archive/fonts/NOTICE.txt`。
