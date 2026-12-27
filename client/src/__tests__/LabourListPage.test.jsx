import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import LabourListPage from '../pages/LabourListPage';
import * as apiClient from '../api/client';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

describe('LabourListPage redesign & Give Advance modal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiClient.apiRequest.mockImplementation((path, options) => {
      if (path.startsWith('/kiln')) {
        return Promise.resolve({ kiln: { settings: { advanceLimitPaise: 500000 } } });
      }
      if (path.startsWith('/labour')) {
        return Promise.resolve({
          labours: [
            {
              id: 'l1',
              name: 'Kishan',
              village: 'Bhind',
              labourType: 'kachi_bharayee',
              balancePaise: -100000,
              isDefaulter: false,
            },
          ],
        });
      }
      if (path === '/advances' && options?.method === 'POST') {
        return Promise.resolve({ advance: { id: 'a1' } });
      }
      return Promise.resolve({});
    });
  });

  it('renders hero banner with isolated image, worker row, and submits Give Advance modal', async () => {
    const { container } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <LabourListPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    const hero = screen.getByTestId('labour-hero-banner');
    expect(hero).toBeInTheDocument();
    expect(hero.style.backgroundImage).toContain('kiln-labour-bg');
    expect(container.firstChild.style.backgroundImage).toBe('');
    expect(screen.getByText('मज़दूर लेखा')).toBeInTheDocument();
    expect(screen.getByText('Labour Ledger')).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText('Kishan')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Give Advance/i }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();

    const amountInput = dialog.querySelector('input[type="number"]');
    fireEvent.change(amountInput, { target: { value: '500' } });
    fireEvent.change(dialog.querySelector('textarea'), { target: { value: 'Festival' } });
    fireEvent.submit(dialog.querySelector('form'));

    await waitFor(() => expect(apiClient.apiRequest).toHaveBeenCalledWith(
      '/advances',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"amountPaise":50000'),
      })
    ));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('displays English search placeholder, positive absolute balances with clear labels, and styled horizontal filter scrollbar in en mode', async () => {
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/kiln')) {
        return Promise.resolve({ kiln: { settings: { advanceLimitPaise: 500000 } } });
      }
      if (path.startsWith('/labour')) {
        return Promise.resolve({
          labours: [
            {
              id: 'l1',
              name: 'Kishan',
              village: 'Bhind',
              labourType: 'kachi_bharayee',
              balancePaise: -100000,
              isDefaulter: false,
            },
            {
              id: 'l2',
              name: 'Mohan',
              village: 'Agra',
              labourType: 'nikashi',
              balancePaise: 50000,
              isDefaulter: false,
            },
          ],
        });
      }
      return Promise.resolve({});
    });

    const { container } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="en">
          <LabourListPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    const searchInput = screen.getByPlaceholderText('Search name, mobile or village');
    expect(searchInput).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('नाम, मोबाइल या गाँव खोजें')).not.toBeInTheDocument();

    const pillContainer = container.querySelector('.pill-scrollbar');
    expect(pillContainer).toBeInTheDocument();
    expect(pillContainer.className).toContain('overflow-x-auto');

    await waitFor(() => expect(screen.getByText('Kishan')).toBeInTheDocument());

    expect(screen.getByText('₹ 1,000')).toBeInTheDocument();
    expect(screen.queryByText('-₹ 1,000')).not.toBeInTheDocument();
    expect(screen.getByText('Wage Payable')).toBeInTheDocument();

    expect(screen.getByText('₹ 500')).toBeInTheDocument();
    expect(screen.getByText('Advance Outstanding')).toBeInTheDocument();
  });
});
