import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, test } from 'vitest';
import { LoginPage } from './LoginPage';

describe('LoginPage（登录）', () => {
  test('渲染正在施工中提示与返回展示/作品库入口', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 1, name: '登录' })).toBeInTheDocument();
    expect(screen.getByText('正在施工中')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '返回展示' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: '前往作品库' })).toHaveAttribute('href', '/demos');
  });
});
