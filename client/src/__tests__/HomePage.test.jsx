import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import HomePage from '../pages/HomePage';
import * as AuthContext from '../context/AuthContext';
import * as apiClient from '../api/client';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

describe('HomePage role-based layout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.includes('today-summary')) return Promise.resolve({ totalBricks: 1200 });
      if (path === '/labour/summary') {
        return Promise.resolve({ totalAdvancesOutstandingPaise: 50000 });
      }
      if (path === '/reports/sales/daily') {
        return Promise.resolve({ totals: { totalPaise: 150000 } });
      }
      if (path === '/parties/summary') {
        return Promise.resolve({ totalReceivablePaise: 80000 });
      }
      if (path === '/stock/summary') {
        return Promise.resolve({ totals: { kacha: 600, pakka: 1500 } });
      }
      if (path.startsWith('/pather-entries?')) {
        return Promise.resolve({
          entries: [
            {
              id: 'p1',
              entryDate: '2026-12-08',
              createdAt: '2026-12-08T05:00:00Z',
              quantity: 1200,
              labour: { name: 'Ramesh' },
            },
          ],
        });
      }
      return Promise.resolve({});
    });
  });

  it('owner sees 4 production summary cards, Labour advances card, Give advance button, and no placeholder cards', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      activeRole: 'owner',
      user: { name: 'Bharat Sharma' },
      activeKiln: { name: 'Bharat Brick Kiln', kilnType: 'BTK', location: 'Greater Noida' },
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <HomePage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('₹ 500')).toBeInTheDocument());

    expect(screen.getByText('आज बनी ईंट')).toBeInTheDocument();
    expect(screen.getByText('आज भराई')).toBeInTheDocument();
    expect(screen.getByText('आज निकासी')).toBeInTheDocument();
    expect(screen.getByText('आज खराबा')).toBeInTheDocument();
    expect(screen.getByText('मज़दूरों की पेशगी')).toBeInTheDocument();
    expect(screen.queryByText('पेशगी')).not.toBeInTheDocument();
    expect(screen.getByText('पेशगी दें')).toBeInTheDocument();

    // Owner sees summary cards above entry buttons
    const summaryEl = screen.getByText('आज बनी ईंट');
    const entryBtnEl = screen.getByText('पाथर एंट्री');
    expect(
      Boolean(summaryEl.compareDocumentPosition(entryBtnEl) & Node.DOCUMENT_POSITION_FOLLOWING)
    ).toBe(true);

    // Real Sold today and Pending money cards for owner
    expect(screen.getByText('Sold today')).toBeInTheDocument();
    expect(screen.getByText('Pending Money')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('₹ 1,500')).toBeInTheDocument());
    expect(screen.getByText('₹ 800')).toBeInTheDocument();

    // Enterprise dashboard sections: welcome, kiln details, stock donut, 8th quick action, recent activity
    expect(screen.getByText('Bharat Sharma')).toBeInTheDocument();
    expect(screen.getAllByText('Bharat Brick Kiln').length).toBeGreaterThan(0);
    expect(screen.getByText('Greater Noida')).toBeInTheDocument();
    expect(screen.getByText('All Operations')).toBeInTheDocument();
    expect(screen.getByText('2,100')).toBeInTheDocument();
    expect(screen.getByText('1,500')).toBeInTheDocument();
    expect(screen.getAllByText('600').length).toBeGreaterThan(0);
    expect(screen.getByText(/Ramesh/)).toBeInTheDocument();
  });

  it('munshi sees production summary cards and entry buttons with zero money cards or ₹ text', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'munshi' });

    const { container } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <HomePage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getAllByText('1,200').length).toBeGreaterThan(0));

    expect(screen.getByText('आज बनी ईंट')).toBeInTheDocument();
    expect(screen.getByText('पेशगी दें')).toBeInTheDocument();
    expect(screen.queryByText('मज़दूरों की पेशगी')).not.toBeInTheDocument();
    expect(container.textContent).not.toContain('₹');

    // Munshi sees entry buttons above summary cards
    const entryBtnEl = screen.getByText('पाथर एंट्री');
    const summaryEl = screen.getByText('आज बनी ईंट');
    expect(
      Boolean(entryBtnEl.compareDocumentPosition(summaryEl) & Node.DOCUMENT_POSITION_FOLLOWING)
    ).toBe(true);
  });

  it('displays 0 / ₹ 0 for genuine zero API responses and Unavailable when APIs fail', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'owner' });
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.includes('today-summary')) return Promise.resolve({ totalBricks: 0, ghersFiredCount: 0, entryCount: 0 });
      if (path === '/labour/summary') return Promise.resolve({ totalAdvancesOutstandingPaise: 0 });
      if (path === '/reports/sales/daily') return Promise.resolve({ totals: { totalPaise: 0 } });
      if (path === '/parties/summary') return Promise.resolve({ totalReceivablePaise: 0 });
      if (path === '/stock/summary') return Promise.resolve({ totals: { kacha: 0, pakka: 0 } });
      return Promise.resolve({});
    });

    const { unmount } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <HomePage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getAllByText('₹ 0').length).toBeGreaterThanOrEqual(3));
    expect(screen.getAllByText('0').length).toBeGreaterThan(0);
    unmount();

    apiClient.apiRequest.mockRejectedValue(new Error('Network error'));
    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <HomePage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getAllByText('Unavailable').length).toBeGreaterThan(0));
    expect(screen.getByText('Stock data unavailable')).toBeInTheDocument();
  });

  it('owner sees 7-day backup reminder card when needsBackupReminder is true', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      activeRole: 'owner',
      user: { name: 'Bharat Sharma' },
      activeKiln: { name: 'Bharat Brick Kiln', kilnType: 'BTK', location: 'Greater Noida' },
    });
    apiClient.apiRequest.mockImplementation((path) => {
      if (path === '/backup/summary') return Promise.resolve({ needsBackupReminder: true });
      if (path.includes('today-summary')) return Promise.resolve({ totalBricks: 0 });
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <HomePage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByRole('region', { name: 'Backup reminder' })).toBeInTheDocument());
    expect(screen.getByRole('heading', { level: 3, name: /No backup in the last 7 days/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Backup Now/i })).toHaveAttribute('href', '/settings/backup');
  });

  it('backup reminder renders heading and description as separate block elements in en mode', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      activeRole: 'owner',
      user: { name: 'Bharat Sharma' },
      activeKiln: { name: 'Bharat Brick Kiln', kilnType: 'BTK', location: 'Greater Noida' },
    });
    apiClient.apiRequest.mockImplementation((path) => {
      if (path === '/backup/summary') return Promise.resolve({ needsBackupReminder: true });
      if (path.includes('today-summary')) return Promise.resolve({ totalBricks: 0 });
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="en">
          <HomePage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    const region = await waitFor(() => screen.getByRole('region', { name: 'Backup reminder' }));
    const heading = screen.getByRole('heading', { level: 3, name: 'No backup in the last 7 days' });
    expect(heading).toBeInTheDocument();
    const desc = region.querySelector('p');
    expect(desc).not.toBeNull();
    expect(desc.textContent).toMatch(/Download a full ZIP/i);
    expect(heading.textContent).not.toContain('Download');
  });
});
