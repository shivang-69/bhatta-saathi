import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import * as AuthContextModule from '../context/AuthContext';
import HomePage from '../pages/HomePage';
import WorkHubPage from '../pages/WorkHubPage';
import LabourListPage from '../pages/LabourListPage';
import PatherBulkEntryPage from '../pages/PatherBulkEntryPage';
import * as apiClient from '../api/client';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

function AuthHarness() {
  const { updateDisplayMode, logout } = useAuth();
  return (
    <div>
      <button type="button" onClick={() => updateDisplayMode('en')}>
        SetEn
      </button>
      <button type="button" onClick={() => logout()}>
        DoLogout
      </button>
      <HomePage />
    </div>
  );
}

describe('DisplayMode bug reproduction, 3-mode rendering, and PWA config', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    apiClient.apiRequest.mockImplementation((p) => {
      if (p.includes('today-summary')) return Promise.resolve({ totalBricks: 100 });
      if (p === '/labour/summary') return Promise.resolve({ totalAdvancesOutstandingPaise: 0 });
      if (p.startsWith('/labour')) return Promise.resolve({ labours: [{ id: 'l1', name: 'Ramesh', labourType: 'pathera', balancePaise: 0 }] });
      if (p.startsWith('/pather-locations')) return Promise.resolve({ locations: [{ id: 'loc1', name: 'Field 1' }] });
      if (p.startsWith('/product-items')) return Promise.resolve({ items: [{ id: 'it1', nameHi: 'कच्ची ईंट', nameEn: 'Raw Brick' }] });
      if (p.startsWith('/reports/sales/daily')) return Promise.resolve({ totals: { totalPaise: 0 } });
      if (p.startsWith('/parties/summary')) return Promise.resolve({ totalReceivablePaise: 0 });
      if (p === '/stock/summary') return Promise.resolve({ totals: { kacha: 0, pakka: 0 } });
      return Promise.resolve({});
    });
  });

  it('reproduces and verifies fix: logout clears stale bs_display_mode so next session defaults to bilingual Hindi+English', async () => {
    const { unmount } = render(
      <MemoryRouter>
        <DisplayModeProvider>
          <AuthProvider>
            <AuthHarness />
          </AuthProvider>
        </DisplayModeProvider>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByText('SetEn'));
    expect(localStorage.getItem('bs_display_mode')).toBe('en');
    expect(screen.queryByText('आज का हिसाब')).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByText('DoLogout'));
    });

    unmount();

    // New session mount (no stored user) must NOT stay stuck in English-only
    render(
      <MemoryRouter>
        <DisplayModeProvider>
          <HomePage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('आज का हिसाब')).toBeInTheDocument();
  });

  it.each([
    ['bilingual', true, true],
    ['hi', true, false],
    ['en', false, true],
  ])('renders HomePage, WorkHubPage, LabourListPage, and PatherBulkEntryPage in %s mode', async (mode, expectHi, expectEn) => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({ activeRole: 'owner' });

    const { unmount: u1 } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode={mode}>
          <HomePage />
        </DisplayModeProvider>
      </MemoryRouter>
    );
    expect(Boolean(screen.queryByText('आज का हिसाब'))).toBe(expectHi);
    expect(Boolean(screen.queryByText("Today's Summary"))).toBe(expectEn);
    u1();

    const { unmount: u2 } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode={mode}>
          <WorkHubPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );
    expect(Boolean(screen.queryByText('दैनिक काम व रिपोर्ट'))).toBe(expectHi);
    expect(Boolean(screen.queryByText('Work & Reports'))).toBe(expectEn);
    u2();

    const { unmount: u3 } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode={mode}>
          <LabourListPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getAllByText('Ramesh').length).toBeGreaterThan(0));
    expect(Boolean(screen.queryByText('मज़दूर'))).toBe(expectHi);
    expect(Boolean(screen.queryByText('Labour'))).toBe(expectEn);
    u3();

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode={mode}>
          <PatherBulkEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getAllByText('Ramesh').length).toBeGreaterThan(0));
    expect(Boolean(screen.queryByText('पाथर स्थान'))).toBe(expectHi);
    expect(Boolean(screen.queryByText('Pather Location'))).toBe(expectEn);
  });

  it('vite.config.js uses prompt PWA updates, cleanupOutdatedCaches, and NetworkOnly for /api/', () => {
    const configSrc = fs.readFileSync(path.resolve(__dirname, '../../vite.config.js'), 'utf-8');
    expect(configSrc).toContain("registerType: 'prompt'");
    expect(configSrc).toContain('cleanupOutdatedCaches: true');
    expect(configSrc).toContain("handler: 'NetworkOnly'");
    expect(configSrc).toContain('/api/');
  });
});
