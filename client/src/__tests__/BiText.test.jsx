import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import BiText from '../components/BiText';
import { DisplayModeProvider } from '../context/DisplayModeContext';

describe('BiText component', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders both Hindi and English in bilingual mode (default)', () => {
    render(
      <DisplayModeProvider initialMode="bilingual">
        <BiText k="vocab.advance" />
      </DisplayModeProvider>
    );

    expect(screen.getByText('पेशगी')).toBeInTheDocument();
    expect(screen.getByText('Advance')).toBeInTheDocument();
  });

  it('renders only Hindi in hi mode', () => {
    render(
      <DisplayModeProvider initialMode="hi">
        <BiText k="vocab.advance" />
      </DisplayModeProvider>
    );

    expect(screen.getByText('पेशगी')).toBeInTheDocument();
    expect(screen.queryByText('Advance')).not.toBeInTheDocument();
  });

  it('renders only English in en mode', () => {
    render(
      <DisplayModeProvider initialMode="en">
        <BiText k="vocab.advance" />
      </DisplayModeProvider>
    );

    expect(screen.getByText('Advance')).toBeInTheDocument();
    expect(screen.queryByText('पेशगी')).not.toBeInTheDocument();
  });
});
