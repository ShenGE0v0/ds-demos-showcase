import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';

const css = readFileSync(path.resolve(import.meta.dirname, '../styles/shell.css'), 'utf8');

/** 取一条规则正文（到第一个 `}` 为止）；取不到就让断言带着选择器名失败。 */
function rule(selector: string): string {
  const start = css.indexOf(selector + ' {');
  expect(start, selector).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start));
}

describe('站点外壳样式', () => {
  test('窄屏「菜单」是裸 button，浏览器默认外观必须由 .pp-pill-btn 自己清掉', () => {
    // 项目不引 Tailwind preflight（见 styles/global.css），没有全局 button 重置兜底：
    // 这条规则一缺，按钮就会露出灰底、2px 边框和 Arial
    const menu = rule('.pp-pill-btn');
    expect(menu).toMatch(/border: 0;/);
    expect(menu).toMatch(/background: none;/);
    expect(menu).toMatch(/font-family: inherit;/);
    expect(menu).toMatch(/cursor: pointer;/);
  });

  test('全屏 3D 页顶栏悬浮且去掉白色渐变遮罩，容器与投稿入口均纯无底', () => {
    expect(css).not.toContain('.pp-topbar-wrap::before');

    const overlay = rule('.pp-topbar-wrap--overlay');
    expect(overlay).toMatch(/position: absolute;/);
    expect(overlay).toMatch(/top: 0;/);

    const pill = rule('.pp-pill');
    expect(pill).toMatch(/background: transparent;/);
    expect(pill).toMatch(/border: 0;/);
    expect(pill).toMatch(/box-shadow: none;/);

    const submit = rule(".pp-nav-pill a[href='/submit']");
    expect(submit).toMatch(/background: transparent;/);
    expect(submit).toMatch(/box-shadow: none;/);
  });

  test('主导航滑动横杠包含位移/宽度/着色过渡，且在减弱动态效果下关闭过渡', () => {
    const animated = rule(".pp-nav-indicator[data-animated='true']");
    expect(animated).toMatch(/transform 320ms/);
    expect(animated).toMatch(/width 320ms/);
    expect(animated).toMatch(/background-color 240ms/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*\.pp-nav-indicator/);
  });
});
