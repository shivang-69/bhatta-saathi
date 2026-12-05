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
        return Promise.resolve({ locations: [{ id: 'loc1', name: 'Pather 1' }] });
      }
      if (path.startsWith('/product-items')) {
        return Promise.resolve({
          items: [{ id: 'item1', nameHi: 'अव्वल ईंट', nameEn: 'First Class Brick' }],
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

  it('computes running total, skips zero/empty rows, shows Confirm modal, and reuses clientRequestId on retry', async () => {
    render(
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

    // First submit fails -> Cancel/retry must reuse the exact same clientRequestId
    apiClient.apiRequest.mockRejectedValueOnce(new Error('Network error'));
    fireEvent.click(screen.getByText('पक्का करें और सेव करें'));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Network error');
    });

    const firstPostCall = apiClient.apiRequest.mock.calls.find(
      ([p]) => p === '/pather-entries/bulk'
    );
    const firstBody = JSON.parse(firstPostCall[1].body);
    expect(firstBody.entries).toHaveLength(1);
    expect(firstBody.entries[0].labourId).toBe('l1');
    const firstReqId = firstBody.entries[0].clientRequestId;
    expect(firstReqId).toBeTruthy();

    // Retry with unchanged payload -> same clientRequestId reused
    apiClient.apiRequest.mockRejectedValueOnce(new Error('Still offline'));
    fireEvent.click(screen.getByText('सेव करें'));
    fireEvent.click(screen.getByText('पक्का करें और सेव करें'));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Still offline');
    });

    const retryCalls = apiClient.apiRequest.mock.calls.filter(
      ([p]) => p === '/pather-entries/bulk'
    );
    const retryBody = JSON.parse(retryCalls[1][1].body);
    expect(retryBody.entries[0].clientRequestId).toBe(firstReqId);

    // Change quantity (1200 -> 12000) -> clientRequestId MUST regenerate
    fireEvent.click(screen.getByRole('button', { name: '0' }));
    apiClient.apiRequest.mockResolvedValueOnce({ entries: [{ id: 'e1' }], warnings: [] });
    fireEvent.click(screen.getByText('सेव करें'));
    fireEvent.click(screen.getByText('पक्का करें और सेव करें'));

    await waitFor(() => {
      expect(screen.getByText('पाथर एंट्री सेव हो गई')).toBeInTheDocument();
    });

    const allPostCalls = apiClient.apiRequest.mock.calls.filter(
      ([p]) => p === '/pather-entries/bulk'
    );
    const changedBody = JSON.parse(allPostCalls[2][1].body);
    expect(changedBody.entries[0].quantity).toBe(12000);
    expect(changedBody.entries[0].clientRequestId).not.toBe(firstReqId);
  });
});
