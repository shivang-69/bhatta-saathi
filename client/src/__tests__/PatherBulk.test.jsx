import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import PatherBulkEntryPage from '../pages/PatherBulkEntryPage';
import * as apiClient from '../api/client';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

describe('PatherBulkEntryPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/pather-locations')) {
        return Promise.resolve({
          locations: [
            { id: 'loc1', name: 'Pather 1' },
            { id: 'loc2', name: 'Pather 2' },
          ],
        });
      }
      if (path.startsWith('/product-items')) {
        return Promise.resolve({
          items: [
            { id: 'item1', nameHi: 'अव्वल ईंट', nameEn: 'First Class Brick' },
            { id: 'item2', nameHi: 'दोयम ईंट', nameEn: 'Second Class Brick' },
          ],
        });
      }
      if (path.includes('labourType=pathera')) {
        return Promise.resolve({
          labours: [
            { id: 'l1', name: 'Ramesh', labourType: 'pathera' },
            { id: 'l2', name: 'Suresh', labourType: 'pathera' },
          ],
        });
      }
      if (path.includes('labourType=jamadar')) {
        return Promise.resolve({ labours: [] });
      }
      return Promise.resolve({});
    });
  });

  it('computes running total, skips zero/empty rows, shows Confirm modal, reuses clientRequestId on unchanged retry, and regenerates on quantity/date/location/item change', async () => {
    const { container } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <PatherBulkEntryPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Ramesh')).toBeInTheDocument();
      expect(screen.getByText('Suresh')).toBeInTheDocument();
    });

    const hero = screen.getByTestId('pather-hero-banner');
    expect(hero.style.backgroundImage).toContain('kiln-mitti-bg');
    expect(hero.parentElement.style.backgroundImage).toBe('');
    expect(hero).toHaveTextContent('पथाई एंट्री');
    expect(hero).toHaveTextContent('Pather Entry');
    expect(screen.getByText('कुल ईंट')).toBeInTheDocument();
    expect(screen.getByText('Total Bricks')).toBeInTheDocument();

    // Enter 1200 for Ramesh (leave Suresh at 0/empty)
    fireEvent.click(screen.getByRole('button', { name: 'Ramesh' }));
    fireEvent.click(screen.getByRole('button', { name: '1' }));
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    fireEvent.click(screen.getByRole('button', { name: '0' }));

    expect(screen.getByTestId('running-total')).toHaveTextContent('1,200');

    // Click Save -> opens Confirm modal listing only Ramesh (Suresh skipped)
    fireEvent.click(screen.getByText('सेव करें'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/Ramesh 1,200 — कुल 1,200 ईंट/)).toBeInTheDocument();

    // First submit fails
    apiClient.apiRequest.mockRejectedValueOnce(new Error('Network error'));
    fireEvent.click(screen.getByText('पक्का करें और सेव करें'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Network error'));

    const getBulkBodies = () =>
      apiClient.apiRequest.mock.calls
        .filter(([p]) => p === '/pather-entries/bulk')
        .map(([, opts]) => JSON.parse(opts.body));

    const id1 = getBulkBodies()[0].entries[0].clientRequestId;
    expect(id1).toBeTruthy();

    // (d) Unchanged retry reuses exact same id1
    apiClient.apiRequest.mockRejectedValueOnce(new Error('Still offline'));
    fireEvent.click(screen.getByText('सेव करें'));
    fireEvent.click(screen.getByText('पक्का करें और सेव करें'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Still offline'));
    expect(getBulkBodies()[1].entries[0].clientRequestId).toBe(id1);

    // (c1) Change quantity (1200 -> 12000) regenerates id
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    apiClient.apiRequest.mockRejectedValueOnce(new Error('Retry 2'));
    fireEvent.click(screen.getByText('सेव करें'));
    fireEvent.click(screen.getByText('पक्का करें और सेव करें'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Retry 2'));
    const id2 = getBulkBodies()[2].entries[0].clientRequestId;
    expect(id2).not.toBe(id1);

    // (c2) Change date regenerates id
    const dateInput = container.querySelector('input[type="date"]');
    fireEvent.change(dateInput, { target: { value: '2026-12-01' } });
    apiClient.apiRequest.mockRejectedValueOnce(new Error('Retry 3'));
    fireEvent.click(screen.getByText('सेव करें'));
    fireEvent.click(screen.getByText('पक्का करें और सेव करें'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Retry 3'));
    const id3 = getBulkBodies()[3].entries[0].clientRequestId;
    expect(id3).not.toBe(id2);

    // (c3) Change location regenerates id
    const selects = container.querySelectorAll('select');
    fireEvent.change(selects[0], { target: { value: 'loc2' } });
    apiClient.apiRequest.mockRejectedValueOnce(new Error('Retry 4'));
    fireEvent.click(screen.getByText('सेव करें'));
    fireEvent.click(screen.getByText('पक्का करें और सेव करें'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Retry 4'));
    const id4 = getBulkBodies()[4].entries[0].clientRequestId;
    expect(id4).not.toBe(id3);

    // (c4) Change item regenerates id and succeeds
    fireEvent.change(selects[1], { target: { value: 'item2' } });
    apiClient.apiRequest.mockResolvedValueOnce({ entries: [{ id: 'e1' }], warnings: [] });
    fireEvent.click(screen.getByText('सेव करें'));
    fireEvent.click(screen.getByText('पक्का करें और सेव करें'));
    await waitFor(() => expect(screen.getByText('पाथर एंट्री सेव हो गई')).toBeInTheDocument());
    const id5 = getBulkBodies()[5].entries[0].clientRequestId;
    expect(id5).not.toBe(id4);
  }, 15000);
});
