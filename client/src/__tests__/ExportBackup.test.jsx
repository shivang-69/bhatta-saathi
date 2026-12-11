import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import ExportPage from '../pages/ExportPage';
import BackupPage from '../pages/BackupPage';
import * as apiClient from '../api/client';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    apiRequest: vi.fn(),
    apiDownload: vi.fn(),
  };
});

describe('ExportPage & BackupPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.URL.createObjectURL = vi.fn(() => 'blob:mock-url');
    global.URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn();
  });

  it('ExportPage selects dataset and downloads CSV via apiDownload', async () => {
    apiClient.apiDownload.mockResolvedValueOnce({
      blob: new Blob(['Name\nRamu'], { type: 'text/csv' }),
      filename: 'bhatta-pather-2026-12-12.csv',
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <ExportPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('डेटा एक्सपोर्ट (CSV)')).toBeInTheDocument();
    expect(screen.getByText('Data Export (CSV)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Pather Entries/i }));
    fireEvent.click(screen.getByRole('button', { name: /Download CSV/i }));

    await waitFor(() => {
      expect(apiClient.apiDownload).toHaveBeenCalledWith('/exports/csv?dataset=pather');
    });
    expect(screen.getByText(/CSV file downloaded/)).toBeInTheDocument();
  });

  it('BackupPage loads summary counts and downloads JSON backup via apiDownload', async () => {
    apiClient.apiRequest.mockResolvedValueOnce({
      kiln: { name: 'Bharat Brick' },
      counts: {
        labours: 12,
        patherEntries: 40,
        kachiEntries: 20,
        mittiEntries: 10,
        jalayeeEntries: 5,
        nikashiEntries: 18,
        kharabaEntries: 3,
        stockMovements: 80,
        parties: 4,
        sales: 9,
        transactions: 55,
      },
    });
    apiClient.apiDownload.mockResolvedValueOnce({
      blob: new Blob(['{"version":1}'], { type: 'application/json' }),
      filename: 'bhatta-backup-2026-12-12.json',
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <BackupPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('भट्टा बैकअप (JSON)')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('12')).toBeInTheDocument());
    expect(screen.getByText('80')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Download Full Backup/i }));

    await waitFor(() => {
      expect(apiClient.apiDownload).toHaveBeenCalledWith('/backup/json');
    });
    expect(screen.getByText(/Backup file downloaded/)).toBeInTheDocument();
  });
});
