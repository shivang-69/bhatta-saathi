import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import NikashiKharabaReportsPage from '../pages/NikashiKharabaReportsPage';
import * as apiClient from '../api/client';

vi.mock('../api/client', async () => {
  const actual = await vi.importActual('../api/client');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

describe('NikashiKharabaReportsPage redesign', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiClient.apiRequest.mockImplementation((path) => {
      if (path.startsWith('/reports/nikashi/daily')) {
        return Promise.resolve({
          summary: { totalBricks: 1800, totalWagePaise: 54000 },
          byGrade: [{ nameHi: 'अव्वल ईंट', nameEn: 'First Class Brick', totalBricks: 1800, totalWagePaise: 54000 }],
          byGher: [{ name: 'Gher 1', totalBricks: 1800, totalWagePaise: 54000 }],
          byChakka: [{ name: 'Chakka A', totalBricks: 1800, totalWagePaise: 54000 }],
          byLabour: [{ name: 'Mohan', totalBricks: 1800, totalWagePaise: 54000 }],
        });
      }
      if (path.startsWith('/reports/nikashi/grade-percentage')) {
        return Promise.resolve({
          grades: [
            {
              productItemId: 'i1',
              nameHi: 'अव्वल ईंट',
              nameEn: 'First Class Brick',
              basisPoints: 7500,
              totalBricks: 1500,
            },
          ],
        });
      }
      if (path.startsWith('/reports/kharaba/summary')) {
        return Promise.resolve({
          rows: [
            {
              nameHi: 'अव्वल ईंट',
              nameEn: 'First Class Brick',
              stage: 'nikashi',
              reason: 'broken',
              totalBricks: 250,
            },
          ],
        });
      }
      return Promise.resolve({});
    });
  });

  it('renders isolated hero banner, Daily Report, Grade Percentage, and Kharaba Summary tabs', async () => {
    const { container } = render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <NikashiKharabaReportsPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    const hero = screen.getByTestId('nikashi-kharaba-reports-hero-banner');
    expect(hero).toBeInTheDocument();
    expect(hero.style.backgroundImage).toContain('kiln-kharaba-bg');
    expect(container.firstChild.style.backgroundImage).toBe('');
    expect(screen.getByText('निकासी व खराबा रिपोर्ट')).toBeInTheDocument();
    expect(screen.getByText('Nikashi & Kharaba Reports')).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText('Chakka A')).toBeInTheDocument());
    expect(screen.getByText('By Nikashi Worker')).toBeInTheDocument();
    expect(screen.getByText('निकासी मज़दूर अनुसार')).toBeInTheDocument();
    expect(screen.queryByText('By Pathera')).not.toBeInTheDocument();
    expect(screen.getAllByText('1,800').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('₹ 540').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: /Grade Percentage/i }));
    await waitFor(() => expect(screen.getByText('75.00%')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Kharaba Summary/i }));
    await waitFor(() => expect(screen.getAllByText('250').length).toBeGreaterThanOrEqual(1));
  });
});
