import { describe, it, expect } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import HomePage from '../pages/HomePage';

describe('HomePage', () => {
  it('renders the 4 bilingual placeholder cards', () => {
    render(
      <MemoryRouter>
        <DisplayModeProvider initialMode="bilingual">
          <HomePage />
        </DisplayModeProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('आज बनी ईंट')).toBeInTheDocument();
    expect(screen.getByText('Bricks made today')).toBeInTheDocument();

    expect(screen.getByText('आज बिकी')).toBeInTheDocument();
    expect(screen.getByText('Sold today')).toBeInTheDocument();

    expect(screen.getByText('मज़दूरों की पेशगी')).toBeInTheDocument();
    expect(screen.getByText('Labour advances')).toBeInTheDocument();

    expect(screen.getByText('बाकी पैसा')).toBeInTheDocument();
    expect(screen.getByText('Pending money')).toBeInTheDocument();
  });
});
