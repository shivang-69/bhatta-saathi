import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import NikashiBulkEntryPage from '../pages/NikashiBulkEntryPage';
import KharabaEntryPage from '../pages/KharabaEntryPage';
import * as apiClient from '../api/client';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

describe('NikashiBulkEntryPage & KharabaEntryPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('NikashiBulkEntryPage computes running total and shows Confirm modal', async () => {
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/ghers')) return Promise.resolve({ ghers: [{ id: 'g1', name: 'Gher 1' }] });
      if (path.startsWith('/chakkas')) return Promise.resolve({ chakkas: [{ id: 'c1', name: 'Chakka A' }] });
      if (path.startsWith('/product-items')) {
        return Promise.resolve({ items: [{ id: 'i1', nameHi: 'अव्वल ईंट', nameEn: 'First Class Brick' }] });
      }
      if (path.includes('labourType=nikashi')) {
        return Promise.resolve({ labours: [{ id: 'n1', name: 'Vijay', labourType: 'nikashi' }] });
      }
      if (path.includes('labourType=jamadar')) return Promise.resolve({ labours: [] });
      return Promise.resolve({});
    });

    const { container } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <NikashiBulkEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Vijay')).toBeInTheDocument());

    const hero = screen.getByTestId('nikashi-hero-banner');
    expect(hero).toBeInTheDocument();
    expect(hero.style.backgroundImage).toContain('kiln-nikashi-bg');
    expect(hero.querySelector('button')).toBeNull();
    expect(container.firstChild.style.backgroundImage).toBe('');
    expect(screen.getByText('निकासी एंट्री')).toBeInTheDocument();
    expect(screen.getByText('Nikashi Entry')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Vijay' }));
    fireEvent.click(screen.getByRole('button', { name: '8' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));

    expect(screen.getByTestId('running-total')).toHaveTextContent('800');

    fireEvent.click(screen.getByText('सेव करें'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Vijay 800 — कुल 800 ईंट/)).toBeInTheDocument();
  });

  it('KharabaEntryPage shows Confirm screen with zero money fields', async () => {
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/product-items')) {
        return Promise.resolve({ items: [{ id: 'i1', nameHi: 'अव्वल ईंट', nameEn: 'First Class Brick' }] });
      }
      return Promise.resolve({ entry: { id: 'k1' } });
    });

    const { container } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <KharabaEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText(/अव्वल ईंट/)).toBeInTheDocument());

    const hero = screen.getByTestId('kharaba-hero-banner');
    expect(hero).toBeInTheDocument();
    expect(hero.style.backgroundImage).toContain('kiln-kharaba-bg');
    expect(hero.querySelector('button')).toBeNull();
    expect(container.firstChild.style.backgroundImage).toBe('');
    expect(screen.getByText('खराबा (नुकसान) एंट्री')).toBeInTheDocument();
    expect(screen.getByText('Kharaba (Wastage) Entry')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '2' }));
    fireEvent.click(screen.getByRole('button', { name: '5' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));

    fireEvent.click(screen.getByText('सेव करें'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/250 अव्वल ईंट खराबा/)).toBeInTheDocument();
  });
});
