import { ArchiveStageView, useInsideArchiveStageHost } from './ArchiveStageView';

/** 探索（/explore）：保留阵列与档案墙切换的完整档案场景；在共享路由壳内复用常驻 3D 舞台。 */
export function ExplorePage() {
  if (useInsideArchiveStageHost()) return null;
  return <ArchiveStageView mode="explore" />;
}
