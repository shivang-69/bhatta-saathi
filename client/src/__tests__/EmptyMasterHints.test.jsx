import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import * as AuthContextModule from '../context/AuthContext';
import PatherBulkEntryPage from '../pages/PatherBulkEntryPage';
import SettingsPage from '../pages/SettingsPage';
import * as apiClient from '../api/client';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

describe('EmptyMasterHint role behavior & SettingsPage PIN reset', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('owner sees + Add links when masters/labours are empty', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({ activeRole: 'owner' });
    apiClient.apiRequest.mockImplementation(() => Promise.resolve({ locations: [], items: [], labours: [] }));

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <PatherBulkEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getAllByText('+ जोड़ें').length).toBeGreaterThanOrEqual(2));
    expect(screen.queryByText('मालिक से कहें कि जोड़ दें')).toBeNull();
  });

  it('munshi sees Ask owner message with no Add button when masters/labours are empty', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({ activeRole: 'munshi' });
    apiClient.apiRequest.mockImplementation(() => Promise.resolve({ locations: [], items: [], labours: [] }));

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <PatherBulkEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(screen.getAllByText('मालिक से कहें कि जोड़ दें').length).toBeGreaterThanOrEqual(2)
    );
    expect(screen.queryByText('+ जोड़ें')).toBeNull();
  });

  it('SettingsPage lets owner reset staff PIN with confirm modal and displays PIN once with privacy warning', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      activeRole: 'owner',
      activeKiln: { name: 'Test Kiln', kilnType: 'BTK' },
      user: { name: 'Owner', mobile: '9999999999' },
      logout: vi.fn(),
      updateDisplayMode: vi.fn(),
    });

    apiClient.apiRequest.mockImplementation((path) => {
      if (path === '/users') {
        return Promise.resolve({
          users: [
            { membershipId: 'm1', userId: 'u2', name: 'Munshi 1', mobile: '8888888888', role: 'munshi' },
          ],
        });
      }
      if (path === '/users/u2/reset-pin') {
        return Promise.resolve({ userId: 'u2', pin: '4829' });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <SettingsPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('PIN बदलें')).toBeInTheDocument());
    fireEvent.click(screen.getByText('PIN बदलें'));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByText('पक्का करें और सेव करें'));

    await waitFor(() => expect(screen.getByText('4829')).toBeInTheDocument());
    expect(screen.getByText(/केवल एक बार दिख रहा है/)).toBeInTheDocument();
  });
});
