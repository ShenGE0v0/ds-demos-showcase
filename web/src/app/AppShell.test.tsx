import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Me } from '@/api';
import { getUnreadNotificationCount } from '@/api';
import { AppShell } from './AppShell';
import type { PageEntry } from './routes';

const auth = vi.hoisted(() => ({
  me: null as Me | null,
  isLoading: false,
  signOut: vi.fn(),
}));

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({
    ...auth,
    setMe: vi.fn(),
    isError: false,
  }),
}));

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return { ...actual, getUnreadNotificationCount: vi.fn() };
});

function me(permissions: string[] = []): Me {
  return {
    sub: 'u1',
    username: 'alice',
    displayName: 'Alice',
    email: 'a@example.com',
    role: 'user',
    status: 'active',
    level: 0,
    createdAt: '2026-01-01T00:00:00+08:00',
    permissions,
  } as Me;
}

function renderShell(initialPath = '/', entries?: readonly PageEntry[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route element={<AppShell entries={entries} />}>
            <Route path="/" element={<div>首页画布</div>} />
            <Route path="/demos" element={<div>作品库画布</div>} />
            <Route path="/explore" element={<div>探索施工页</div>} />
            <Route path="/rankings" element={<div>排行榜施工页</div>} />
            <Route path="/submit" element={<div>投稿施工页</div>} />
            <Route path="/login" element={<div>登录施工页</div>} />
            <Route path="/about" element={<div>正文</div>} />
            <Route path="/full-canvas" element={<div>全屏画布</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  auth.me = me();
  auth.isLoading = false;
  vi.mocked(getUnreadNotificationCount).mockReset();
  vi.mocked(getUnreadNotificationCount).mockResolvedValue({
    status: 200,
    data: { count: 3 },
  } as never);
});

describe('AppShell 导航', () => {
  test('一级入口是作品库 / 排行榜 / 投稿', () => {
    renderShell();
    const nav = screen.getByRole('navigation', { name: '主导航' });
    expect(within(nav).getByRole('link', { name: '作品库' })).toHaveAttribute('href', '/demos');
    expect(within(nav).getByRole('link', { name: '探索' })).toHaveAttribute('href', '/explore');
    expect(within(nav).getByRole('link', { name: '排行榜' })).toHaveAttribute('href', '/rankings');
    expect(within(nav).getByRole('link', { name: '投稿' })).toHaveAttribute('href', '/submit');
  });

  test('登录后用用户菜单放个人入口与通知角标', async () => {
    renderShell();
    fireEvent.click(screen.getByRole('button', { name: 'Alice' }));
    await screen.findByRole('menuitem', { name: /通知/ });
    await waitFor(() =>
      expect(screen.getByRole('menuitem', { name: /通知/ })).toHaveTextContent('3'),
    );
    expect(screen.getByRole('menuitem', { name: '我的作品' })).toHaveAttribute('href', '/me/demos');
    expect(screen.getByRole('menuitem', { name: '登出' })).toBeInTheDocument();
  });

  test('管理员在用户菜单里看到管理入口', async () => {
    auth.me = me(['demo.review']);
    renderShell();
    fireEvent.click(screen.getByRole('button', { name: 'Alice' }));
    expect(await screen.findByRole('menuitem', { name: '管理' })).toHaveAttribute(
      'href',
      '/admin/inbox',
    );
  });

  test('访客看到登录按钮，没有用户菜单', () => {
    auth.me = null;
    renderShell();
    expect(screen.getByRole('button', { name: '登录' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Alice' })).toBeNull();
  });

  test('移动端菜单包含一级入口与登录', () => {
    auth.me = null;
    renderShell();
    fireEvent.click(screen.getByRole('button', { name: '菜单' }));
    const nav = screen.getByRole('navigation', { name: '主导航（移动端）' });
    expect(within(nav).getByRole('link', { name: '作品库' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '登录' }).length).toBeGreaterThan(0);
  });

  test('页脚有切回默认版的出口，且不写死当前 default', () => {
    renderShell('/about');
    expect(screen.getByRole('link', { name: '切回默认版' })).toHaveAttribute(
      'href',
      '/_frontend/default?next=%2Fabout',
    );
  });

  test('默认路由渲染页脚且不锁死视口高度，顶栏保持普通文档流不遮正文', () => {
    const { container } = renderShell('/about');
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(container.firstElementChild).toHaveClass('min-h-screen');
    expect(container.firstElementChild).not.toHaveClass('h-dvh');
    expect(screen.getByRole('banner')).not.toHaveClass('pp-topbar-wrap--overlay');
    expect(screen.getByRole('main')).not.toHaveClass('overflow-hidden');
  });

  test('首页、作品库与施工页均锁满单屏视口、悬浮顶栏去白边并隐藏站点页脚', () => {
    for (const path of ['/', '/demos', '/explore', '/rankings', '/submit', '/login']) {
      const { container, unmount } = renderShell(path);
      expect(screen.queryByRole('contentinfo')).toBeNull();
      expect(container.firstElementChild).toHaveClass('h-dvh', 'overflow-hidden');
      expect(screen.getByRole('banner')).toHaveClass('pp-topbar-wrap--overlay');
      expect(screen.getByRole('main')).toHaveClass('min-h-0', 'flex-1', 'overflow-hidden');
      unmount();
    }
  });

  test('chrome 为 full 的路由锁满单屏视口、悬浮顶栏并隐藏站点页脚', () => {
    const fullEntry: PageEntry = {
      id: 'full-canvas',
      path: '/full-canvas',
      title: '全屏画布',
      group: 'public',
      access: { kind: 'public' },
      width: 'wide',
      availability: 'ready',
      chrome: 'full',
    };
    const { container } = renderShell('/full-canvas', [fullEntry]);
    expect(screen.queryByRole('contentinfo')).toBeNull();
    expect(container.firstElementChild).toHaveClass('h-dvh', 'overflow-hidden');
    expect(screen.getByRole('banner')).toHaveClass('shrink-0', 'pp-topbar-wrap--overlay');
    expect(screen.getByRole('main')).toHaveClass('min-h-0', 'flex-1', 'overflow-hidden');
  });

  test('主导航底部横杠首次就位不飞入，在导航项之间切换启用滑动动画，切回首页时淡出', () => {
    renderShell('/demos');
    const indicator = screen.getByTestId('primary-nav-indicator');
    expect(indicator).toHaveAttribute('data-visible', 'true');
    expect(indicator).toHaveAttribute('data-animated', 'false');
    expect(indicator).toHaveAttribute('data-accent', 'false');

    fireEvent.click(within(screen.getByRole('navigation', { name: '主导航' })).getByRole('link', { name: '探索' }));
    expect(indicator).toHaveAttribute('data-visible', 'true');
    expect(indicator).toHaveAttribute('data-animated', 'true');
    expect(indicator).toHaveAttribute('data-accent', 'false');

    fireEvent.click(within(screen.getByRole('navigation', { name: '主导航' })).getByRole('link', { name: '投稿' }));
    expect(indicator).toHaveAttribute('data-visible', 'true');
    expect(indicator).toHaveAttribute('data-animated', 'true');
    expect(indicator).toHaveAttribute('data-accent', 'true');

    fireEvent.click(screen.getByRole('link', { name: 'DeepDemos 展示' }));
    expect(indicator).toHaveAttribute('data-visible', 'false');
  });
});
