# RhineLabUI 档案组件交接

本文面向接手 `ds-demos-showcase` 3D 档案展示（`/`）、作品库（`/demos`）与探索页（`/explore`）的协作者。它给出当前源码位置、运行架构、数据边界、必须保持的不变量、近期重构进展和已执行验证；分支、PR、CI、依赖与合并总流程以仓库根 [`AGENTS.md`](../../AGENTS.md) 为准。

## 当前状态

| 项目             | 当前值                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 覆盖路由         | `/`（DeepDemos 展示，固定 3D 阵列）、`/demos`（作品库，固定 3D 档案墙）、`/explore`（探索，保留页内「阵列 / 档案墙」切换）           |
| 职责边界         | 负责全站前端设计与实现，参与部分后端设计。本文聚焦共享 3D 舞台，完整分工见 [开发规范](AGENTS.md#职责范围)。 |
| 主站             | `deepdemos/ds-demos-showcase`                                                                                                        |
| 迁移来源         | `RhineLabUI_Deepdemos@8bd2eb33fed70face7755205f0ae2d56b1fbb5d3`                                                                      |
| 维护方式         | 源码已迁入主站，此后由主站维护                                                                                                       |
| 路由与外壳决策   | `/`、`/demos`、`/explore` 均开启 `chrome: 'full'` 全屏暖纸外壳，由共享无路径布局壳 [`ArchiveStageLayout.tsx`](../../web/src/app/ArchiveStageLayout.tsx) 包裹，跨路由复用同一 WebGL 实例 |
| 前端栈           | React 18.3、Vite 8、Vitest 5、TanStack Query 5、Ring UI 7、Tailwind CSS 4、Three.js 0.183                                            |
| 卡匣资产 SHA-256 | `3709431D763F8BE1B7975DBA1614B690C6AF41D2D121F2C4E6CE326D2973C830`                                                                   |

分支和提交会变化，以 `git status --short --branch`、`git rev-parse HEAD` 与
`git merge-base HEAD dev` 的实时结果为准。

## 接手顺序

1. 先读根 [`AGENTS.md`](../../AGENTS.md)，再读本文件。
2. 后续功能开发与重构待办读 [SHOWCASE-GALLERY-ROADMAP.md](SHOWCASE-GALLERY-ROADMAP.md)。
3. 数据或缓存行为改动读 [DATA-INTEGRATION.md](DATA-INTEGRATION.md)。
4. 视觉、对象、镜头、触屏或动效改动读 [DESIGN.md](DESIGN.md)。
5. 历史审计与当前残余风险读 [AUDIT.md](AUDIT.md)。
6. 迁移来源和许可依赖读
   [`archive-UPSTREAM.md`](../../web/src/components/ui/archive-UPSTREAM.md) 与
   [PR15-ATTRIBUTION.md](PR15-ATTRIBUTION.md)。

## 文件地图

| 职责                                                    | 主站路径                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 共享常驻 3D 舞台路由壳（`/`、`/demos`、`/explore`）     | [`web/src/app/ArchiveStageLayout.tsx`](../../web/src/app/ArchiveStageLayout.tsx)、[`web/src/app/router.tsx`](../../web/src/app/router.tsx)、[`web/src/app/routes.ts`](../../web/src/app/routes.ts)                                                                               |
| 统一 3D 舞台视图、分页、错误态与次级入口                | [`web/src/routes/ArchiveStageView.tsx`](../../web/src/routes/ArchiveStageView.tsx)                                                                                                                                                                                               |
| 路由薄包装（独立挂载兼容单测，壳内委托常驻舞台）        | [`HomePage.tsx`](../../web/src/routes/HomePage.tsx)、[`DemosPage.tsx`](../../web/src/routes/DemosPage.tsx)、[`ExplorePage.tsx`](../../web/src/routes/ExplorePage.tsx)                                                                                                            |
| 公开列表/详情查询、选择与缓存筛选                       | [`web/src/features/explore/use-explore-data.ts`](../../web/src/features/explore/use-explore-data.ts)                                                                                                                                                                             |
| Summary/Detail 到档案记录映射                           | [`web/src/features/explore/archive-adapter.ts`](../../web/src/features/explore/archive-adapter.ts)                                                                                                                                                                               |
| 主站公共 wrapper、lazy load、错误边界                   | [`web/src/components/ui/archive-showcase.tsx`](../../web/src/components/ui/archive-showcase.tsx)                                                                                                                                                                                 |
| 档案组件公共入口与类型                                  | [`web/src/components/ui/archive/index.ts`](../../web/src/components/ui/archive/index.ts)                                                                                                                                                                                         |
| React 宿主组件与 hooks                                  | [`web/src/components/ui/archive/components/archive-showcase/`](../../web/src/components/ui/archive/components/archive-showcase/)                                                                                                                                                 |
| 档案墙状态机、长焦云台镜头、卡面画布池与跟随十字背光    | [`archive-wall.ts`](../../web/src/components/ui/archive/archive-wall.ts)、[`archive-wall-camera.ts`](../../web/src/components/ui/archive/archive-wall-camera.ts)、[`archive-wall-faces.ts`](../../web/src/components/ui/archive/archive-wall-faces.ts)、[`archive-wall-light.ts`](../../web/src/components/ui/archive/archive-wall-light.ts) |
| Three.js 场景门面与分域运行时（含墙面模型预热与渲染）   | [`web/src/components/ui/archive/scene.ts`](../../web/src/components/ui/archive/scene.ts)、[`web/src/components/ui/archive/scene-runtime/`](../../web/src/components/ui/archive/scene-runtime/)                                                                                   |
| 数据归一化、store、排序和统计                           | [`data.ts`](../../web/src/components/ui/archive/data.ts)、[`data-normalize.ts`](../../web/src/components/ui/archive/data-normalize.ts)、[`data-store.ts`](../../web/src/components/ui/archive/data-store.ts)、[`data-sort.ts`](../../web/src/components/ui/archive/data-sort.ts) |
| 静态模型、图标和许可                                    | [`web/public/archive/`](../../web/public/archive/)                                                                                                                                                                                                                               |
| 主站 UI 导出与 Dev Room                                 | [`web/src/components/ui/index.ts`](../../web/src/components/ui/index.ts)、[`registry.tsx`](../../web/src/components/ui/registry.tsx)                                                                                                                                             |

当前跟踪体量：`web/src/components/ui/archive/` 共 162 个跟踪文件；
`web/public/archive/` 共 606 个跟踪文件（含卡匣 GLB、供应商 SVG、内置 MiSans 字体分片及许可文件）。数量只用于定位体量，不是构建预算。

## 运行时架构

```text
AppShell (chrome: 'full' 对 /、/demos、/explore 锁满单屏并跳过旧 2D 底纹与页脚)
  └─ ArchiveStageLayout (无路径常驻布局壳：/ ↔ /demos ↔ /explore 切换时不卸载)
       └─ ArchiveStageView(mode = 'home' | 'demos' | 'explore')
            ├─ layoutMode: home -> 'wave' | demos -> 'wall' | explore -> ?view=wall
            ├─ useExploreData(page)
            │    ├─ listDemos({ page, pageSize: 50, sort: latest })
            │    ├─ getDemo(selectedSlug)
            │    └─ buildExploreArchiveDataset(summaries, accessibleDetails)
            └─ ArchiveShowcase wrapper (翻页与切换视图均保持挂载，不重建 WebGL)
                 ├─ loading / empty / Suspense / ErrorBoundary / retry
                 └─ dynamic import('./archive')
                      ├─ React overlays, input and accessibility
                      ├─ ArchiveScene
                      │    ├─ 波浪阵列（wave）与档案墙（wall）双渲染路径 + 双向可中断转场
                      │    ├─ 3D 详情特写双向无缝接力（DETAIL_HANDOFF / RETRACT_DETAIL_HANDOFF）
                      │    ├─ WallModel 异步着色器预热 + WallFacePool 分片预绘 + 十字背光
                      │    └─ detail card, pointer, camera and rearrange
                      └─ web/public/archive assets
```

关键运行时机制：

- **按需加载与常驻复用**：`three` 只在 `ArchiveShowcase` 挂载并动态导入 `./archive` 时进入加载链。在 `/`、`/demos`、`/explore` 间切换时，`ArchiveStageLayout` 保持同一个 `ArchiveShowcase` 与 WebGL 上下文，直接触发 3D 阵列 ↔ 档案墙转场；离开三条路由进入 `/rankings`、`/demos/:slug` 等常规页面时干净卸载并释放显存。
- **翻页就地替换**：翻页（`?page=N`）通过 `ArchiveShowcase` 就地切换数据集并播放重排/砌墙动画，不再通过变更 `key` 卸载重建 WebGL（仅在场景错误手动点击「重试」时变更 `key`）。
- **冷启动与档案墙高帧率保障**：
  - 启动加载幕后通过 `ensureWallModel`、`prewarmWallModel` 与 `prewarmWallFaces`（每片 4 张画布预算）异步预热档案墙着色器与首批卡面，消除首次入墙数秒卡顿。
  - `CardAppearance` 着色器缓存键按分支特征去重，避免按零件名重复编译程序。
  - `WallModel` 强制 `FrontSide` 并关闭平铺墙卡的满屏二次 `transmission` 折射 pass（独立主卡 `scene.model` 保留完整 `transmission` 供 3D 详情旋转），墙面单击跳过隐藏主卡的 2K 贴图重绘，窗口失焦不再强行降帧至 20 FPS。
- **3D 详情双向切换接力**：从波浪 3D 详情切入档案墙，或从档案墙 3D 详情回切波浪阵列时，`setLayoutMode` 释放旧详情相机锁并捕获实时位姿，通过 `WallCameraShot` 做 C² 连续接力，消除回跳总览与折返抽搐。

## 数据行为

- 每次请求 50 条公开 Summary，按最新排序；请求使用 `{ credentials: 'omit' }`。
- `page` 是 URL 查询参数，非法值回退到第 1 页；翻页不重建 WebGL 实例。
- 默认选中本页第一条 Summary，之后只为当前选中的 slug 请求详情。
- 详情 query key 为 `['explore', 'public', 'demo-detail', slug]`，`staleTime` 为 5 分钟，已取得的公开详情直接复用 TanStack Query 缓存。
- 只有非墓碑态（复用 `isTombstone`）、具备有效 `demoType` 且标题非空的详情才可 hydrate（兼容 `publishedAt === null` 的公开种子作品）；query state 必须是 `success`。当前详情 refetch 失败时，该 slug 的旧详情不再进入 dataset。
- Summary 决定 slug、标题、封面、创建日期和主分类；Detail 只补齐作者、模型、简介、评分与下载数。
- 主分类按 `genre → technique → subject → 原数组首项` 选择；空标签使用「未分类」。`columns` 与 `categories` 来自去重后的主分类。
- 作品来源固定为当前 origin 下的 `/demos/{slug}`。
- 当前 API 没有首轮提示词与可信模型票数，适配器分别传 `prompt: null` 和 `modelVotes={null}`；作品评分不能换算成模型票数。
- 列表失败、空列表与 WebGL 不可用时的降级出口统一指向 `/rankings`（排行榜），避免从 3D `/explore` 跳回同为 3D 的 `/demos`。

## 场景生命周期

1. `compileSceneAsync()` 包装 Three.js 官方 `compileAsync()`。它先保存 render target、cube face 和 mipmap level，取得 Promise 后立刻恢复，避免异步编译期间把 renderer 留在离屏目标。
2. `DeferredDispose` 统计在途编译。组件卸载时先停止输入、取消 pointer、移除 canvas、停止 rAF 和 resize 观察，再将材质、composer、renderer 与上下文释放排队到编译结束。
3. `runSequentialWhileActive()` 在每一档质量预热后重新检查 disposed；卸载后不再启动第二次预热。
4. 无封面、场景加载失败、WebGL 不可用和组件异常都有主站中文 fallback；重试会创建新的 lazy loader 和错误边界 key，避免复用首次失败结果。
5. 永久 WebGL context loss 没有可用于 `compileAsync()` 的取消 API。若内部轮询永不结束，安全释放会推迟到页面重载；该残余边界见 [`已知松点 §81`](../已知松点.md#81-档案场景在永久-webgl-context-loss-下可能延迟释放)。

## 不可破坏的组件约束

- 页面只能从 `web/src/components/ui` 导入 `ArchiveShowcase`（以及 `archive-showcase` 的 `preloadArchiveShowcase`），不能直接导入 Ring UI 或 `web/src/components/ui/archive` 内部模块。
- 三个 Dev Room 注册项必须存在：`archive-showcase/default`、`archive-showcase/empty`、`archive-showcase/reduced-motion`。
- `/`、`/demos`、`/explore` 必须共用 `ArchiveStageLayout` 挂载，不得把三者拆成各自独立重建 WebGL 的路由页；单测直接挂载 `HomePage` / `DemosPage` / `ExplorePage` 时由 `ArchiveStageHostContext` 自动回退渲染。
- `WallModel` 的材质修改（关闭满屏 `transmission`、强制 `FrontSide`）只能作用在墙面克隆材质上，绝不能污染主卡 `scene.model` 的双面与透射材质。
- 公开展示之外的详情不能通过 query cache 或重新选择页面记录回灌；缺失的提示词、模型、作者和评分必须使用明确的 `null` 或中文占位，不得编造。
- 粘到 glTF UV 上的 `CanvasTexture` 保持 `flipY = false`；所有非常量底数的分数次 `pow()` 需要正值保护。
- 指针模块通过 getter 读取运行期可变引用，不缓存构造时快照；场景卸载后不能再更新输入、帧、resize、指针或继续质量预热。

## 任务 → 源码 → 检查

命令默认在 `web/` 下运行。

| 任务                                     | 主要源码                                                                          | 最小检查                                                                                                              |
| ---------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 共享舞台、`/`、`/demos`、`/explore` 切换 | `ArchiveStageLayout.tsx`、`ArchiveStageView.tsx`、`HomePage.test.tsx`             | `pnpm test -- HomePage.test.tsx DemosPage.test.tsx ExplorePage.test.tsx AppShell.test.tsx`                            |
| 公开列表/详情查询和缓存                  | `use-explore-data.ts`、`archive-adapter.ts`                                       | `pnpm test -- ExplorePage.test.tsx archive-adapter.test.ts`                                                           |
| 档案墙转场、冷启动预热与详情双向接力     | `archive-wall*.ts`、`scene-runtime/wall*.ts`、`archive-wall-prewarm.test.ts`      | `pnpm test -- archive-wall.test.ts archive-wall-light.test.ts archive-wall-prewarm.test.ts`                           |
| wrapper、lazy、错误边界与 Dev Room       | `archive-showcase.tsx`、`archive-showcase.demo.tsx`、`registry.tsx`               | `pnpm test -- archive-showcase.test.tsx archive-showcase-retry.test.tsx` + `pnpm check:ui`                            |
| 场景卸载/异步编译                        | `scene-runtime/lifecycle.ts`、`compile-prewarm.ts`、`lifecycle.test.ts`           | `pnpm test -- scene-runtime/lifecycle.test.ts`                                                                        |
| 数据归一化与排序                         | `data-normalize.ts`、`data-store.ts`、`data-sort.ts`                              | `pnpm test -- data-split.test.ts data-stats.test.ts`                                                                  |
| 卡面与详情绘制                           | `scene-card-painting.ts`、`detail-card-surface*.ts`                               | `pnpm test -- scene-card-painting.test.ts detail-card-surface.test.ts`                                                |
| 构建、类型与契约                         | `vite.config.ts`、全量前端源码                                                    | `pnpm typecheck` + `pnpm exec eslint src` + `pnpm check:ui` + `pnpm build`                                            |
| 浏览器端到端                             | `/`、`/demos`、`/explore` 与常规业务页                                            | `pnpm test:e2e`                                                                                                       |

## 已完成的验证（2026-12-14）

- TypeScript：3 个 `tsconfig` 均通过。
- ESLint 与 Prettier：全部通过。
- Vitest 全量套件：**123 个测试文件、699 条测试全部通过**（含共享 3D 舞台跨路由单实例验证、档案墙冷启动预热、3D 详情双向切换零跳变单测）。
- UI 契约：`pnpm check:ui` 通过（16 个组件、48 个注册项、6 个分类、678 个文件）。
- Vite 生产构建：通过（清理旧首页与旧作品库后，主包降至 `index.js` ~711 kB / `index.css` ~394 kB；`archive` JS ~1,414 kB / CSS ~495 kB）。
- 真实 Chrome（D3D11 WebGL）开发服务器线上实测：
  - `/` 首页满屏渲染 3D 波浪阵列；点击顶栏「作品库」（`/demos`）验证 `sameCanvas: true`，同一画布原地播放波浪收起 → 档案墙升起；点击顶栏「探索」（`/explore`）同样复用画布并显露页内切换条；进入「排行榜」（`/rankings`）正常卸载画布显示页脚；控制台报错 0 条。
  - 波浪 3D 详情 ↔ 档案墙双向切换连续帧实测通过，无镜头回跳与折返抽搐。
  - 档案墙滚轮与点击实测 170+ FPS（`adaptiveScale: 1`），冷启动首帧无同步编译卡死。

## 已知待办与尚未覆盖

- **代码门禁提醒**：`web/src/components/ui/archive/scene.ts` 当前约 806 行，超出仓库 `file-size` 门禁 800 行硬红线，合入 `dev` 前必须拆分瘦身；同时大规模重构提交在提 PR 时需按 `pr-guard` 单 PR ≤ 20 手写文件约束分批拆分。
- **功能路线**：`/` 精选策展接入、`/demos` 排序与多维筛选回归、墙卡 Summary「未加载」占位处理等详细待办见 [SHOWCASE-GALLERY-ROADMAP.md](SHOWCASE-GALLERY-ROADMAP.md)。
- **文档待同步**：[`DESIGN.md`](./DESIGN.md) 与 [`DATA-INTEGRATION.md`](./DATA-INTEGRATION.md) 中仍保留「仅覆盖 `/explore`」表述，待路由与视觉方案最终定稿后统一更新。
- **测试覆盖缺口**：
  - 完整 Playwright E2E 套件尚未在本次首页/作品库替换后重跑与适配旧 DOM 断言。
  - Safari、Firefox、真实触屏、低端 GPU 和真实读屏器尚未实测。
  - 永久 WebGL context loss 下的资源释放时延与 CI bundle budget。
