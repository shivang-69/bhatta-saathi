import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import Logo from '../components/Logo';

describe('Logo component', () => {
  it('renders full, mark, and reversed variants with accessible role="img" and aria-label', () => {
    const { rerender } = render(<Logo variant="full" size={44} />);
    expect(screen.getByRole('img', { name: 'Bhatta Saathi' })).toBeInTheDocument();
    expect(screen.getByText('भट्टा साथी')).toBeInTheDocument();
    expect(screen.getByText('Bhatta Saathi')).toBeInTheDocument();

    rerender(<Logo variant="mark" size={36} />);
    expect(screen.getByRole('img', { name: 'Bhatta Saathi' })).toBeInTheDocument();
    expect(screen.queryByText('भट्टा साथी')).not.toBeInTheDocument();

    rerender(<Logo variant="reversed" size={44} />);
    expect(screen.getByRole('img', { name: 'Bhatta Saathi' })).toBeInTheDocument();
    expect(screen.getByText('भट्टा साथी')).toBeInTheDocument();
  });
});
