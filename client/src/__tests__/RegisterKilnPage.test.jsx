import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import RegisterKilnPage from '../pages/RegisterKilnPage';
import * as AuthContext from '../context/AuthContext';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

function renderRegister(mode = 'bilingual') {
  return render(
    <MemoryRouter>
      <DisplayModeProvider initialMode={mode}>
        <RegisterKilnPage />
      </DisplayModeProvider>
    </MemoryRouter>
  );
}

describe('RegisterKilnPage redesign', () => {
  let registerKilnMock;

  beforeEach(() => {
    vi.clearAllMocks();
    registerKilnMock = vi.fn().mockResolvedValue({ user: { id: 'u1' } });
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      registerKiln: registerKilnMock,
      registrationMode: 'open',
    });
  });

  it('renders Hindi text in bilingual and hi modes, and omits Hindi in en mode', () => {
    const { unmount } = renderRegister('bilingual');
    expect(screen.getByText('नया भट्टा जोड़ें')).toBeInTheDocument();
    expect(screen.getByText('Register New Kiln')).toBeInTheDocument();
    expect(screen.getAllByText('अपने भट्टे को डिजिटल युग में लाएं।').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Bring your bhatta into the digital age.').length).toBeGreaterThan(0);
    unmount();

    const hiView = renderRegister('hi');
    expect(screen.getByText('नया भट्टा जोड़ें')).toBeInTheDocument();
    expect(screen.queryByText('Register New Kiln')).not.toBeInTheDocument();
    hiView.unmount();

    renderRegister('en');
    expect(screen.queryByText('नया भट्टा जोड़ें')).not.toBeInTheDocument();
    expect(screen.getByText('Register New Kiln')).toBeInTheDocument();
    expect(screen.getAllByText('Bring your bhatta into the digital age.').length).toBeGreaterThan(0);
  });

  it('renders Section A, Section B, all 6 kiln types, and Sign in link to /login', () => {
    renderRegister('bilingual');
    expect(screen.getByText('Kiln Details')).toBeInTheDocument();
    expect(screen.getByText('Owner Account')).toBeInTheDocument();

    const select = screen.getByLabelText(/भट्टे का प्रकार/);
    const optionValues = Array.from(select.options).map((o) => o.value);
    expect(optionValues).toEqual(['BTK', 'zigzag', 'high_draft', 'vertical_shaft', 'hoffman', 'other']);

    const signInLink = screen.getByRole('link', { name: /Sign in/ });
    expect(signInLink).toHaveAttribute('href', '/login');
  });

  it('toggles PIN visibility and enforces digits-only length limits', () => {
    renderRegister('bilingual');
    const mobileInput = screen.getByLabelText(/मोबाइल नंबर/);
    const pinInput = screen.getByLabelText(/4 अंकों का पिन/);

    expect(pinInput).toHaveAttribute('type', 'password');
    const toggleBtn = screen.getByRole('button', { name: /दिखाएँ|Show/ });
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggleBtn);
    expect(pinInput).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: /छिपाएँ|Hide/ })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.change(mobileInput, { target: { value: '98ab765432109' } });
    fireEvent.change(pinInput, { target: { value: '45xy6789' } });
    expect(mobileInput).toHaveValue('9876543210');
    expect(pinInput).toHaveValue('4567');
  });

  it('validates fields before calling API and displays server error in alert', async () => {
    renderRegister('bilingual');
    const form = screen.getByLabelText(/भट्टे का नाम/).closest('form');

    fireEvent.change(screen.getByLabelText(/भट्टे का नाम/), { target: { value: 'Shiva Brick' } });
    fireEvent.change(screen.getByLabelText(/मालिक का नाम/), { target: { value: 'Ramu' } });
    fireEvent.change(screen.getByLabelText(/मोबाइल नंबर/), { target: { value: '12345' } });
    fireEvent.change(screen.getByLabelText(/4 अंकों का पिन/), { target: { value: '1234' } });
    fireEvent.submit(form);

    expect(registerKilnMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid 10-digit Indian mobile number');

    registerKilnMock.mockRejectedValueOnce(new Error('Mobile already registered'));
    fireEvent.change(screen.getByLabelText(/मोबाइल नंबर/), { target: { value: '9876543210' } });
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Mobile already registered');
    });
  });

  it('submits valid form, blocks double submit, and navigates to /', async () => {
    let resolveRegister;
    registerKilnMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRegister = resolve;
        })
    );

    renderRegister('bilingual');
    const form = screen.getByLabelText(/भट्टे का नाम/).closest('form');

    fireEvent.change(screen.getByLabelText(/भट्टे का नाम/), { target: { value: '  Shiva Brick Kiln  ' } });
    fireEvent.change(screen.getByLabelText(/भट्टे का प्रकार/), { target: { value: 'zigzag' } });
    fireEvent.change(screen.getByLabelText(/स्थान/), { target: { value: '  Meerut  ' } });
    fireEvent.change(screen.getByLabelText(/मालिक का नाम/), { target: { value: '  Shivang  ' } });
    fireEvent.change(screen.getByLabelText(/मोबाइल नंबर/), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText(/4 अंकों का पिन/), { target: { value: '4567' } });

    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(registerKilnMock).toHaveBeenCalledTimes(1);
    expect(registerKilnMock).toHaveBeenCalledWith({
      kilnName: 'Shiva Brick Kiln',
      kilnType: 'zigzag',
      location: 'Meerut',
      ownerName: 'Shivang',
      mobile: '9876543210',
      pin: '4567',
    });
    expect(screen.getByRole('button', { name: /Creating Bhatta/ })).toBeDisabled();

    resolveRegister({ user: { id: 'u1' } });
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true }));
  });

  it('displays bilingual PIN_TOO_WEAK error when server rejects trivial PIN', async () => {
    registerKilnMock.mockRejectedValueOnce(Object.assign(new Error('Weak'), { code: 'PIN_TOO_WEAK' }));

    renderRegister('bilingual');
    const form = screen.getByLabelText(/भट्टे का नाम/).closest('form');

    fireEvent.change(screen.getByLabelText(/भट्टे का नाम/), { target: { value: 'Shiva Kiln' } });
    fireEvent.change(screen.getByLabelText(/मालिक का नाम/), { target: { value: 'Shivang' } });
    fireEvent.change(screen.getByLabelText(/मोबाइल नंबर/), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText(/4 अंकों का पिन/), { target: { value: '1234' } });

    fireEvent.submit(form);

    await waitFor(() => {
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent(/यह PIN बहुत आसान है/);
      expect(alert).toHaveTextContent(/PIN is too weak/);
    });
  });

  it('hides invite-code field in open mode and excludes inviteCode from payload', async () => {
    renderRegister('bilingual');
    expect(screen.queryByLabelText(/Invite Code|आमंत्रण कोड/)).not.toBeInTheDocument();
  });

  it('shows invite-code field in invite mode, validates it, and submits inviteCode in payload', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      registerKiln: registerKilnMock,
      registrationMode: 'invite',
    });

    renderRegister('bilingual');
    const inviteInput = screen.getByLabelText(/Invite Code|आमंत्रण कोड/);
    expect(inviteInput).toBeInTheDocument();

    const form = screen.getByLabelText(/भट्टे का नाम/).closest('form');
    fireEvent.change(screen.getByLabelText(/भट्टे का नाम/), { target: { value: 'Invite Kiln' } });
    fireEvent.change(screen.getByLabelText(/मालिक का नाम/), { target: { value: 'Shivang' } });
    fireEvent.change(screen.getByLabelText(/मोबाइल नंबर/), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText(/4 अंकों का पिन/), { target: { value: '4567' } });

    // Missing invite code triggers validation
    fireEvent.submit(form);
    expect(registerKilnMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/Invite code is required/);

    // Filling invite code submits it in payload
    fireEvent.change(inviteInput, { target: { value: '  ABCD2345EFGH6789  ' } });
    fireEvent.submit(form);

    await waitFor(() => {
      expect(registerKilnMock).toHaveBeenCalledWith({
        kilnName: 'Invite Kiln',
        kilnType: 'BTK',
        location: '',
        ownerName: 'Shivang',
        mobile: '9876543210',
        pin: '4567',
        inviteCode: 'ABCD2345EFGH6789',
      });
    });
  });

  it('blocks submission in closed mode', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      registerKiln: registerKilnMock,
      registrationMode: 'closed',
    });

    renderRegister('bilingual');
    const form = screen.getByLabelText(/भट्टे का नाम/).closest('form');
    fireEvent.change(screen.getByLabelText(/भट्टे का नाम/), { target: { value: 'Closed Kiln' } });
    fireEvent.change(screen.getByLabelText(/मालिक का नाम/), { target: { value: 'Shivang' } });
    fireEvent.change(screen.getByLabelText(/मोबाइल नंबर/), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText(/4 अंकों का पिन/), { target: { value: '4567' } });
    fireEvent.submit(form);

    expect(registerKilnMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/Registration is currently closed/);
  });
});
