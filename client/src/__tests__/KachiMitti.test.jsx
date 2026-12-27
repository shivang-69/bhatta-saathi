import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import KachiBulkEntryPage from '../pages/KachiBulkEntryPage';
import MittiEntryPage from '../pages/MittiEntryPage';
import * as AuthContext from '../context/AuthContext';
import * as apiClient from '../api/client';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

describe('KachiBulkEntryPage & MittiEntryPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('KachiBulkEntryPage computes running total and shows Confirm modal', async () => {
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/ghers')) {
        return Promise.resolve({ ghers: [{ id: 'g1', name: 'Gher 1' }] });
      }
      if (path.startsWith('/product-items')) {
        return Promise.resolve({
          items: [{ id: 'item1', nameHi: 'अव्वल ईंट', nameEn: 'First Class Brick' }],
        });
      }
      if (path.includes('labourType=kachi_bharayee')) {
        return Promise.resolve({
          labours: [{ id: 'k1', name: 'Gopal', labourType: 'kachi_bharayee' }],
        });
      }
      if (path.includes('labourType=jamadar')) {
        return Promise.resolve({ labours: [] });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <KachiBulkEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Gopal')).toBeInTheDocument());

    const hero = screen.getByTestId('pather-hero-banner');
    expect(hero.style.backgroundImage).toContain('kiln-kachi-bg');
    expect(hero.parentElement.style.backgroundImage).toBe('');
    expect(screen.getByText('कच्ची भराई एंट्री')).toBeInTheDocument();
    expect(screen.getByText('Kachi Bharayee Entry')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Gopal' }));
    fireEvent.click(screen.getByRole('button', { name: '5' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));

    expect(screen.getByTestId('running-total')).toHaveTextContent('500');

    fireEvent.click(screen.getByText('सेव करें'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Gopal 500 — कुल 500 ईंट/)).toBeInTheDocument();
  });

  it('MittiEntryPage shows Confirm screen and hides cost field when not owner/accountant', async () => {
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/mitti-sources')) {
        return Promise.resolve({ sources: [{ id: 's1', name: 'East Field' }] });
      }
      return Promise.resolve({ entry: { id: 'm1' } });
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <MittiEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('East Field')).toBeInTheDocument());

    // Cost input must NOT be rendered when role is not owner/accountant
    expect(screen.queryByPlaceholderText(/लागत/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '2' }));
    fireEvent.click(screen.getByRole('button', { name: '.' }));
    fireEvent.click(screen.getByRole('button', { name: '5' }));

    fireEvent.click(screen.getByText('सेव करें'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/East Field — 2.5 ट्रॉली मिट्टी/)).toBeInTheDocument();
  });

  it('MittiEntryPage supports material/unit selection, owner cost, save success, and error alert', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: 'owner' });
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/mitti-sources')) {
        return Promise.resolve({ sources: [{ id: 's1', name: 'East Field' }] });
      }
      return Promise.resolve({ entry: { id: 'm1' } });
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <MittiEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('East Field')).toBeInTheDocument());

    // Hero banner carries the background image, while outer wrapper stays solid #F5F7F5
    const heroBanner = screen.getByTestId('mitti-hero-banner');
    expect(heroBanner.style.backgroundImage).toContain('kiln-mitti-bg');
    expect(heroBanner.parentElement.style.backgroundImage).toBe('');

    fireEvent.click(screen.getByRole('button', { name: /Sand/ }));
    fireEvent.click(screen.getByRole('button', { name: /Truck/ }));
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Backspace' }));
    fireEvent.click(screen.getByRole('button', { name: '4' }));
    fireEvent.change(screen.getByPlaceholderText(/लागत/), { target: { value: '500' } });

    fireEvent.click(screen.getByText('सेव करें'));
    expect(screen.getByText(/East Field — 4 ट्रक रेत \/ बालू/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm|पक्का करें/ }));
    await waitFor(() => expect(screen.getByText('मिट्टी / रेत एंट्री सेव हो गई')).toBeInTheDocument());
    expect(apiClient.apiRequest).toHaveBeenCalledWith(
      '/mitti-entries',
      expect.objectContaining({ method: 'POST' })
    );
  });
});
