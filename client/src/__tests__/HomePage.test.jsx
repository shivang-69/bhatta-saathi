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
      return Promise.resolve({});
    });
  });

  it('owner sees 4 production summary cards, Labour advances card, Give advance button, and no placeholder cards', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'owner' });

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
    expect(screen.getByText('पेशगी दें')).toBeInTheDocument();

    // Removed placeholder cards
    expect(screen.queryByText('Sold today')).not.toBeInTheDocument();
    expect(screen.queryByText('Pending money')).not.toBeInTheDocument();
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
  });
});
