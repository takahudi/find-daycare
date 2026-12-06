import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';

const fallback = ({ error }: { error: Error }) => createElement('p', { role: 'alert' }, `failed: ${error.message}`);

function boundaryWithError(error: Error, onReset?: () => void) {
  const boundary = new ErrorBoundary({ children: createElement('p', null, 'content'), fallback, onReset });
  boundary.state = { error };
  // サーバー描画では更新キューがないため、setState を同期の状態反映に置き換える。
  boundary.setState = (next) => {
    boundary.state = { ...boundary.state, ...(typeof next === 'function' ? next(boundary.state, boundary.props) : next) };
  };
  return boundary;
}

describe('ErrorBoundary', () => {
  it('エラーがなければ子要素をそのまま描画する', () => {
    const markup = renderToStaticMarkup(createElement(ErrorBoundary, { fallback }, createElement('p', null, 'content')));
    expect(markup).toBe('<p>content</p>');
  });

  it('Error はそのまま状態に保持する', () => {
    const error = new Error('boom');
    expect(ErrorBoundary.getDerivedStateFromError(error)).toEqual({ error });
  });

  it('Error でない値は Error に包む', () => {
    const { error } = ErrorBoundary.getDerivedStateFromError('boom');
    expect(error).toBeInstanceOf(Error);
    expect(error?.message).toBe('boom');
  });

  it('エラー時は代替表示を出し、reset で子要素に戻して onReset を呼ぶ', () => {
    const onReset = vi.fn();
    const boundary = boundaryWithError(new Error('boom'), onReset);
    expect(renderToStaticMarkup(createElement('div', null, boundary.render()))).toBe(
      '<div><p role="alert">failed: boom</p></div>',
    );
    boundary.reset();
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(renderToStaticMarkup(createElement('div', null, boundary.render()))).toBe('<div><p>content</p></div>');
  });
});
