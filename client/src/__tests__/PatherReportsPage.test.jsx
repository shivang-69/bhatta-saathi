import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import PatherReportsPage from '../pages/PatherReportsPage';
import * as apiClient from '../api/client';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

describe('PatherReportsPage redesign', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/reports/pather/daily')) {
        return Promise.resolve({
          summary: { totalBricks: 2500, totalWagePaise: 125000 },
          byLocation: [{ name: 'Pather 1', totalBricks: 2500, totalWagePaise: 125000 }],
          byItem: [{ nameHi: 'अव्वल ईंट', nameEn: 'First Class Brick', totalBricks: 2500, totalWagePaise: 125000 }],
          byAgent: [],
          byLabour: [{ name: 'Ramu', totalBricks: 2500, totalWagePaise: 125000 }],
        });
      }
      if (path.startsWith('/reports/pather/by-labour')) {
        return Promise.resolve({
          rows: [{ name: 'Ramu', totalBricks: 4000, totalWagePaise: 200000 }],
        });
      }
      return Promise.resolve({});
    });
  });

  it('renders isolated hero banner, KPI cards, breakdown panels, and switches to By Pathera tab', async () => {
    const { container } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <PatherReportsPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    const hero = screen.getByTestId('pather-reports-hero-banner');
    expect(hero).toBeInTheDocument();
    expect(hero.style.backgroundImage).toContain('kiln-pather-reports-bg');
    expect(container.firstChild.style.backgroundImage).toBe('');
    expect(screen.getByText('पाथर रिपोर्ट')).toBeInTheDocument();
    expect(screen.getByText('Pather Reports')).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText('Pather 1')).toBeInTheDocument());
    expect(screen.getAllByText('2,500').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('₹ 1,250').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: /By Pathera/i }));
    await waitFor(() => expect(screen.getByText('4,000')).toBeInTheDocument());
  });
});
