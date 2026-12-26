import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import QuickDateFilter from '../components/QuickDateFilter';
import PatherReportsPage from '../pages/PatherReportsPage';
import * as apiClient from '../api/client';
import {
  getTodayIST,
  getSingleDatePreset,
  getDateRangePreset,
  detectSingleDatePreset,
  detectDateRangePreset,
  isValidDateRange,
} from '../utils/date';

describe('date.js IST utilities', () => {
  it('uses Asia/Kolkata timezone (e.g. 20:00 UTC is next calendar day in IST)', () => {
    const utcEvening = new Date('2026-12-26T20:00:00Z'); // 01:30 IST on Dec 27
    expect(getTodayIST(utcEvening)).toBe('2026-12-27');
    expect(getSingleDatePreset('yesterday', utcEvening)).toBe('2026-12-26');
  });

  it('handles year boundaries cleanly for yesterday, last7Days, thisMonth, and lastMonth', () => {
    const jan1 = new Date('2026-01-01T06:00:00Z'); // 11:30 IST on 2026-01-01
    expect(getSingleDatePreset('today', jan1)).toBe('2026-01-01');
    expect(getSingleDatePreset('yesterday', jan1)).toBe('2025-12-31');
    expect(getDateRangePreset('last7Days', jan1)).toEqual({
      from: '2025-12-26',
      to: '2026-01-01',
    });
    expect(getDateRangePreset('thisMonth', jan1)).toEqual({
      from: '2026-01-01',
      to: '2026-01-01',
    });
    expect(getDateRangePreset('lastMonth', jan1)).toEqual({
      from: '2025-12-01',
      to: '2025-12-31',
    });
  });

  it('handles leap years and non-leap years across Feb/Mar boundaries', () => {
    const leapMar1 = new Date('2024-03-01T06:00:00Z');
    expect(getSingleDatePreset('yesterday', leapMar1)).toBe('2024-02-29');
    expect(getDateRangePreset('lastMonth', leapMar1)).toEqual({
      from: '2024-02-01',
      to: '2024-02-29',
    });
    expect(getDateRangePreset('last7Days', leapMar1)).toEqual({
      from: '2024-02-24',
      to: '2024-03-01',
    });

    const nonLeapMar1 = new Date('2025-03-01T06:00:00Z');
    expect(getSingleDatePreset('yesterday', nonLeapMar1)).toBe('2025-02-28');
    expect(getDateRangePreset('lastMonth', nonLeapMar1)).toEqual({
      from: '2025-02-01',
      to: '2025-02-28',
    });
  });

  it('validates date ranges and detects active presets', () => {
    const now = new Date('2026-06-15T06:00:00Z');
    expect(isValidDateRange('2026-06-01', '2026-06-15')).toBe(true);
    expect(isValidDateRange('2026-06-15', '2026-06-15')).toBe(true);
    expect(isValidDateRange('2026-06-16', '2026-06-15')).toBe(false);
    expect(detectSingleDatePreset('2026-06-15', now)).toBe('today');
    expect(detectSingleDatePreset('2026-06-14', now)).toBe('yesterday');
    expect(detectSingleDatePreset('2026-06-01', now)).toBe('custom');
    expect(detectDateRangePreset('2026-06-09', '2026-06-15', now)).toBe('last7Days');
    expect(detectDateRangePreset('2026-06-01', '2026-06-15', now)).toBe('thisMonth');
    expect(detectDateRangePreset('2026-05-01', '2026-05-31', now)).toBe('lastMonth');
    expect(detectDateRangePreset('2026-06-02', '2026-06-10', now)).toBe('custom');
  });
});

