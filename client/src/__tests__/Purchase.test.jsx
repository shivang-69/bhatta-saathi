import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import PurchaseEntryPage from '../pages/PurchaseEntryPage';
import PurchaseDetailPage from '../pages/PurchaseDetailPage';
import PurchaseListPage from '../pages/PurchaseListPage';
import PartyListPage from '../pages/PartyListPage';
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

describe('Milestone D: Purchase & Supplier UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockNavigate.mockReset();
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'owner' });
  });

  it('PurchaseEntryPage computes live integer paise total and submits purchase with clientRequestId', async () => {
    const apiSpy = vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (url) => {
      if (url.startsWith('/parties')) {
        return {
          parties: [{ id: 'sup1', name: 'Coal Traders', partyType: 'supplier' }],
        };
      }
      if (url.startsWith('/raw-materials')) {
        return {
          materials: [{ id: 'mat1', nameHi: 'कोयला', nameEn: 'Coal', baseUnit: 'kg' }],
        };
      }
      if (url === '/purchases') {
        return { purchase: { id: 'pur1' } };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <PurchaseEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Coal Traders')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/सप्लायर|Supplier/), { target: { value: 'sup1' } });
    fireEvent.change(screen.getByPlaceholderText(/मात्रा|Quantity/), { target: { value: '2.5' } });
    fireEvent.change(screen.getByPlaceholderText(/दर|Rate/), { target: { value: '800' } });
    fireEvent.change(screen.getByLabelText(/भाड़ा|Freight/), { target: { value: '100' } });

    // 2.5 * 800 + 100 = ₹ 2,100
    expect(screen.getByText('₹ 2,100')).toBeInTheDocument();

    fireEvent.submit(screen.getByLabelText(/सप्लायर|Supplier/).closest('form'));

    await waitFor(() => {
      expect(apiSpy).toHaveBeenCalledWith(
        '/purchases',
        expect.objectContaining({
          method: 'POST',
        })
      );
    });

    const postCall = apiSpy.mock.calls.find((c) => c[0] === '/purchases');
    const body = JSON.parse(postCall[1].body);
    expect(body.supplierId).toBe('sup1');
    expect(body.otherChargesPaise).toBe(10000);
    expect(body.lines[0].ratePerUnitPaise).toBe(80000);
    expect(body.clientRequestId).toBeTruthy();
  });

  it('PurchaseDetailPage renders lines and reverses purchase with reason', async () => {
    const apiSpy = vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (url, opts) => {
      if (url === '/purchases/p1' && !opts) {
        return {
          purchase: {
            id: 'p1',
            entryDate: '2026-12-18',
            billNumber: 'B-10',
            status: 'posted',
            totalPaise: 50000,
            paidNowPaise: 0,
            otherChargesPaise: 0,
            supplierId: { _id: 's1', name: 'Sup One' },
            lines: [
              {
                id: 'l1',
                rawMaterialId: { nameHi: 'कोयला', nameEn: 'Coal' },
                originalQuantityMilli: 50000,
                originalUnit: 'kg',
                baseQuantityMilli: 50000,
                baseUnit: 'kg',
                ratePerUnitPaise: 1000,
                lineTotalPaise: 50000,
              },
            ],
          },
        };
      }
      if (url === '/purchases/p1/reverse') {
        return { purchase: { id: 'p1', status: 'reversed' } };
      }
      return {};
    });

    render(
      <MemoryRouter initialEntries={['/purchases/p1']}>
        <DisplayModeProvider initialMode="bilingual">
          <Routes>
            <Route path="/purchases/:id" element={<PurchaseDetailPage />} />
          </Routes>
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Sup One')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Reverse Purchase|खरीद रिवर्स/ }));
    fireEvent.change(screen.getByLabelText(/Reversal Reason|रिवर्स करने का कारण/), {
      target: { value: 'Wrong entry' },
    });
    fireEvent.submit(screen.getByLabelText(/Reversal Reason|रिवर्स करने का कारण/).closest('form'));

    await waitFor(() => {
      expect(apiSpy).toHaveBeenCalledWith(
        '/purchases/p1/reverse',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('PartyListPage stores positive supplier opening payable as negative supplierOpeningBalancePaise', async () => {
    const apiSpy = vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (url, opts) => {
      if (url.startsWith('/parties') && !opts) {
        return {
          parties: [
            {
              id: 'p1',
              name: 'Dual Party',
              partyType: 'both',
              balancePaise: 50000,
              customerBalancePaise: 50000,
              supplierBalancePaise: -20000,
            },
          ],
        };
      }
      return { party: { id: 'p2' } };
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <PartyListPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Dual Party')).toBeInTheDocument());
    expect(screen.getByText('₹ 500')).toBeInTheDocument();
    expect(screen.getByText(/Supplier Ledger|सप्लायर खाता/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /नया|Add/ }));
    fireEvent.click(screen.getByRole('button', { name: /Supplier|सप्लायर/ }));
    fireEvent.change(screen.getByPlaceholderText(/नाम|Name/), { target: { value: 'New Sup' } });
    fireEvent.change(screen.getByPlaceholderText(/Supplier Opening Payable|सप्लायर शुरुआती बकाया/), {
      target: { value: '250' },
    });
    fireEvent.submit(screen.getByPlaceholderText(/नाम|Name/).closest('form'));

    await waitFor(() => {
      const postCall = apiSpy.mock.calls.find((c) => c[0] === '/parties' && c[1]?.method === 'POST');
      expect(postCall).toBeTruthy();
      const body = JSON.parse(postCall[1].body);
      expect(body.supplierOpeningBalancePaise).toBe(-25000);
    });
  });

  it('PurchaseListPage renders server outstandingPaise, paginates with filters preserved, and resets to page 1 on filter change', async () => {
    const apiSpy = vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (url) => {
      if (url.startsWith('/parties')) {
        return { parties: [{ id: 'sup1', name: 'Coal Traders', partyType: 'supplier' }] };
      }
      if (url.startsWith('/purchases')) {
        const query = url.split('?')[1] || '';
        const params = new URLSearchParams(query);
        const page = Number(params.get('page') || '1');
        return {
          purchases: [
            {
              id: `p-${page}`,
              entryDate: '2026-12-18',
              billNumber: `B-${page}`,
              status: 'posted',
              totalPaise: 100000,
              paidNowPaise: 20000,
              outstandingPaise: page === 1 ? 50000 : 0,
              supplierId: { _id: 'sup1', name: `Supplier Page ${page}` },
              lines: [{ id: 'l1' }],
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
          <PurchaseListPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText(/Supplier Page 1/)).toBeInTheDocument());
    // Uses server outstandingPaise (₹ 500), not totalPaise - paidNowPaise (₹ 800)
    expect(screen.getByText(/₹ 500/)).toBeInTheDocument();
    expect(screen.queryByText(/₹ 800/)).not.toBeInTheDocument();

    const prevBtn = screen.getByRole('button', { name: /Previous|पिछला/ });
    const nextBtn = screen.getByRole('button', { name: /Next|आगे बढ़ें/ });
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).not.toBeDisabled();

    // Filter by status=posted before paging
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[1], { target: { value: 'posted' } });
    await waitFor(() =>
      expect(apiSpy).toHaveBeenCalledWith(expect.stringMatching(/\/purchases\?.*status=posted.*page=1/))
    );

    // Go to page 2 -> preserves status=posted
    fireEvent.click(screen.getByRole('button', { name: /Next|आगे बढ़ें/ }));
    await waitFor(() => expect(screen.getByText(/Supplier Page 2/)).toBeInTheDocument());
    expect(apiSpy).toHaveBeenCalledWith(expect.stringMatching(/\/purchases\?.*status=posted.*page=2/));
    expect(screen.getByRole('button', { name: /Next|आगे बढ़ें/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Previous|पिछला/ })).not.toBeDisabled();

    // Changing supplier resets to page 1
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'sup1' } });
    await waitFor(() =>
      expect(apiSpy).toHaveBeenCalledWith(expect.stringMatching(/\/purchases\?.*supplierId=sup1.*status=posted.*page=1/))
    );
  });
});
