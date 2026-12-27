import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import * as AuthContextModule from '../context/AuthContext';
import PatherBulkEntryPage from '../pages/PatherBulkEntryPage';
import KachiBulkEntryPage from '../pages/KachiBulkEntryPage';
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

  it('owner sees clean Add Worker and Add Now links (no duplicate + or amber warning box) when masters/labours are empty', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({ activeRole: 'owner' });
    apiClient.apiRequest.mockImplementation(() => Promise.resolve({ locations: [], items: [], labours: [] }));

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <PatherBulkEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getAllByText('अभी जोड़ें').length).toBeGreaterThanOrEqual(2));
    const addWorkerLink = screen.getByRole('link', { name: /मज़दूर जोड़ें|Add Worker/ });
    expect(addWorkerLink).toHaveAttribute('href', '/labour/new');
    expect(addWorkerLink.textContent).not.toContain('+');
    expect(screen.getByTestId('empty-state-worker').className).not.toContain('bg-amber-50');
    expect(screen.queryByText('मालिक से कहें कि जोड़ दें')).toBeNull();
    expect(screen.getByRole('button', { name: /सेव करें|Save/ })).toBeDisabled();
  });

  it('KachiBulkEntryPage displays Kachi Bharayee Entry hero title and module-specific worker empty state', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({ activeRole: 'owner' });
    apiClient.apiRequest.mockImplementation(() => Promise.resolve({ ghers: [], items: [], labours: [] }));

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <KachiBulkEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 3, name: /No Bharayee Workers Added/ })).toBeInTheDocument()
    );
    expect(screen.getByText('Add a worker to start recording Kachi Bharayee entries.')).toBeInTheDocument();
    expect(screen.getByText('Kachi Bharayee Entry')).toBeInTheDocument();
    expect(screen.getByText('कच्ची भराई एंट्री')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /मज़दूर जोड़ें|Add Worker/ })).toHaveAttribute('href', '/labour/new');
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
    expect(screen.queryByText('अभी जोड़ें')).toBeNull();
    expect(screen.queryByText('मज़दूर जोड़ें')).toBeNull();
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
