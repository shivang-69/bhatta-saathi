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
    expect(screen.getByRole('button', { name: /Stock Ledger/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sales Register/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Jalayee & Fuel/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Mitti \/ Sand/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Pather Entries/i }));
    fireEvent.click(screen.getByRole('button', { name: /Download CSV/i }));

    await waitFor(() => {
      expect(apiClient.apiDownload).toHaveBeenCalledWith('/exports/csv?dataset=pather');
    });
    expect(screen.getByText(/CSV file downloaded/)).toBeInTheDocument();
  });

  it('ExportPage shows bilingual error when server rejects range or row cap', async () => {
    apiClient.apiDownload.mockRejectedValueOnce(
      new Error('अधिकतम 366 दिन की सीमा है / Date range cannot exceed 366 days')
    );

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <ExportPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Stock Ledger/i }));
    fireEvent.click(screen.getByRole('button', { name: /Download CSV/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('366');
    });
  });

  it('BackupPage loads summary counts, last backup timestamp, best-effort note, and downloads ZIP backup via apiDownload', async () => {
    const summaryPayload = {
      kiln: { name: 'Bharat Brick' },
      lastBackupAt: '2026-12-11T10:30:00.000Z',
      lastBackupConsistency: 'best-effort',
      needsBackupReminder: false,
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
    };
    apiClient.apiRequest.mockResolvedValueOnce(summaryPayload).mockResolvedValueOnce(summaryPayload);
    apiClient.apiDownload.mockResolvedValueOnce({
      blob: new Blob(['PK'], { type: 'application/zip' }),
      filename: 'bhatta-backup-2026-12-12.zip',
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <BackupPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('भट्टा बैकअप (ZIP)')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('12')).toBeInTheDocument());
    expect(screen.getByText('80')).toBeInTheDocument();
    expect(screen.getByText(/This backup used best-effort/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Download Full Backup/i }));

    await waitFor(() => {
      expect(apiClient.apiDownload).toHaveBeenCalledWith('/backup/zip');
    });
    expect(screen.getByText(/Backup file downloaded/)).toBeInTheDocument();
  });
});
