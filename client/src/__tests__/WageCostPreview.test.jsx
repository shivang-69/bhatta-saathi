import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import PatherBulkEntryPage from '../pages/PatherBulkEntryPage';
import JalayeeEntryPage from '../pages/JalayeeEntryPage';
import MittiEntryPage from '../pages/MittiEntryPage';
import * as apiClient from '../api/client';
import * as AuthContext from '../context/AuthContext';

describe('Real-time Wage & Cost Preview System', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('Owner sees per-worker rate, unit, missing-rate guidance, BigInt rounded wage, combined total, and rate override on PatherBulkEntryPage', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'owner' });
    const apiSpy = vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (url) => {
      if (url.startsWith('/pather-locations')) {
        return { locations: [{ id: 'loc1', name: 'Pather 1' }] };
      }
      if (url.startsWith('/product-items')) {
        return { items: [{ id: 'item1', nameHi: 'अव्वल', nameEn: 'First Class' }] };
      }
      if (url.includes('labourType=pathera')) {
        return {
          labours: [
            {
              id: 'w1',
              name: 'Muna',
              labourType: 'pathera',
              wageType: 'per_thousand',
              defaultRatePaise: 55555,
            },
            {
              id: 'w2',
              name: 'Raju',
              labourType: 'pathera',
              wageType: 'per_thousand',
              defaultRatePaise: 0,
            },
          ],
        };
      }
      if (url.includes('labourType=jamadar')) return { labours: [] };
      if (url === '/pather-entries/bulk') return { entries: [{ id: 'e1' }], warnings: [] };
      return {};
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <PatherBulkEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Muna')).toBeInTheDocument());

    // Configured rate & missing-rate link
    expect(screen.getByText(/₹ 555\.55/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Set rate in Labour profile|लेबर प्रोफ़ाइल में दर सेट करें/ })).toHaveAttribute(
      'href',
      '/labour/w2/edit'
    );

    // Enter 1250 for Muna -> (1250 * 55555 + 500) / 1000 = 69444 paise = ₹ 694.44
    fireEvent.click(screen.getByRole('button', { name: 'Muna' }));
    fireEvent.click(screen.getByRole('button', { name: '1' }));
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    fireEvent.click(screen.getByRole('button', { name: '5' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));

    expect(screen.getByTestId('worker-wage-w1')).toHaveTextContent('₹ 694.44');
    expect(screen.getByTestId('running-total-wage')).toHaveTextContent('₹ 694.44');

    // Override rate to ₹ 1,000 per 1,000 -> 1,250 * 100000 / 1000 = ₹ 1,250
    const overrideInput = screen.getByLabelText(/Override Rate|दर बदलें/);
    fireEvent.change(overrideInput, { target: { value: '1000' } });

    expect(screen.getByTestId('worker-wage-w1')).toHaveTextContent('₹ 1,250');
    expect(screen.getByTestId('running-total-wage')).toHaveTextContent('₹ 1,250');

    // Save and confirm payload includes ratePerThousandPaise: 100000
    fireEvent.click(screen.getByRole('button', { name: /Save|सेव करें/ }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Save|पक्का करें और सेव करें/ }));

    await waitFor(() => {
      const postCall = apiSpy.mock.calls.find((c) => c[0] === '/pather-entries/bulk');
      expect(postCall).toBeTruthy();
      const body = JSON.parse(postCall[1].body);
      expect(body.entries[0].ratePerThousandPaise).toBe(100000);
    });
  });

  it('Munshi sees zero wage/rate fields or ₹ symbols on PatherBulkEntryPage', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'munshi' });
    vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (url) => {
      if (url.startsWith('/pather-locations')) return { locations: [{ id: 'loc1', name: 'Pather 1' }] };
      if (url.startsWith('/product-items')) return { items: [{ id: 'item1', nameHi: 'अव्वल', nameEn: 'First' }] };
      if (url.includes('labourType=pathera')) {
        return {
          labours: [{ id: 'w1', name: 'Muna', labourType: 'pathera', wageType: 'per_thousand', defaultRatePaise: 100000 }],
        };
      }
      return { labours: [] };
    });

    const { container } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <PatherBulkEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Muna')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Muna' }));
    fireEvent.click(screen.getByRole('button', { name: '1' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));

    expect(screen.getByTestId('running-total')).toHaveTextContent('1,000');
    expect(screen.queryByTestId('running-total-wage')).not.toBeInTheDocument();
    expect(screen.queryByTestId('worker-wage-w1')).not.toBeInTheDocument();
    expect(container.textContent).not.toContain('₹');
  });

  it('Owner sees live Cost Preview on JalayeeEntryPage and MittiEntryPage', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'owner' });
    vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (url) => {
      if (url.startsWith('/ghers')) return { ghers: [{ id: 'g1', name: 'Gher 1' }] };
      if (url.startsWith('/fuel-types')) return { fuelTypes: [{ id: 'f1', nameHi: 'कोयला', nameEn: 'Coal', defaultUnit: 'tonne' }] };
      if (url.startsWith('/labour')) return { labours: [{ id: 'jl1', name: 'Jalayee Worker', wageType: 'daily', defaultRatePaise: 60000 }] };
      if (url.startsWith('/mitti-sources')) return { sources: [{ id: 'ms1', name: 'East Pit' }] };
      return {};
    });

    const { unmount } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <JalayeeEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByLabelText(/Fuel Cost|ईंधन खर्च/)).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/Fuel Cost|ईंधन खर्च/), { target: { value: '2450.50' } });
    expect(screen.getByTestId('jalayee-cost-preview')).toHaveTextContent('₹ 2,450.50');
    unmount();

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <MittiEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByLabelText(/Cost \/ Expense|खर्च/)).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/Cost \/ Expense|खर्च/), { target: { value: '1800' } });
    expect(screen.getByTestId('mitti-cost-preview')).toHaveTextContent('₹ 1,800');
  });
});