describe('QuickDateFilter component', () => {
  it('renders single-date presets in bilingual mode, highlights active preset, and avoids duplicate onChange', () => {
    const today = getTodayIST();
    const yesterday = getSingleDatePreset('yesterday');
    const onChange = vi.fn();

    render(
      <DisplayModeProvider initialMode="bilingual">
        <QuickDateFilter mode="single" date={today} onChange={onChange} />
      </DisplayModeProvider>
    );

    const todayBtn = screen.getByRole('button', { name: /Today|आज/ });
    const yesterdayBtn = screen.getByRole('button', { name: /Yesterday|कल/ });
    const customBtn = screen.getByRole('button', { name: /Custom Date|तारीख चुनें/ });

    expect(todayBtn).toHaveAttribute('aria-pressed', 'true');
    expect(todayBtn.className).toContain('bg-[#17633D]');
    expect(yesterdayBtn).toHaveAttribute('aria-pressed', 'false');
    expect(customBtn).toBeInTheDocument();

    // Clicking already-selected Today should not trigger duplicate onChange
    fireEvent.click(todayBtn);
    expect(onChange).not.toHaveBeenCalled();

    // Clicking Yesterday calls onChange with yesterday IST
    fireEvent.click(yesterdayBtn);
    expect(onChange).toHaveBeenCalledWith(yesterday);
  });

  it('renders all range presets, validates from > to, and prevents invalid onChange calls', () => {
    const today = getTodayIST();
    const onChange = vi.fn();

    render(
      <DisplayModeProvider initialMode="bilingual">
        <QuickDateFilter mode="range" from={today} to={today} onChange={onChange} />
      </DisplayModeProvider>
    );

    expect(screen.getByRole('button', { name: /Last 7 Days|पिछले 7 दिन/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /This Month|इस महीने/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Last Month|पिछले महीने/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Custom Range|अपनी तारीख चुनें/ })).toBeInTheDocument();

    // Clicking Last 7 Days updates both dates
    fireEvent.click(screen.getByRole('button', { name: /Last 7 Days|पिछले 7 दिन/ }));
    expect(onChange).toHaveBeenLastCalledWith(getDateRangePreset('last7Days'));

    onChange.mockClear();
    // Setting From Date after To Date shows bilingual error and blocks onChange
    const fromInput = screen.getByLabelText('From Date');
    fireEvent.change(fromInput, { target: { value: '2099-12-31' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/From date cannot be later than To date/);
    expect(onChange).not.toHaveBeenCalled();

    // Fixing To Date clears error and emits valid range
    const toInput = screen.getByLabelText('To Date');
    fireEvent.change(toInput, { target: { value: '2099-12-31' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(onChange).toHaveBeenCalledWith({ from: '2099-12-31', to: '2099-12-31' });
  });
});

describe('PatherReportsPage QuickDateFilter integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('updates API request parameters when selecting single-date and range presets', async () => {
    const apiSpy = vi.spyOn(apiClient, 'apiRequest').mockImplementation(async (url) => {
      if (url.startsWith('/reports/pather/daily')) {
        return {
          summary: { totalBricks: 2500, totalWagePaise: 125000 },
          byLocation: [],
          byItem: [],
          byLabour: [],
        };
      }
      if (url.startsWith('/reports/pather/by-labour')) {
        return {
          rows: [{ name: 'Ramu', totalBricks: 4000, totalWagePaise: 200000 }],
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <PatherReportsPage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('2,500')).toBeInTheDocument());
    expect(screen.getByText('₹ 1,250')).toBeInTheDocument();

    // Click Yesterday on Daily tab
    fireEvent.click(screen.getByRole('button', { name: /Yesterday|कल/ }));
    const yesterday = getSingleDatePreset('yesterday');
    await waitFor(() =>
      expect(apiSpy).toHaveBeenCalledWith(`/reports/pather/daily?date=${yesterday}`)
    );

    // Switch to By Pathera tab and click Last Month
    fireEvent.click(screen.getByRole('button', { name: /By Pathera|मज़दूर अनुसार/ }));
    await waitFor(() => expect(screen.getByText('Ramu')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Last Month|पिछले महीने/ }));
    const lastMonth = getDateRangePreset('lastMonth');
    await waitFor(() =>
      expect(apiSpy).toHaveBeenCalledWith(
        `/reports/pather/by-labour?from=${lastMonth.from}&to=${lastMonth.to}`
      )
    );
  });
});
