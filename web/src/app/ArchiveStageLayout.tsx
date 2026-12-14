import { Outlet, useLocation } from 'react-router';
import {
  ArchiveStageHostContext,
  ArchiveStageView,
  type ArchiveStageMode,
} from '@/routes/ArchiveStageView';

function resolveStageMode(pathname: string): ArchiveStageMode {
  if (pathname === '/demos') return 'demos';
  if (pathname === '/explore') return 'explore';
  return 'home';
}

/**
 * 共享常驻 3D 档案舞台路由壳。
 *
 * 包裹 `/`（阵列）、`/demos`（档案墙）与 `/explore`（探索）：
 * 在这三条路由间导航时保持同一个 WebGL 场景挂载不销毁，直接播放 3D 阵列↔档案墙无缝转场。
 */
export function ArchiveStageLayout() {
  const { pathname } = useLocation();
  const mode = resolveStageMode(pathname);

  return (
    <ArchiveStageHostContext.Provider value={true}>
      <ArchiveStageView mode={mode} />
      <Outlet />
    </ArchiveStageHostContext.Provider>
  );
}
