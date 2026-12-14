import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, test } from 'vitest';
import { RankingsPage } from './RankingsPage';

describe('RankingsPage（排行榜）', () => {
  test('渲染正在施工中提示与返回展示/作品库入口', () => {
    render(
      <MemoryRouter>
        <RankingsPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 1, name: '排行榜' })).toBeInTheDocument();
    expect(screen.getByText('正在施工中')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '返回展示' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: '前往作品库' })).toHaveAttribute('href', '/demos');
  });
});
