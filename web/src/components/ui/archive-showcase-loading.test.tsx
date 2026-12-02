import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const wrapperLoader = vi.hoisted(() => ({
  attempts: 0,
}));

vi.mock('./archive', async () => {
  wrapperLoader.attempts += 1;
  const React = await import('react');
  return {
    ArchiveShowcase: () => React.createElement('div', null, 'archive mounted'),
  };
});

import { ArchiveShowcase } from './archive-showcase';

describe('ArchiveShowcase wrapper loading', () => {
  beforeEach(() => {
    wrapperLoader.attempts = 0;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  test('loading=true 时渲染暖纸无底加载屏而不渲染空态，也不触发动态导入 ./archive', async () => {
    const { rerender } = render(<ArchiveShowcase loading records={[]} />);

    const status = screen.getByRole('status', { name: '正在加载档案场景' });
    expect(status).toBeInTheDocument();
    expect(status).toHaveAttribute('data-entry', 'loading');
    expect(screen.getByText('探索档案')).toBeInTheDocument();
    expect(screen.getByText('DEEPDEMOS ARCHIVE')).toBeInTheDocument();
    expect(screen.getByText('01 / 03')).toBeInTheDocument();
    expect(screen.getByText('正在获取公开作品目录')).toBeInTheDocument();
    expect(screen.queryByText('点击进入 →')).not.toBeInTheDocument();
    expect(screen.queryByText('暂无作品')).not.toBeInTheDocument();
    expect(wrapperLoader.attempts).toBe(0);

    rerender(
      <ArchiveShowcase
        loading={false}
        records={[
          {
            id: 'example',
            title: '示例作品',
            source: 'https://example.test/demos/example',
          },
        ]}
      />,
    );

    expect(await screen.findByText('archive mounted')).toBeInTheDocument();
    expect(wrapperLoader.attempts).toBe(1);
  });
});
