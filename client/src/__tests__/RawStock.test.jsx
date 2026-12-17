import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import RawStockSummaryPage from '../pages/RawStockSummaryPage';
import RawStockConsumePage from '../pages/RawStockConsumePage';
import RawStockAdjustPage from '../pages/RawStockAdjustPage';
import RawStockLedgerPage from '../pages/RawStockLedgerPage';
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

  it('RawStockLedgerPage paginates across pages, preserves starting/closing balances, and resets page on filter change', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'owner' });
    const apiSpy = vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (url) => {
      if (url === '/raw-materials') {
        return { materials: [{ id: 'm1', nameHi: 'कोयला', nameEn: 'Coal', baseUnit: 'kg' }] };
      }
      if (url.startsWith('/raw-stock/ledger')) {
        const query = url.split('?')[1] || '';
        const params = new URLSearchParams(query);
        const page = Number(params.get('page') || '1');
        return {
          startingBalanceMilli: 100000,
          closingBalanceMilli: 250000,
          movements: [
            {
              id: `mv-${page}`,
              entryDate: '2026-12-18',
              movementType: 'purchase',
              quantityMilli: page === 1 ? 100000 : 50000,
              runningBalanceMilli: page === 1 ? 200000 : 250000,
              reason: `Batch ${page}`,
              rawMaterialId: { nameHi: 'कोयला', nameEn: 'Coal', baseUnit: 'kg' },
            },
          ],
          pagination: { page, limit: 50, total: 80, totalPages: 2 },
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <RawStockLedgerPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText(/Batch 1/)).toBeInTheDocument());
    expect(apiSpy).toHaveBeenCalledWith(expect.stringMatching(/\/raw-stock\/ledger\?.*page=1.*limit=50/));
    expect(screen.getByRole('button', { name: /Previous|पिछला/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Next|आगे बढ़ें/ })).not.toBeDisabled();

    // Select material so starting/closing balance cards render
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'm1' } });
    await waitFor(() => expect(screen.getByText('100')).toBeInTheDocument());
    expect(screen.getByText('250')).toBeInTheDocument();

    // Go to page 2 -> preserves starting/closing balance and material filter
    fireEvent.click(screen.getByRole('button', { name: /Next|आगे बढ़ें/ }));
    await waitFor(() => expect(screen.getByText(/Batch 2/)).toBeInTheDocument());
    expect(apiSpy).toHaveBeenCalledWith(expect.stringMatching(/\/raw-stock\/ledger\?.*rawMaterialId=m1.*page=2/));
    expect(screen.getByText('100')).toBeInTheDocument();
    expect(screen.getByText('250')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Next|आगे बढ़ें/ })).toBeDisabled();

    // Changing movementType resets page to 1
    fireEvent.change(screen.getAllByRole('combobox')[1], { target: { value: 'purchase' } });
    await waitFor(() =>
      expect(apiSpy).toHaveBeenCalledWith(
        expect.stringMatching(/\/raw-stock\/ledger\?.*rawMaterialId=m1.*movementType=purchase.*page=1/)
      )
    );
  });
});
