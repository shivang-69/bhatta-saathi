import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import KachiMittiReportsPage from '../pages/KachiMittiReportsPage';
import * as apiClient from '../api/client';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

describe('KachiMittiReportsPage redesign', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/reports/kachi-bharayee/daily')) {
        return Promise.resolve({
          summary: { totalBricks: 3200, totalWagePaise: 96000 },
          byGher: [{ name: 'Gher 1', totalBricks: 3200, totalWagePaise: 96000 }],
          byItem: [{ nameHi: 'अव्वल ईंट', nameEn: 'First Class Brick', totalBricks: 3200, totalWagePaise: 96000 }],
          byLabour: [{ name: 'Kishan', totalBricks: 3200, totalWagePaise: 96000 }],
        });
      }
      if (path.startsWith('/reports/mitti/summary')) {
        return Promise.resolve({
          rows: [
            {
              sourceName: 'East Field',
              materialType: 'mitti',
              unit: 'trolley',
              totalQuantityMilli: 5500,
              totalCostPaise: 150000,
            },
          ],
        });
      }
      return Promise.resolve({});
    });
  });

  it('renders isolated hero banner, KPI cards, breakdown panels, and Mitti Summary tab', async () => {
    const { container } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <KachiMittiReportsPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    const hero = screen.getByTestId('kachi-mitti-reports-hero-banner');
    expect(hero).toBeInTheDocument();
    expect(hero.style.backgroundImage).toContain('kiln-kachi-mitti-reports-bg');
    expect(container.firstChild.style.backgroundImage).toBe('');
    expect(screen.getByText('कच्ची भराई व मिट्टी रिपोर्ट')).toBeInTheDocument();
    expect(screen.getByText('Kachi & Mitti Reports')).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText('Gher 1')).toBeInTheDocument());
    expect(screen.getByText('By Bharayee Worker')).toBeInTheDocument();
    expect(screen.getByText('भराई मज़दूर अनुसार')).toBeInTheDocument();
    expect(screen.queryByText('By Pathera')).not.toBeInTheDocument();
    expect(screen.getAllByText('3,200').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('₹ 960').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: /Mitti \/ Sand Summary/i }));
    await waitFor(() => expect(screen.getByText('East Field')).toBeInTheDocument());
    expect(screen.getByText('₹ 1,500')).toBeInTheDocument();
  });

  it('displays translated Retry label (never raw common.retry) and repeats the failed request on click', async () => {
    let attempts = 0;
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/reports/kachi-bharayee/daily')) {
        attempts += 1;
        if (attempts === 1) {
          return Promise.reject(new Error('Temporary network error'));
        }
        return Promise.resolve({
          summary: { totalBricks: 1200, totalWagePaise: 36000 },
          byGher: [{ name: 'Gher 2', totalBricks: 1200, totalWagePaise: 36000 }],
          byItem: [],
          byLabour: [],
        });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <KachiMittiReportsPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Temporary network error'));
    expect(screen.queryByText('common.retry')).not.toBeInTheDocument();
    const retryBtn = screen.getByRole('button', { name: /पुनः प्रयास करें|Retry/ });
    expect(retryBtn).toBeInTheDocument();

    fireEvent.click(retryBtn);
    await waitFor(() => expect(screen.getByText('Gher 2')).toBeInTheDocument());
    expect(attempts).toBe(2);
  });
});
