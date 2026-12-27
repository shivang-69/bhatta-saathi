import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import * as AuthContextModule from '../context/AuthContext';
import JalayeeEntryPage from '../pages/JalayeeEntryPage';
import JalayeeReportsPage from '../pages/JalayeeReportsPage';
import * as apiClient from '../api/client';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

describe('JalayeeEntryPage & JalayeeReportsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({ activeRole: 'owner' });
  });

  it('JalayeeEntryPage shows Confirm screen and cost input for owner', async () => {
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/ghers')) return Promise.resolve({ ghers: [{ id: 'g1', name: 'Gher 1' }] });
      if (path.startsWith('/fuel-types')) {
        return Promise.resolve({
          fuelTypes: [{ id: 'f1', nameHi: 'कोयला', nameEn: 'Coal', defaultUnit: 'tonne' }],
        });
      }
      if (path.startsWith('/labour')) return Promise.resolve({ labours: [] });
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <JalayeeEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('कोयला')).toBeInTheDocument());

    const hero = screen.getByTestId('jalayee-hero-banner');
    expect(hero.style.backgroundImage).toContain('kiln-jalai-bg');
    expect(hero.parentElement.style.backgroundImage).toBe('');
    expect(hero.querySelector('button')).toBeNull();

    expect(screen.getByPlaceholderText(/ईंधन खर्च/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '2' }));
    fireEvent.click(screen.getByRole('button', { name: '5' }));

    fireEvent.click(screen.getByText('सेव करें'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getAllByText(/Gher 1.*25/).length).toBeGreaterThanOrEqual(1);
  });

  it('JalayeeEntryPage hides fuelCostPaise input from munshi and opens Confirm screen', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({ activeRole: 'munshi' });
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/ghers')) return Promise.resolve({ ghers: [{ id: 'g1', name: 'Gher 1' }] });
      if (path.startsWith('/fuel-types')) {
        return Promise.resolve({
          fuelTypes: [{ id: 'f1', nameHi: 'कोयला', nameEn: 'Coal', defaultUnit: 'tonne' }],
        });
      }
      if (path.startsWith('/labour')) return Promise.resolve({ labours: [] });
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <JalayeeEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('कोयला')).toBeInTheDocument());

    expect(screen.queryByPlaceholderText(/ईंधन खर्च/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '1' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));

    fireEvent.click(screen.getByText('सेव करें'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('JalayeeReportsPage fuel-per-thousand tab shows whole-cycle note and dash when null', async () => {
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/reports/jalayee/daily')) {
        return Promise.resolve({ byGher: [], byFuel: [] });
      }
      if (path.startsWith('/reports/jalayee/fuel-per-thousand')) {
        return Promise.resolve({
          rows: [
            {
              gherId: 'g1',
              gherName: 'Gher 1',
              fuelUnit: 'tonne',
              totalFuelMilli: 2000,
              bricksLoaded: 0,
              fuelQuantityMilliPerThousandBricks: null,
            },
          ],
        });
      }
      return Promise.resolve({});
    });

    const { container } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <JalayeeReportsPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    const hero = screen.getByTestId('jalayee-reports-hero-banner');
    expect(hero).toBeInTheDocument();
    expect(hero.style.backgroundImage).toContain('kiln-jalai-bg');
    expect(container.firstChild.style.backgroundImage).toBe('');
    expect(screen.getByText('जलाई व ईंधन रिपोर्ट')).toBeInTheDocument();
    expect(screen.getByText('Jalayee & Fuel Reports')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('By Gher / Chamber')).toBeInTheDocument());
    expect(screen.getByText('घेर / चेंबर अनुसार')).toBeInTheDocument();
    expect(screen.queryByText('Pather Location')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('प्रति 1000 ईंट ईंधन'));

    await waitFor(() => {
      expect(screen.getByText(/पूरे जलाई चक्र/)).toBeInTheDocument();
      expect(screen.getByText(/whole firing cycles/)).toBeInTheDocument();
      expect(screen.getByText('—')).toBeInTheDocument();
    });
  });
});
