import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, fireEvent } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import WorkHubPage from '../pages/WorkHubPage';
import * as AuthContext from '../context/AuthContext';

function renderWorkHub(mode = 'bilingual', role = 'owner') {
  vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ activeRole: role });
  return render(
    <MemoryRouter>
      <DisplayModeProvider initialMode={mode}>
        <WorkHubPage />
      </DisplayModeProvider>
    </MemoryRouter>
  );
}

describe('WorkHubPage redesign', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders Hindi text in bilingual and hi modes, and omits Hindi in en mode', () => {
    const b = renderWorkHub('bilingual', 'owner');
    expect(screen.getByText('काम और संचालन')).toBeInTheDocument();
    expect(screen.getByText('Work & Operations')).toBeInTheDocument();
    b.unmount();

    const h = renderWorkHub('hi', 'owner');
    expect(screen.getByText('काम और संचालन')).toBeInTheDocument();
    expect(screen.queryByText('Work & Operations')).not.toBeInTheDocument();
    h.unmount();

    renderWorkHub('en', 'owner');
    expect(screen.queryByText('काम और संचालन')).not.toBeInTheDocument();
    expect(screen.getByText('Work & Operations')).toBeInTheDocument();
  });

  it('owner sees all 7 daily entries, 8 reports, and 4 master setup links with exact routes', () => {
    renderWorkHub('bilingual', 'owner');

    const expectedHrefs = [
      '/mitti/new',
      '/pather/bulk',
      '/kachi/bulk',
      '/jalayee/new',
      '/nikashi/bulk',
      '/kharaba/new',
      '/labour',
      '/pather/reports',
      '/kachi/reports',
      '/nikashi/reports',
      '/jalayee/reports',
      '/stock',
      '/sales',
      '/parties',
      '/sales/reports',
      '/pather/masters',
      '/kachi/masters',
      '/nikashi/masters',
      '/jalayee/masters',
    ];

    const links = screen.getAllByRole('link').map((l) => l.getAttribute('href'));
    for (const href of expectedHrefs) {
      expect(links).toContain(href);
    }
  });

  it('filters reports by search query and category, and clears filters on empty state', () => {
    renderWorkHub('bilingual', 'owner');

    const searchInput = screen.getByRole('searchbox');
    fireEvent.change(searchInput, { target: { value: 'Stock' } });
    expect(screen.getByText('Kacha, pakka and kiln stock details')).toBeInTheDocument();
    expect(screen.queryByText('Sales summary and pending dues')).not.toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: 'zzzz-no-match' } });
    expect(screen.getByText('No reports match your search')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Clear filters/ }));
    expect(screen.getByText('Sales summary and pending dues')).toBeInTheDocument();

    const categorySelect = screen.getByRole('combobox');
    fireEvent.change(categorySelect, { target: { value: 'sales' } });
    expect(screen.getByText('Sales summary and pending dues')).toBeInTheDocument();
    expect(screen.queryByText('Kacha, pakka and kiln stock details')).not.toBeInTheDocument();
  });

  it('munshi sees daily entries only and no Reports or Master Setup sections', () => {
    renderWorkHub('bilingual', 'munshi');
    expect(screen.getByText('आज का काम दर्ज करें')).toBeInTheDocument();
    expect(screen.getByText('पेशगी दें')).toBeInTheDocument();
    expect(screen.queryByText('रिपोर्ट')).not.toBeInTheDocument();
    expect(screen.queryByText('मास्टर सेटअप')).not.toBeInTheDocument();
  });
});
