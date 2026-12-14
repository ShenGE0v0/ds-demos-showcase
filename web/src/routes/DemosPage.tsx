import { ArchiveStageView, useInsideArchiveStageHost } from './ArchiveStageView';

/** 作品库（/demos）：以探索档案墙展示公开作品；在共享路由壳内复用常驻 3D 舞台。 */
export function DemosPage() {
  if (useInsideArchiveStageHost()) return null;
  return <ArchiveStageView mode="demos" />;
}
