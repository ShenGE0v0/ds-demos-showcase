import { ArchiveStageView, useInsideArchiveStageHost } from './ArchiveStageView';

/** 首页（/）：以探索阵列展示公开作品；在共享路由壳内复用常驻 3D 舞台。 */
export function HomePage() {
  if (useInsideArchiveStageHost()) return null;
  return <ArchiveStageView mode="home" />;
}
