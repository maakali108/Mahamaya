// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import AdminError from '@/app/admin/error';
import CatalogError from '@/app/admin/catalog/error';
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
describe('admin error boundaries', () => {
  it.each([['catalog', CatalogError], ['admin', AdminError]] as const)('%s retries without logging the raw error object', (_name, Boundary) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const reset = vi.fn();
    render(<Boundary error={Object.assign(new Error('email phone password OTP token'), { digest: '67944604' })} reset={reset} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(reset).toHaveBeenCalledOnce();
    expect(JSON.stringify(log.mock.calls)).not.toContain('email phone password OTP token');
  });
});
