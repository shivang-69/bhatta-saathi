import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { render, screen, fireEvent } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import BottomNav from '../components/BottomNav';
import WorkHubPage from '../pages/WorkHubPage';
import ProtectedRoute from '../components/ProtectedRoute';
import AppShell from '../components/AppShell';
import * as AuthContext from '../context/AuthContext';

describe('UI Polish: BottomNav, WorkHub, ProtectedRoute NoAccess, and AppShell Header', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('BottomNav hides Ledger tab for munshi and shows it for owner', () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'munshi' });
    const { rerender } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <BottomNav />
        </DisplayModeProvider>
      </MemoryRouter>
    );
    expect(screen.queryByText('खाता')).not.toBeInTheDocument();
    expect(screen.getByText('काम')).toBeInTheDocument();

    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'owner' });
    rerender(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <BottomNav />
        </DisplayModeProvider>
      </MemoryRouter>
    );
    expect(screen.getByText('खाता')).toBeInTheDocument();
  });

  it('WorkHubPage shows Give advance for munshi and hides Reports/Masters, while owner sees them', () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'munshi' });
    const { rerender } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <WorkHubPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );
    expect(screen.getByText('पेशगी दें')).toBeInTheDocument();
    expect(screen.queryByText('रिपोर्ट')).not.toBeInTheDocument();
    expect(screen.queryByText('मास्टर सेटअप')).not.toBeInTheDocument();

    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'owner' });
    rerender(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <WorkHubPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );
    expect(screen.getByText('रिपोर्ट')).toBeInTheDocument();
    expect(screen.getByText('मास्टर सेटअप')).toBeInTheDocument();
  });

  it('renders bilingual NoAccess screen when munshi opens a restricted route', () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      user: { id: 'u1' },
      activeRole: 'munshi',
      loading: false,
    });

    render(
      <MemoryRouter initialEntries={['/pather/reports']}>
        <DisplayModeProvider initialMode="bilingual">
          <Routes>
            <Route
              path="/pather/reports"
              element={
                <ProtectedRoute allowedRoles={['owner', 'accountant']}>
                  <div>Secret Report</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </DisplayModeProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('अनुमति नहीं है')).toBeInTheDocument();
    expect(screen.getByText('No Access')).toBeInTheDocument();
    expect(screen.queryByText('Secret Report')).not.toBeInTheDocument();
  });

  it('AppShell header displays kiln name and logged-in user role', () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      activeKiln: { name: 'Shree Ram Bhatta' },
      activeRole: 'munshi',
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <AppShell />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('Shree Ram Bhatta')).toBeInTheDocument();
    expect(screen.getByText('मुंशी')).toBeInTheDocument();
    expect(screen.getByText('Supervisor')).toBeInTheDocument();
  });

  it('AppShell pins full-height sidebar, sticky header, scrollable main, and adds tooltips when collapsed', () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      activeKiln: { name: 'Shree Ram Bhatta' },
      activeRole: 'owner',
      user: { name: 'Bharat' },
    });

    const { container } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <AppShell />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    const shell = container.firstChild;
    const aside = screen.getByLabelText('Sidebar Navigation');
    const main = container.querySelector('main');
    const header = container.querySelector('header');

    expect(shell.className).toContain('lg:h-screen');
    expect(shell.className).toContain('lg:overflow-hidden');
    expect(aside.className).toContain('lg:h-full');
    expect(aside.className).toContain('w-[250px]');
    expect(header.className).toContain('sticky');
    expect(main.className).toContain('lg:overflow-y-auto');

    fireEvent.click(screen.getByRole('button', { name: /साइडबार छोटा करें/ }));
    expect(aside.className).toContain('w-[80px]');
    expect(aside.querySelector('a[href="/work"]')).toHaveAttribute('title', 'काम / Work');
  });
});
