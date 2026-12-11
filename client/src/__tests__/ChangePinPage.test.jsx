import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import * as AuthContextModule from '../context/AuthContext';
import ProtectedRoute from '../components/ProtectedRoute';
import ChangePinPage from '../pages/ChangePinPage';

describe('ChangePinPage & MUST_CHANGE_PIN route guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redirects user with mustChangePin=true from protected routes to /change-pin', () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: { id: 'u1', name: 'Munshi', mustChangePin: true },
      activeRole: 'munshi',
      loading: false,
      changePin: vi.fn(),
      logout: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <DisplayModeProvider initialMode="bilingual">
          <Routes>
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <div>Home Content</div>
                </ProtectedRoute>
              }
            />
            <Route
              path="/change-pin"
              element={
                <ProtectedRoute allowWhenMustChangePin>
                  <ChangePinPage />
                </ProtectedRoute>
              }
            />
          </Routes>
        </DisplayModeProvider>
      </MemoryRouter>
    );

    expect(screen.queryByText('Home Content')).toBeNull();
    expect(screen.getByText('अपना PIN बदलें')).toBeInTheDocument();
    expect(screen.getByText('Change your PIN')).toBeInTheDocument();
  });

  it('displays bilingual error for PIN_TOO_WEAK and submits valid PIN change', async () => {
    const mockChangePin = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('Weak'), { code: 'PIN_TOO_WEAK' }))
      .mockResolvedValueOnce({ changed: true });

    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: { id: 'u1', name: 'Munshi', mustChangePin: true },
      activeRole: 'munshi',
      loading: false,
      changePin: mockChangePin,
      logout: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/change-pin']}>
        <DisplayModeProvider initialMode="bilingual">
          <Routes>
            <Route path="/" element={<div>Home Unlocked</div>} />
            <Route path="/change-pin" element={<ChangePinPage />} />
          </Routes>
        </DisplayModeProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Current \/ Temporary PIN/), { target: { value: '4829' } });
    fireEvent.change(screen.getByLabelText(/New 4-digit PIN/), { target: { value: '1234' } });
    fireEvent.change(screen.getByLabelText(/Confirm New PIN/), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Change PIN/i }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/PIN is too weak/));

    fireEvent.change(screen.getByLabelText(/New 4-digit PIN/), { target: { value: '7531' } });
    fireEvent.change(screen.getByLabelText(/Confirm New PIN/), { target: { value: '7531' } });
    fireEvent.click(screen.getByRole('button', { name: /Change PIN/i }));

    await waitFor(() => expect(mockChangePin).toHaveBeenCalledWith('4829', '7531'));
    await waitFor(() => expect(screen.getByText('Home Unlocked')).toBeInTheDocument());
  });
});
