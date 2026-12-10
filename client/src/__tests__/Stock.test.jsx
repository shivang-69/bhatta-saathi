import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import * as AuthContextModule from '../context/AuthContext';
import StockSummaryPage from '../pages/StockSummaryPage';
import StockAdjustPage from '../pages/StockAdjustPage';
import * as apiClient from '../api/client';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

describe('StockSummaryPage & StockAdjustPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({ activeRole: 'owner' });
  });

  it('StockSummaryPage renders kacha/pakka cards, tables, No chakka bucket, and negative red warning', async () => {
    apiClient.apiRequest.mockImplementation((path) => {
      if (path === '/stock/summary') {
        return Promise.resolve({
          totals: { kacha: -200, pakka: 500 },
          hasNegative: true,
          kachaByItem: [
            {
              productItemId: 'i1',
              nameHi: 'कच्ची ईंट',
              nameEn: 'Raw Brick',
              quantity: -200,
              isNegative: true,
            },
          ],
          pakkaByItemChakka: [
            {
              productItemId: 'i2',
              nameHi: 'अव्वल ईंट',
              nameEn: 'First Class',
              chakkaId: null,
              chakkaName: 'No chakka / बिना चक्का',
              quantity: 500,
              isNegative: false,
            },
          ],
        });
      }
      return Promise.resolve({});
    });

    const { container } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <StockSummaryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    const hero = screen.getByTestId('stock-summary-hero-banner');
    expect(hero).toBeInTheDocument();
    expect(hero.style.backgroundImage).toContain('kiln-nikashi-bg');
    expect(container.firstChild.style.backgroundImage).toBe('');
    expect(screen.getAllByText('माल सारांश').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Stock Summary').length).toBeGreaterThanOrEqual(1);

    await waitFor(() => expect(screen.getByText('कच्ची ईंट')).toBeInTheDocument());
    expect(screen.getAllByText('-200').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('500').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/बिना चक्का/)).toBeInTheDocument();
    expect(screen.getByText(/माइनस स्टॉक/)).toBeInTheDocument();
    expect(screen.getByText('एंट्री से माल दोबारा जोड़ें')).toBeInTheDocument();
  });

  it('StockAdjustPage opens Confirm modal with Cancel before saving', async () => {
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/product-items')) {
        return Promise.resolve({
          items: [{ id: 'i1', nameHi: 'कच्ची ईंट', nameEn: 'Raw Brick' }],
        });
      }
      if (path.startsWith('/chakkas')) return Promise.resolve({ chakkas: [] });
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <StockAdjustPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText(/कच्ची ईंट/)).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: '1' }));
    fireEvent.click(screen.getByRole('button', { name: '5' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));

    fireEvent.click(screen.getByText('सेव करें'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('रद्द करें')).toBeInTheDocument();
  });
});
