import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import * as AuthContextModule from '../context/AuthContext';
import LabourDetailPage from '../pages/LabourDetailPage';
import * as apiClient from '../api/client';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

const SAMPLE_ENTRIES = [
  {
    id: 't1',
    refType: 'kachi_bharayee_entry',
    entryDate: '2026-12-27',
    debitPaise: 0,
    creditPaise: 150000,
    runningBalancePaise: -150000,
    narration: '2000 bricks',
  },
  {
    id: 't2',
    refType: 'nikashi_entry',
    entryDate: '2026-12-26',
    debitPaise: 0,
    creditPaise: 80000,
    runningBalancePaise: -80000,
    narration: '',
  },
  {
    id: 't3',
    refType: 'advance',
    entryDate: '2026-12-25',
    debitPaise: 50000,
    creditPaise: 0,
    runningBalancePaise: 50000,
    narration: '',
  },
  {
    id: 't4',
    refType: 'pather_entry',
    entryDate: '2026-12-24',
    debitPaise: 0,
    creditPaise: 40000,
    runningBalancePaise: -40000,
    narration: '',
  },
  {
    id: 't5',
    refType: 'wage_payment',
    entryDate: '2026-12-23',
    debitPaise: 30000,
    creditPaise: 0,
    runningBalancePaise: -10000,
    narration: '',
  },
  {
    id: 't6',
    refType: 'advance_return',
    entryDate: '2026-12-22',
    debitPaise: 0,
    creditPaise: 20000,
    runningBalancePaise: 0,
    narration: '',
  },
  {
    id: 't7',
    refType: 'settlement',
    entryDate: '2026-12-21',
    debitPaise: 10000,
    creditPaise: 0,
    runningBalancePaise: 0,
    narration: '',
  },
];

describe('LabourDetailPage ledger translations, placeholders, and balance display', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({ activeRole: 'owner' });
    apiClient.apiRequest.mockImplementation((path) => {
      if (path === '/labour/l1') {
        return Promise.resolve({
          labour: {
            id: 'l1',
            name: 'Kishan',
            labourType: 'kachi_bharayee',
            village: 'Bhind',
            balancePaise: -150000,
            isDefaulter: false,
            defaulterNote: '',
          },
        });
      }
      if (path === '/labour/l1/ledger?limit=50') {
        return Promise.resolve({ entries: SAMPLE_ENTRIES });
      }
      return Promise.resolve({});
    });
  });

  function renderPage(mode) {
    return render(
      <MemoryRouter initialEntries={['/labour/l1']}>
        <DisplayModeProvider initialMode={mode}>
          <Routes>
            <Route path="/labour/:id" element={<LabourDetailPage />} />
          </Routes>
        </DisplayModeProvider>
      </MemoryRouter>
    );
  }

  it('renders English placeholder, positive absolute balance card, signed history amounts, and all refTypes in en mode', async () => {
    renderPage('en');

    await waitFor(() => expect(screen.getByText('Kishan')).toBeInTheDocument());

    expect(screen.getByPlaceholderText('Reason / Note')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('कारण लिखें')).not.toBeInTheDocument();

    expect(screen.getByText('₹ 1,500')).toBeInTheDocument();
    expect(screen.getByText('Wage Payable')).toBeInTheDocument();

    expect(screen.getByText('Kachi Bharayee Wage')).toBeInTheDocument();
    expect(screen.getByText('Nikashi Wage')).toBeInTheDocument();
    expect(screen.getByText('Pather Wage')).toBeInTheDocument();
    expect(screen.getByText('Advance')).toBeInTheDocument();
    expect(screen.getAllByText('Wage Payment').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Advance Return').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Settlement')).toBeInTheDocument();
    expect(screen.queryByText(/labour\.refTypes\./)).not.toBeInTheDocument();

    expect(screen.getByText('- ₹ 1,500')).toBeInTheDocument();
    expect(screen.getByText('+ ₹ 500')).toBeInTheDocument();
    expect(screen.getByText('-₹ 1,500')).toBeInTheDocument();
  });

  it('renders Hindi and English refTypes in bilingual mode', async () => {
    renderPage('bilingual');

    await waitFor(() => expect(screen.getByText('Kishan')).toBeInTheDocument());

    expect(screen.getByText('कच्ची भराई मजदूरी')).toBeInTheDocument();
    expect(screen.getByText('Kachi Bharayee Wage')).toBeInTheDocument();
    expect(screen.getByText('निकासी मजदूरी')).toBeInTheDocument();
    expect(screen.getByText('Nikashi Wage')).toBeInTheDocument();
  });
});
