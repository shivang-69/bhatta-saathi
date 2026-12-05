import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DisplayModeProvider } from '../context/DisplayModeContext';
import ConfirmActionModal from '../components/ConfirmActionModal';
import BiText from '../components/BiText';

describe('ConfirmActionModal and labour BiText', () => {
  it('renders bilingual summary, yellow advance-limit warning, Cancel, and Confirm', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    render(
      <DisplayModeProvider initialMode="bilingual">
        <ConfirmActionModal
          open
          summaryHi="रमेश को ₹ 500 पेशगी"
          summaryEn="Advance ₹ 500 to Ramesh"
          warning
          submitting={false}
          onCancel={onCancel}
          onConfirm={onConfirm}
        />
      </DisplayModeProvider>
    );

    expect(screen.getByText('रमेश को ₹ 500 पेशगी')).toBeInTheDocument();
    expect(screen.getByText('Advance ₹ 500 to Ramesh')).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByText('कृपया पक्का करें')).toBeInTheDocument();
    expect(screen.getByText('Please Confirm')).toBeInTheDocument();

    fireEvent.click(screen.getByText('रद्द करें'));
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('पक्का करें और सेव करें'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('renders bilingual labour vocabulary via BiText', () => {
    render(
      <DisplayModeProvider initialMode="bilingual">
        <div>
          <BiText k="labour.giveAdvance" />
          <BiText k="labour.advanceReturn" />
        </div>
      </DisplayModeProvider>
    );

    expect(screen.getByText('पेशगी दें')).toBeInTheDocument();
    expect(screen.getByText('Give Advance')).toBeInTheDocument();
    expect(screen.getByText('अग्रिम वापसी')).toBeInTheDocument();
    expect(screen.getByText('Advance Return')).toBeInTheDocument();
  });
});
