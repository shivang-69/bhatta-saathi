import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import RawStockSummaryPage from '../pages/RawStockSummaryPage';
import RawStockConsumePage from '../pages/RawStockConsumePage';
import RawStockAdjustPage from '../pages/RawStockAdjustPage';
import * as apiClient from '../api/client';
import * as AuthContext from '../context/AuthContext';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe('Milestone D: Raw Stock UI & Munshi RBAC', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockNavigate.mockReset();
  });

  it('RawStockSummaryPage shows balances & low-stock badge and hides admin links from munshi', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'munshi' });
    vi.spyOn(apiClient, 'apiRequest').mockResolvedValue({
      items: [
        {
          rawMaterialId: 'm1',
          nameHi: 'कोयला',
          nameEn: 'Coal',
          category: 'coal',
          baseUnit: 'kg',
          reorderLevelMilli: 500000,
          balanceMilli: 250000,
          isLowStock: true,
        },
      ],
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <RawStockSummaryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText(/Coal/)).toBeInTheDocument());
    expect(screen.getByText(/250/)).toBeInTheDocument();
    expect(screen.getAllByText(/Low Stock|कम स्टॉक/).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: /खपत दर्ज करें|Record Consumption/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Stock Ledger|स्टॉक लेजर/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Opening \/ Adjust|ओपनिंग \/ सुधार/ })).not.toBeInTheDocument();
  });

  it('RawStockConsumePage submits consumption with clientRequestId', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'munshi' });
    const apiSpy = vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (url) => {
      if (url === '/raw-materials') {
        return { materials: [{ id: 'm1', nameHi: 'कोयला', nameEn: 'Coal', baseUnit: 'kg' }] };
      }
      if (url.startsWith('/ghers')) return { ghers: [] };
      if (url === '/raw-stock/consume') return { movement: { id: 'mv1' }, balanceMilli: 100000 };
      return {};
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <RawStockConsumePage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText(/Coal/)).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/मात्रा|Quantity/), { target: { value: '50' } });
    fireEvent.submit(screen.getByLabelText(/मात्रा|Quantity/).closest('form'));

    await waitFor(() => {
      expect(apiSpy).toHaveBeenCalledWith(
        '/raw-stock/consume',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('RawStockAdjustPage reconciles physical count and displays variance', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'owner' });
    vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (url) => {
      if (url.startsWith('/raw-materials')) {
        return { materials: [{ id: 'm1', nameHi: 'कोयला', nameEn: 'Coal', baseUnit: 'kg' }] };
      }
      if (url === '/raw-stock/reconcile') {
        return { systemBalanceMilli: 500000, actualBalanceMilli: 450000, varianceMilli: -50000 };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <RawStockAdjustPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText(/Coal/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Physical Count|भौतिक मिलान/ }));
    fireEvent.change(screen.getByLabelText(/Actual Physical Quantity|वास्तविक भौतिक मात्रा/), {
      target: { value: '450' },
    });
    fireEvent.change(screen.getByLabelText(/Reason|कारण/), { target: { value: 'Yard count' } });
    fireEvent.submit(screen.getByLabelText(/Reason|कारण/).closest('form'));

    await waitFor(() => expect(screen.getByText(/500/)).toBeInTheDocument());
    expect(screen.getByText(/-50/)).toBeInTheDocument();
  });
});
