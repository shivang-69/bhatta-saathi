import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import PartyPaymentPage from '../pages/PartyPaymentPage';
import * as apiClient from '../api/client';

const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

function renderPaymentPage(initialEntry) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <DisplayModeProvider initialMode="bilingual">
        <Routes>
          <Route path="/parties/:id/payment" element={<PartyPaymentPage />} />
        </Routes>
      </DisplayModeProvider>
    </MemoryRouter>
  );
}

describe('PartyPaymentPage supplier modes', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockNavigate.mockReset();
  });

  it('exposes only supplier payment/refund choices for a supplier party and submits supplier_payment', async () => {
    const apiSpy = vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (url, opts) => {
      if (url === '/parties/sup1' && !opts) {
        return { party: { id: 'sup1', name: 'Coal Supplier', partyType: 'supplier' } };
      }
      if (url === '/party-payments') return { payment: { id: 'pay1' } };
      return {};
    });

    renderPaymentPage('/parties/sup1/payment');

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Pay Supplier|सप्लायर भुगतान/ })).toBeInTheDocument()
    );
    expect(screen.getByRole('button', { name: /Supplier Refund|सप्लायर वापसी/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Receive Money|पैसे आए/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /वापसी दिए/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '5' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    fireEvent.click(screen.getByRole('button', { name: /Save|सेव करें/ }));

    expect(screen.getByRole('dialog')).toHaveTextContent(/Pay Supplier|सप्लायर भुगतान/);
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Save|पक्का करें और सेव करें/ }));

    await waitFor(() => {
      const postCall = apiSpy.mock.calls.find((c) => c[0] === '/party-payments');
      expect(postCall).toBeTruthy();
      const body = JSON.parse(postCall[1].body);
      expect(body.type).toBe('supplier_payment');
      expect(body.amountPaise).toBe(50000);
      expect(body.purchaseId).toBeUndefined();
    });
  });

  it('submits supplier_refund from a supplier party with supplier refund summary', async () => {
    const apiSpy = vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (url, opts) => {
      if (url === '/parties/sup1' && !opts) {
        return { party: { id: 'sup1', name: 'Coal Supplier', partyType: 'supplier' } };
      }
      if (url === '/party-payments') return { payment: { id: 'pay2' } };
      return {};
    });

    renderPaymentPage('/parties/sup1/payment?type=supplier_payment');

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Supplier Refund|सप्लायर वापसी/ })).toBeInTheDocument()
    );
    fireEvent.click(screen.getByRole('button', { name: /Supplier Refund|सप्लायर वापसी/ }));

    fireEvent.click(screen.getByRole('button', { name: '2' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    fireEvent.click(screen.getByRole('button', { name: /Save|सेव करें/ }));

    expect(screen.getByRole('dialog')).toHaveTextContent(/Supplier Refund|सप्लायर वापसी/);
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Save|पक्का करें और सेव करें/ }));

    await waitFor(() => {
      const postCall = apiSpy.mock.calls.find((c) => c[0] === '/party-payments');
      expect(postCall).toBeTruthy();
      const body = JSON.parse(postCall[1].body);
      expect(body.type).toBe('supplier_refund');
      expect(body.amountPaise).toBe(20000);
    });
  });

  it('preserves purchaseId on purchase-linked supplier payment and blocks switching to customer payment type', async () => {
    const apiSpy = vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (url, opts) => {
      if (url === '/parties/both1' && !opts) {
        return { party: { id: 'both1', name: 'Dual Trader', partyType: 'both' } };
      }
      if (url === '/party-payments') return { payment: { id: 'pay3' } };
      return {};
    });

    // Even if URL has ?type=receipt&purchaseId=pur1, purchaseId forces supplier_payment and hides customer options
    renderPaymentPage('/parties/both1/payment?type=receipt&purchaseId=pur1');

    await waitFor(() => expect(screen.getByRole('button', { name: /Pay Supplier|सप्लायर भुगतान/ })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /Receive Money|पैसे आए/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /वापसी दिए/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '3' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    fireEvent.click(screen.getByRole('button', { name: /Save|सेव करें/ }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Save|पक्का करें और सेव करें/ }));

    await waitFor(() => {
      const postCall = apiSpy.mock.calls.find((c) => c[0] === '/party-payments');
      expect(postCall).toBeTruthy();
      const body = JSON.parse(postCall[1].body);
      expect(body.type).toBe('supplier_payment');
      expect(body.purchaseId).toBe('pur1');
      expect(body.amountPaise).toBe(30000);
    });
  });
});
