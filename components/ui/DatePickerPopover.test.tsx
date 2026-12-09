import React, { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Input } from './Field';

function ControlledDateHarness({
  type = 'date',
  initial = '',
  required = false,
  min,
  max,
}: {
  type?: 'date' | 'datetime-local' | 'month';
  initial?: string;
  required?: boolean;
  min?: string;
  max?: string;
}) {
  const [val, setVal] = useState(initial);
  return (
    <div>
      <Input
        label="Campo de Data"
        type={type}
        value={val}
        required={required}
        min={min}
        max={max}
        onChange={(e) => setVal(e.target.value)}
      />
      <output data-testid="current-val">{val}</output>
    </div>
  );
}

describe('Input date / datetime-local / month with TrustCare Puro Suíço DatePickerPopover', () => {
  it('preserves manual keyboard input AND renders visible calendar trigger button', () => {
    render(<ControlledDateHarness type="date" initial="2026-12-09" />);

    const input = screen.getByLabelText('Campo de Data') as HTMLInputElement;
    expect(input.type).toBe('date');
    expect(input.value).toBe('2026-12-09');

    fireEvent.change(input, { target: { value: '2026-12-15' } });
    expect(screen.getByTestId('current-val').textContent).toBe('2026-12-15');

    fireEvent.click(screen.getByRole('button', { name: 'Abrir calendário' }));
    expect(screen.getByRole('dialog', { name: 'Selecionar data' })).toBeInTheDocument();
  });

  it('selects a day from the popover calendar and closes automatically for type="date"', async () => {
    render(<ControlledDateHarness type="date" initial="2026-12-09" />);

    fireEvent.click(screen.getByRole('button', { name: 'Abrir calendário' }));
    fireEvent.click(screen.getByRole('button', { name: /,\s*20 de dezembro de 2026/i }));

    expect(screen.getByTestId('current-val').textContent).toBe('2026-12-20');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Selecionar data' })).not.toBeInTheDocument();
    });
  });

  it('supports datetime-local day selection + inline HH:mm input + OK button', async () => {
    render(<ControlledDateHarness type="datetime-local" initial="2026-12-09T09:00" required />);

    const input = screen.getByLabelText('Campo de Data') as HTMLInputElement;
    expect(input.type).toBe('datetime-local');
    expect(input.required).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Abrir calendário' }));
    expect(screen.getByRole('dialog', { name: 'Selecionar data e horário' })).toBeInTheDocument();

    // Pick day 14 -> keeps 09:00
    fireEvent.click(screen.getByRole('button', { name: /,\s*14 de dezembro de 2026/i }));
    expect(screen.getByTestId('current-val').textContent).toBe('2026-12-14T09:00');

    // Type 14:45 in inline time input and click OK
    const timeInput = screen.getByLabelText('Horário');
    fireEvent.change(timeInput, { target: { value: '14:45' } });
    expect(screen.queryByRole('button', { name: 'Limpar' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(screen.getByTestId('current-val').textContent).toBe('2026-12-14T14:45');

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Selecionar data e horário' })).not.toBeInTheDocument();
    });
  });

  it('allows clearing optional date fields and respects min/max bounds', async () => {
    render(
      <ControlledDateHarness
        type="date"
        initial="2026-12-10"
        min="2026-12-05"
        max="2026-12-15"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Abrir calendário' }));

    expect(screen.getByRole('button', { name: /,\s*3 de dezembro de 2026/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /,\s*20 de dezembro de 2026/i })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Limpar' }));
    expect(screen.getByTestId('current-val').textContent).toBe('');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Selecionar data' })).not.toBeInTheDocument();
    });
  });

  it('closes only the calendar popover on Escape without bubbling to parent listeners', async () => {
    const parentEscape = vi.fn();
    window.addEventListener('keydown', parentEscape);

    try {
      render(<ControlledDateHarness type="date" initial="2026-12-10" />);
      fireEvent.click(screen.getByRole('button', { name: 'Abrir calendário' }));
      expect(screen.getByRole('dialog', { name: 'Selecionar data' })).toBeInTheDocument();

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(parentEscape).not.toHaveBeenCalled();
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Selecionar data' })).not.toBeInTheDocument();
      });
    } finally {
      window.removeEventListener('keydown', parentEscape);
    }
  });
});
