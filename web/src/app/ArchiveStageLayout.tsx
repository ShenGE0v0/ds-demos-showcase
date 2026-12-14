import { Outlet, useLocation } from 'react-router';
import {
  ArchiveStageHostContext,
  ArchiveStageView,
  type ArchiveStageMode,
} from '@/routes/ArchiveStageView';

function resolveStageMode(pathname: string): ArchiveStageMode {
  return pathname === '/demos' ? 'demos' : 'home';
}

/**
 * 共享常驻 3D 档案舞台路由壳。
 *
 * 包裹 `/`（阵列）与 `/demos`（档案墙）：
 * 在这两条路由间导航时保持同一个 WebGL 场景挂载不销毁，直接播放 3D 阵列↔档案墙无缝转场。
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
