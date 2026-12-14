import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, Outlet, matchPath, useLocation, useNavigate } from 'react-router';
import { getUnreadNotificationCount } from '@/api';
import { DeskBackdrop } from '@/components/desk-backdrop';
import { SwitchToDefaultLink, VariantFallbackNotice } from '@/components/layout/variant-rescue';
import { Button, Icon, Input, Menu, NavList, type MenuItem } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { primaryNav, userNav } from './navigation';
import { RouteTitle } from './RouteTitle';
import { pages, type PageEntry } from './routes';

interface NavIndicatorState {
  left: number;
  width: number;
  visible: boolean;
  accent: boolean;
  animated: boolean;
}

const INITIAL_NAV_INDICATOR: NavIndicatorState = {
  left: 0,
  width: 0,
  visible: false,
  accent: false,
  animated: false,
};

/**
 * 站点外壳：莱茵生命「纯无底」无框顶栏（全屏 3D 页透明悬浮去白边）+ 标本台底纹 + 页脚。
 */
export function AppShell({ entries = pages }: { entries?: readonly PageEntry[] } = {}) {
  const { me, isLoading, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const fullChrome = entries.some(
    (page) =>
      page.chrome === 'full' && matchPath({ path: page.path, end: true }, location.pathname),
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState('');
  const primaryNavRef = useRef<HTMLDivElement>(null);
  const [navIndicator, setNavIndicator] = useState<NavIndicatorState>(INITIAL_NAV_INDICATOR);

  const unread = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: async () => {
      const response = await getUnreadNotificationCount();
      if (response.status !== 200) throw new Error('未读数加载失败');
      return response.data.count;
    },
    enabled: me !== null,
    refetchInterval: 60_000,
  });

  const primary = primaryNav(me);
  const user = userNav(me).map((item) =>
    item.id === 'notifications' && unread.data ? { ...item, badge: unread.data } : item,
  );

  useEffect(() => {
    setMobileOpen(false);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [location.pathname]);

  useEffect(() => {
    const view =
      location.pathname === '/' ? 'home' : location.pathname === '/demos' ? 'demos' : null;
    if (view) {
      document.body.setAttribute('data-view', view);
    } else {
      document.body.removeAttribute('data-view');
    }
    return () => {
      document.body.removeAttribute('data-view');
    };
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const syncNavIndicator = useCallback((allowSlide: boolean) => {
    const container = primaryNavRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>(
      "[aria-current='page'], [data-active='true']",
    );
    if (!activeEl) {
      setNavIndicator((prev) =>
        !prev.visible && !prev.animated
          ? prev
          : { ...prev, visible: false, animated: prev.visible && allowSlide },
      );
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const activeRect = activeEl.getBoundingClientRect();
    const left = Math.round((activeRect.left - containerRect.left) * 2) / 2;
    const width = Math.round(activeRect.width * 2) / 2;
    const accent = activeEl.getAttribute('href') === '/submit';

    setNavIndicator((prev) => {
      const nextAnimated = allowSlide && prev.visible;
      if (
        prev.left === left &&
        prev.width === width &&
        prev.visible &&
        prev.accent === accent &&
        prev.animated === nextAnimated
      ) {
        return prev;
      }
      return { left, width, visible: true, accent, animated: nextAnimated };
    });
  }, []);

  useLayoutEffect(() => {
    syncNavIndicator(true);
  }, [location.pathname, primary.length, syncNavIndicator]);

  useEffect(() => {
    const resync = () => syncNavIndicator(false);
    window.addEventListener('resize', resync);

    const container = primaryNavRef.current;
    const observer =
      typeof ResizeObserver !== 'undefined' && container ? new ResizeObserver(resync) : null;
    if (observer && container) {
      observer.observe(container);
    }

    let cancelled = false;
    void document.fonts?.ready.then(() => {
      if (!cancelled) resync();
    });

    return () => {
      cancelled = true;
      window.removeEventListener('resize', resync);
      observer?.disconnect();
    };
  }, [syncNavIndicator]);

  const current = location.pathname + location.search;
  const loginTo = '/login?return_to=' + encodeURIComponent(current);
  const showGridBg =
    !fullChrome &&
    (location.pathname === '/search' || location.pathname.startsWith('/classifications/'));

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    const q = searchDraft.trim();
    navigate(q === '' ? '/search' : '/search?q=' + encodeURIComponent(q));
    setMobileOpen(false);
  }

  const menuItems: MenuItem[] = [
    ...user.map((item) => ({ id: item.id, label: item.label, to: item.to, badge: item.badge })),
    {
      id: 'logout',
      label: '登出',
      danger: true,
      onSelect: () => void signOut().then(() => navigate('/')),
    },
  ];

  return (
    <div
      className={
        fullChrome
          ? 'pp-shell flex h-dvh flex-col overflow-hidden'
          : 'pp-shell flex min-h-screen flex-col'
      }
    >
      <VariantFallbackNotice />
      <RouteTitle />
      <a href="#main" className="pp-skip-link">
        跳到正文
      </a>

      {fullChrome ? null : <DeskBackdrop hasGridBg={showGridBg} />}

      {showGridBg ? (
        <div className="pp-grid-bg" aria-hidden="true">
          <i className="pp-grid-cross pp-grid-cross--tl" />
          <i className="pp-grid-cross pp-grid-cross--tr" />
          <i className="pp-grid-cross pp-grid-cross--bl" />
          <i className="pp-grid-cross pp-grid-cross--br" />
        </div>
      ) : null}

      <header
        className={
          fullChrome
            ? 'pp-topbar-wrap pp-topbar-wrap--overlay shrink-0'
            : 'pp-topbar-wrap shrink-0'
        }
      >
        <div className="pp-topbar">
          <div className="pp-topbar__group">
            <div className="pp-pill">
              <Link to="/" className="pp-brand">
                <span className="pp-brand__mark" aria-hidden="true">
                  <Icon name="logo" size={15} />
                </span>
                <span>DeepDemos 展示</span>
              </Link>

              <span className="pp-pill-sep hidden lg:block" aria-hidden="true" />

              <div ref={primaryNavRef} className="pp-nav-track relative hidden min-w-0 lg:flex">
                <NavList
                  ariaLabel="主导航"
                  items={primary}
                  onNavigate={() => setMobileOpen(false)}
                  className="pp-nav-pill min-w-0"
                />
                <span
                  aria-hidden="true"
                  data-testid="primary-nav-indicator"
                  data-visible={navIndicator.visible ? 'true' : 'false'}
                  data-animated={navIndicator.animated ? 'true' : 'false'}
                  data-accent={navIndicator.accent ? 'true' : 'false'}
                  className="pp-nav-indicator"
                  style={{
                    transform: `translate3d(${navIndicator.left}px, 0, 0)`,
                    width: `${navIndicator.width}px`,
                  }}
                />
              </div>
            </div>
          </div>

          <div className="pp-topbar__group">
            <form
              className="pp-pill pp-search-pill hidden min-w-0 lg:inline-flex"
              onSubmit={submitSearch}
              role="search"
            >
              <div className="flex w-48 items-center gap-2 xl:w-56">
                <Input
                  borderless
                  fullWidth
                  type="search"
                  value={searchDraft}
                  onChange={(event) => setSearchDraft(event.target.value)}
                  placeholder="标题、简介或分类里的词"
                  aria-label="搜索作品"
                />
                <Button type="submit" inline className="pp-topbar-action">
                  搜索
                </Button>
              </div>
            </form>

            <div className="pp-pill pp-topbar-auth hidden lg:inline-flex">
              {isLoading ? (
                <span
                  className="mx-1 h-4 w-16 animate-pulse rounded-sm bg-[rgba(23,20,16,0.08)]"
                  aria-hidden="true"
                />
              ) : me ? (
                <Menu
                  ariaLabel="用户菜单"
                  label={me.displayName || me.username}
                  items={menuItems}
                  align="right"
                  onOpenChange={(open) => {
                    if (open) setMobileOpen(false);
                  }}
                />
              ) : (
                <Button inline className="pp-topbar-action" onClick={() => navigate(loginTo)}>
                  登录
                </Button>
              )}
            </div>

            <div className="pp-pill lg:hidden">
              <button
                type="button"
                aria-expanded={mobileOpen}
                aria-controls="mobile-nav"
                onClick={() => setMobileOpen((open) => !open)}
                className="pp-pill-btn"
              >
                {mobileOpen ? '关闭' : '菜单'}
              </button>
            </div>
          </div>
        </div>

        {mobileOpen ? (
          <div id="mobile-nav" className="pp-mobile-sheet lg:hidden">
            <form className="mb-3 flex items-end gap-2" onSubmit={submitSearch} role="search">
              <label className="flex flex-1 flex-col gap-1 text-sm text-[var(--ink-2)]">
                搜索
                <Input
                  fullWidth
                  type="search"
                  value={searchDraft}
                  onChange={(event) => setSearchDraft(event.target.value)}
                  placeholder="标题、简介或分类里的词"
                  aria-label="搜索作品"
                />
              </label>
              <Button type="submit">搜索</Button>
            </form>
            <NavList
              ariaLabel="主导航（移动端）"
              items={primary}
              orientation="vertical"
              onNavigate={() => setMobileOpen(false)}
            />
            <div className="mt-3 border-t border-[var(--line-1)] pt-3">
              {isLoading ? (
                <span
                  className="block h-8 w-28 animate-pulse rounded-full bg-[var(--cream-2)]"
                  aria-hidden="true"
                />
              ) : me ? (
                <>
                  <NavList
                    ariaLabel="个人区"
                    items={user}
                    orientation="vertical"
                    onNavigate={() => setMobileOpen(false)}
                  />
                  <div className="mt-2">
                    <Button onClick={() => void signOut().then(() => navigate('/'))}>登出</Button>
                  </div>
                </>
              ) : (
                <Button onClick={() => navigate(loginTo)}>登录</Button>
              )}
            </div>
          </div>
        ) : null}
      </header>

      <main
        id="main"
        className={
          fullChrome
            ? 'relative z-[1] flex min-h-0 flex-1 flex-col overflow-hidden'
            : 'relative z-[1] flex flex-1 flex-col'
        }
      >
        <Outlet />
      </main>

      {fullChrome ? null : (
        <footer className="pp-site-footer">
          <div className="pp-site-footer__inner">
            <span className="mr-auto text-[var(--ink-4)]">DeepDemos 展示</span>
            <Link to="/community-guidelines">社区规范</Link>
            <Link to="/me/history">浏览历史</Link>
            <Link to="/about">关于</Link>
            <SwitchToDefaultLink />
            {import.meta.env.DEV ? <Link to="/dev-room">开发房间</Link> : null}
          </div>
        </footer>
      )}
    </div>
  );
}
