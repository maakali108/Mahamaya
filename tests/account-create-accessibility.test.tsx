// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
vi.mock('@/lib/admin/account-actions', () => ({ createAccountAction: vi.fn() }));
import { AccountCreateForm } from '@/components/admin/account-create-form';

afterEach(cleanup);
describe('account creation form accessible controls', () => {
  it.each(['business_admin', 'chartered_accountant'])('provides labeled mobile and password controls for %s', async (role) => {
    const user = userEvent.setup();
    render(<AccountCreateForm areas={[]} warehouses={[]} canCreatePrivileged />);
    await user.selectOptions(screen.getByLabelText('Account type'), role);
    expect(screen.getByLabelText('Full name')).toBeTruthy();
    expect(screen.getByLabelText('Phone')).toHaveProperty('required', true);
    expect(screen.getByLabelText('Email')).toHaveProperty('required', true);
    expect(screen.getByLabelText('Password')).toHaveProperty('type', 'password');
    expect(screen.getByLabelText('Confirm password')).toHaveProperty('type', 'password');
    expect(screen.getByRole('button', { name: 'Create account' })).toBeTruthy();
  });
  it('does not offer privileged account types to other operators', () => {
    render(<AccountCreateForm areas={[]} warehouses={[]} canCreatePrivileged={false} />);
    expect(screen.queryByRole('option', { name: /Business Admin/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /Chartered Accountant/ })).toBeNull();
  });
});
