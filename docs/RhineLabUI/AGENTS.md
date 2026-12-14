# RhineLabUI 前端设计与开发规范

本文件说明 RhineLabUI 在主站的职责与档案组件约束。仓库根
[`AGENTS.md`](../../AGENTS.md) 仍是全部工作的最高优先级规则；分支、PR、CI、
依赖、代码分层、权限、提交与验证的总流程均以根文件为准，本文不复制一套并行规则。

## 职责范围

RhineLabUI **负责全站前端设计与实现，参与部分后端设计**。

- 统筹主站页面、全局导航、布局、控件库和交互的一致性，覆盖动效、响应式布局、
  触屏、键盘与无障碍。修改控件时同步 Dev Room 示例和前端测试。
- 首页、作品库、探索页共用 3D 档案舞台。卡匣材质、镜头和相纸动效适用于档案场景，
  其他业务页面按各自的内容和操作需求设计。
- 按具体任务参与后端接口、数据语义和前后端交互设计，与对应负责人核对权限、
  兼容性及失败行为。涉及契约变更时先改 OpenAPI，再生成代码并验证，不手改生成物。
- 单次改动范围以任务为准。部署、基础设施及权限策略的变更按各自流程另行确认。

## 身份与维护边界

- 组件最初从 `RhineLabUI_Deepdemos` 仓库的
  `8bd2eb33fed70face7755205f0ae2d56b1fbb5d3` 导入。
- 导入完成后，源码由 `ds-demos-showcase` 主站维护；上游仓库只保留来源、
  署名和历史参考价值，不再单独决定主站实现。
- 当前迁移分支为 `feat/archive-explore`，从 `dev@3151d5b` 切出。实际分支和
  工作树状态以 `git status`、`git rev-parse` 为准，文档不代替实时 Git 状态。
- 本目录文档的分工：
  - [SHOWCASE-GALLERY-ROADMAP.md](SHOWCASE-GALLERY-ROADMAP.md)：展示与作品库重构清单。
  - [HANDOFF.md](HANDOFF.md)：接手入口、源码路由、当前边界和验证记录。
  - [DATA-INTEGRATION.md](DATA-INTEGRATION.md)：`/explore` 数据流、字段映射和组件 Props。
  - [DESIGN.md](DESIGN.md)：仍生效的视觉、三维、交互与动效规范。
  - [AUDIT.md](AUDIT.md)：上游历史审计与本次主站迁移审计。
  - [CHANGELOG.md](CHANGELOG.md)：按时间倒序的迁移和复验记录。
  - [PR15-ATTRIBUTION.md](PR15-ATTRIBUTION.md)：PR #15 优化来源与署名。

## 源码与组件边界

- 运行源码位于 [`web/src/components/ui/archive/`](../../web/src/components/ui/archive/)。
- 主站公共 wrapper 位于
  [`web/src/components/ui/archive-showcase.tsx`](../../web/src/components/ui/archive-showcase.tsx)。
  页面只能从 `web/src/components/ui` 的自有控件库导入 `ArchiveShowcase`。
- `/explore` 的路由、适配器和查询状态分别位于
  [`ExplorePage.tsx`](../../web/src/routes/ExplorePage.tsx)、
  [`archive-adapter.ts`](../../web/src/features/explore/archive-adapter.ts) 和
  [`use-explore-data.ts`](../../web/src/features/explore/use-explore-data.ts)。
- 静态资源位于 [`web/public/archive/`](../../web/public/archive/)。
- 页面保留主站 `AppShell` 顶部导航，移除旧 `<Page>` 居中白底外壳，内容区以全宽沉浸式暖纸画布挂载档案场景。
- Three.js 和模型不能绕过 wrapper 直接进入页面；只有真实挂载 `ArchiveShowcase` 时才通过动态 `import('./archive')` 进入场景加载链。字体沿用上游内置 MiSans 4.3.1 分片（`web/public/archive/fonts/` + `web/src/components/ui/archive/fonts.css`）。

## 控件与 Dev Room

- 公共入口为 [`archive/index.ts`](../../web/src/components/ui/archive/index.ts)，
  主站导出与公开 Props 以 [`archive-showcase.tsx`](../../web/src/components/ui/archive-showcase.tsx)
  为准。
- Dev Room 必须保留以下注册项：
  - `archive-showcase/default`
  - `archive-showcase/empty`
  - `archive-showcase/reduced-motion`
- Dev Room 示例使用明确的虚构记录；不得复制真实用户数据、生产封面或提示词。
- 修改公开 Props、回调和可访问性行为时，同步修改 wrapper、Dev Room 示例及测试。

## 数据、资源与许可

- `/explore` 的当前数据源是主站公开 API，不读取上游 `content/archives.json`
  或 `.local-test-data/`。
- 列表读取公开 Summary，每页 50 条；`page` 写入 URL；只为当前选中 slug
  发起匿名详情请求。失败、非公开或无权限详情不得从旧缓存重新进入 dataset。
- 当前 API 没有首轮提示词和可信模型票数：`prompt` 传 `null`，
  `modelVotes` 传 `null`。不得用简介、评分或下载量伪造这两类信息。
- 场景资源必须从 `web/public/archive/` 解析；不要提交构建产物、真实业务快照
  或只对某台开发机有效的绝对路径。
- 源码沿用 `Copyright (c) 2026 LBEILC` 的 MIT 许可；供应商图标按各自 NOTICE/许可文件保留。新增或替换资源时必须同步来源与许可说明。

## 场景生命周期红线

- 官方 `renderer.compileAsync()` 只能经
  [`compile-prewarm.ts`](../../web/src/components/ui/archive/scene-runtime/compile-prewarm.ts)
  的 `compileSceneAsync()` 封装调用：取得 Promise 后立即恢复 render target。
- 卸载时立即停止输入、指针监听、rAF 更新、resize 监听和第二次质量预热，
  并移除 canvas；GPU/material/renderer 释放由
  [`DeferredDispose`](../../web/src/components/ui/archive/scene-runtime/lifecycle.ts)
  等待在途编译结束后执行。
- 永久 WebGL context loss 可能让 Three 的内部轮询一直不结束，资源会保留到
  页面重载。该边界记录在
  [`已知松点 §81`](../已知松点.md#81-档案场景在永久-webgl-context-loss-下可能延迟释放)；
  不得用吞错后强拆对象来掩盖。

## 常用检查

前端命令在 `web/` 下运行：

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm check:ui
```

文档可在仓库根目录检查：

```sh
node scripts/check-docs-refs.mjs
node scripts/check-loose-points.mjs
git diff --check
```

浏览器复验使用主站 Vite 服务，按需运行：

```sh
pnpm test:e2e
```

提交、推送、合并和 CI 门槛严格遵循根 [`AGENTS.md`](../../AGENTS.md)。
