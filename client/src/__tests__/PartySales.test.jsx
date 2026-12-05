import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import * as AuthContextModule from '../context/AuthContext';
import PartyListPage from '../pages/PartyListPage';
import SaleEntryPage from '../pages/SaleEntryPage';
import * as apiClient from '../api/client';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

describe('PartyListPage & SaleEntryPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({ activeRole: 'owner' });
  });

  it('PartyListPage renders red due balance and green advance balance', async () => {
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/parties')) {
        return Promise.resolve({
          parties: [
            { id: 'p1', name: 'Due Party', balancePaise: 50000 },
            { id: 'p2', name: 'Advance Party', balancePaise: -20000 },
          ],
        });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <PartyListPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Due Party')).toBeInTheDocument());
    const dueAmount = screen.getByText('₹ 500');
    const advAmount = screen.getByText('₹ 200');
    expect(dueAmount.className).toContain('text-red-700');
    expect(advAmount.className).toContain('text-green-800');
  });

  it('SaleEntryPage wizard computes running total and shows Confirm screen totals with Cancel', async () => {
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/parties')) {
        return Promise.resolve({
          parties: [{ id: 'c1', name: 'नकद ग्राहक / Cash customer', isCashCustomer: true }],
        });
      }
      if (path.startsWith('/product-items')) {
        return Promise.resolve({
          items: [{ id: 'i1', nameHi: 'अव्वल ईंट', nameEn: 'First Class' }],
        });
      }
      if (path.startsWith('/chakkas')) return Promise.resolve({ chakkas: [] });
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <SaleEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('नकद ग्राहक / Cash customer')).toBeInTheDocument());
    fireEvent.click(screen.getByText('आगे'));

    // Enter qty 1000
    fireEvent.click(screen.getByRole('button', { name: '1' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));

    // Switch to rate and enter 700
    fireEvent.click(screen.getByText('दर प्रति 1000 (₹)'));
    fireEvent.click(screen.getByRole('button', { name: '7' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));

    fireEvent.click(screen.getByText('ईंट जोड़ें'));
    expect(screen.getAllByText('₹ 700').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByText('आगे'));
    fireEvent.click(screen.getByText('सेव करें'));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('रद्द करें')).toBeInTheDocument();
    expect(screen.getAllByText(/₹ 700/).length).toBeGreaterThanOrEqual(1);
  });
});
