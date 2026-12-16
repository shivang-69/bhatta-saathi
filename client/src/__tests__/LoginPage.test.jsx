import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import LoginPage from '../pages/LoginPage';
import * as AuthContext from '../context/AuthContext';
import brand from '@shared/brand.json';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

function renderLogin(mode = 'bilingual', brandConfig = brand) {
  return render(
    <MemoryRouter>
      <DisplayModeProvider initialMode={mode}>
        <LoginPage brandConfig={brandConfig} />
      </DisplayModeProvider>
    </MemoryRouter>
  );
}

describe('LoginPage redesign', () => {
  let loginMock;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    loginMock = vi.fn().mockResolvedValue({ user: { id: 'u1' } });
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ login: loginMock, registrationMode: 'open' });
  });

  it('renders Hindi text in bilingual and hi modes, and omits Hindi in en mode', () => {
    const { unmount } = renderLogin('bilingual');
    expect(screen.getAllByText('लॉगिन').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Login').length).toBeGreaterThan(0);
    expect(screen.getAllByText('आपका पूरा भट्टा। एक आसान प्लेटफॉर्म।').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Your entire bhatta. One simple platform.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Complete production management').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Labour & payment tracking').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Stock, sales & accounts').length).toBeGreaterThan(0);
    unmount();

    const hiView = renderLogin('hi');
    expect(screen.getAllByText('लॉगिन').length).toBeGreaterThan(0);
    expect(screen.queryByText('Login')).not.toBeInTheDocument();
    expect(screen.getAllByText('आपका पूरा भट्टा। एक आसान प्लेटफॉर्म।').length).toBeGreaterThan(0);
    hiView.unmount();

    renderLogin('en');
    expect(screen.queryByText('लॉगिन')).not.toBeInTheDocument();
    expect(screen.queryByText('आपका पूरा भट्टा। एक आसान प्लेटफॉर्म।')).not.toBeInTheDocument();
    expect(screen.getAllByText('Login').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Your entire bhatta. One simple platform.').length).toBeGreaterThan(0);
  });

  it('toggles PIN visibility via Show/Hide button with aria-pressed', () => {
    renderLogin('bilingual');
    const pinInput = screen.getByLabelText(/4 अंकों का पिन/);
    expect(pinInput).toHaveAttribute('type', 'password');

    const toggleBtn = screen.getByRole('button', { name: /दिखाएँ|Show/ });
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggleBtn);

    expect(pinInput).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: /छिपाएँ|Hide/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('enforces digits-only and length limits on mobile (10) and PIN (4)', () => {
    renderLogin('bilingual');
    const mobileInput = screen.getByLabelText(/मोबाइल नंबर/);
    const pinInput = screen.getByLabelText(/4 अंकों का पिन/);

    fireEvent.change(mobileInput, { target: { value: '98abc7654321099' } });
    fireEvent.change(pinInput, { target: { value: '12ab3456' } });

    expect(mobileInput).toHaveValue('9876543210');
    expect(pinInput).toHaveValue('1234');
  });

  it('Remember me stores only mobile (never PIN), prefills it, and clears when unchecked', async () => {
    const first = renderLogin('bilingual');
    const mobileInput = screen.getByLabelText(/मोबाइल नंबर/);
    const pinInput = screen.getByLabelText(/4 अंकों का पिन/);
    const rememberCheckbox = screen.getByRole('checkbox');

    fireEvent.change(mobileInput, { target: { value: '9876543210' } });
    fireEvent.change(pinInput, { target: { value: '7890' } });
    fireEvent.click(rememberCheckbox);
    fireEvent.submit(mobileInput.closest('form'));

    await waitFor(() => expect(loginMock).toHaveBeenCalledWith({ mobile: '9876543210', pin: '7890' }));
    expect(localStorage.getItem('bs_remembered_mobile')).toBe('9876543210');
    expect(JSON.stringify(localStorage)).not.toContain('7890');
    first.unmount();

    renderLogin('bilingual');
    const prefilledMobile = screen.getByLabelText(/मोबाइल नंबर/);
    expect(prefilledMobile).toHaveValue('9876543210');
    const prefilledCheckbox = screen.getByRole('checkbox');
    expect(prefilledCheckbox).toBeChecked();

    fireEvent.click(prefilledCheckbox);
    expect(localStorage.getItem('bs_remembered_mobile')).toBeNull();
  });

  it('shows one generic bilingual error for wrong credentials and lockout wait time for ACCOUNT_LOCKED', async () => {
    const invalidErr = new Error('Invalid mobile number or PIN');
    invalidErr.status = 401;
    invalidErr.code = 'INVALID_CREDENTIALS';
    loginMock.mockRejectedValueOnce(invalidErr);

    renderLogin('bilingual');
    fireEvent.change(screen.getByLabelText(/मोबाइल नंबर/), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText(/4 अंकों का पिन/), { target: { value: '1111' } });
    fireEvent.submit(screen.getByLabelText(/मोबाइल नंबर/).closest('form'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('मोबाइल नंबर या पिन गलत है');
    expect(alert).toHaveTextContent('Incorrect mobile number or PIN');

    const lockErr = new Error('Account temporarily locked');
    lockErr.status = 429;
    lockErr.code = 'ACCOUNT_LOCKED';
    lockErr.details = { lockedUntil: new Date(Date.now() + 5 * 60000).toISOString() };
    loginMock.mockRejectedValueOnce(lockErr);

    fireEvent.submit(screen.getByLabelText(/मोबाइल नंबर/).closest('form'));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('5 मिनट');
      expect(screen.getByRole('alert')).toHaveTextContent('5 minute(s)');
    });
  });

  it('blocks double submit while login request is in flight', async () => {
    let resolveLogin;
    loginMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLogin = resolve;
        })
    );

    renderLogin('bilingual');
    const form = screen.getByLabelText(/मोबाइल नंबर/).closest('form');
    fireEvent.change(screen.getByLabelText(/मोबाइल नंबर/), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText(/4 अंकों का पिन/), { target: { value: '1234' } });

    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(loginMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /लॉगिन हो रहा है/ })).toBeDisabled();

    resolveLogin({ user: { id: 'u1' } });
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true }));
  });

  it('respects showTerms, allowPublicRegister, and server registrationMode (open, invite, closed)', () => {
    const { unmount } = renderLogin('bilingual', {
      ...brand,
      showTerms: false,
      allowPublicRegister: false,
    });
    expect(screen.queryByText(/नियम और शर्तें/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Register a new bhatta/)).not.toBeInTheDocument();
    unmount();

    // Even when brandConfig allows it, closed registrationMode hides the link
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ login: loginMock, registrationMode: 'closed' });
    const { unmount: unmountClosed } = renderLogin('bilingual', {
      ...brand,
      showTerms: false,
      allowPublicRegister: true,
    });
    expect(screen.queryByText(/Register a new bhatta/)).not.toBeInTheDocument();
    unmountClosed();

    // Invite mode shows the register link
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ login: loginMock, registrationMode: 'invite' });
    const { unmount: unmountInvite } = renderLogin('bilingual', {
      ...brand,
      showTerms: false,
      allowPublicRegister: true,
    });
    expect(screen.getByText(/Register a new bhatta/)).toBeInTheDocument();
    unmountInvite();

    // Open mode shows the register link
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ login: loginMock, registrationMode: 'open' });
    renderLogin('bilingual', {
      ...brand,
      showTerms: true,
      allowPublicRegister: true,
    });
    expect(screen.getByText(/नियम और शर्तें/)).toBeInTheDocument();
    expect(screen.getByText(/Register a new bhatta/)).toBeInTheDocument();
  });

  it('validates mobile and PIN before calling login and opens Forgot PIN recovery help for munshi and owner', () => {
    renderLogin('bilingual');
    const form = screen.getByLabelText(/मोबाइल नंबर/).closest('form');

    fireEvent.change(screen.getByLabelText(/मोबाइल नंबर/), { target: { value: '12345' } });
    fireEvent.change(screen.getByLabelText(/4 अंकों का पिन/), { target: { value: '1234' } });
    fireEvent.submit(form);
    expect(loginMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid 10-digit Indian mobile number');

    fireEvent.change(screen.getByLabelText(/मोबाइल नंबर/), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText(/4 अंकों का पिन/), { target: { value: '12' } });
    fireEvent.submit(form);
    expect(loginMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('PIN must be exactly 4 digits');

    fireEvent.click(screen.getByRole('button', { name: /Forgot PIN\?/ }));
    expect(screen.getByText(/Munshi \/ Staff: contact your bhatta owner or admin/)).toBeInTheDocument();
    expect(screen.getByText(/Owner: contact support for PIN recovery/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: brand.supportContact })).toHaveAttribute('href', 'tel:+919876500000');
  });
});
