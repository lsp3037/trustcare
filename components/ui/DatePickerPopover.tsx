'use client';

import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Calendar as CalendarIcon, CalendarClock, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export type SupportedDateInputType = 'date' | 'datetime-local' | 'month';

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const WEEKDAY_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MONTHS_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';

const pad2 = (n: number) => String(n).padStart(2, '0');
const formatYMD = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const formatYM = (y: number, m: number) => `${y}-${pad2(m + 1)}`;

const monthTitle = (y: number, m: number) => {
  const name = new Date(y, m, 1).toLocaleDateString('pt-BR', { month: 'long' });
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${y}`;
};

const dayLabel = (d: Date) =>
  d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

const isSameDay = (a: Date | null, b: Date | null) =>
  !!a &&
  !!b &&
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

interface ParsedValue {
  date: Date | null;
  hour: string;
  minute: string;
}

function parseInputValue(raw: string | undefined, type: SupportedDateInputType): ParsedValue {
  if (!raw || typeof raw !== 'string') {
    return { date: null, hour: '09', minute: '00' };
  }

  if (type === 'month') {
    const m = /^(\d{4})-(\d{2})$/.exec(raw.trim());
    if (!m) return { date: null, hour: '09', minute: '00' };
    const month = Number(m[2]) - 1;
    if (month < 0 || month > 11) return { date: null, hour: '09', minute: '00' };
    return { date: new Date(Number(m[1]), month, 1), hour: '09', minute: '00' };
  }

  if (type === 'date') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
    if (!m) return { date: null, hour: '09', minute: '00' };
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (Number.isNaN(d.getTime())) return { date: null, hour: '09', minute: '00' };
    return { date: d, hour: '09', minute: '00' };
  }

  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(raw.trim());
  if (!m) return { date: null, hour: '09', minute: '00' };
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return { date: null, hour: '09', minute: '00' };
  return { date: d, hour: m[4], minute: m[5] };
}

function parseBoundDate(bound: string | number | undefined, type: SupportedDateInputType): Date | null {
  if (bound == null || bound === '') return null;
  return parseInputValue(String(bound), type).date;
}

function setNativeInputValue(el: HTMLInputElement, nextValue: string) {
  const proto = window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) {
    setter.call(el, nextValue);
  } else {
    el.value = nextValue;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

export interface DateInputControlProps extends React.InputHTMLAttributes<HTMLInputElement> {
  inputType: SupportedDateInputType;
  controlClassName: string;
}

/**
 * Input de data / data-hora / mês com digitação manual nativa preservada
 * e popover minimalista "Puro Suíço" no tema TrustCare.
 */
export const DateInputControl = React.forwardRef<HTMLInputElement, DateInputControlProps>(
  function DateInputControl(
    { inputType, controlClassName, disabled, min, max, required, value, onChange, ...props },
    forwardedRef,
  ) {
    const today = useMemo(() => {
      const now = new Date();
      return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    }, []);

    const anchorRef = useRef<HTMLDivElement>(null);
    const innerInputRef = useRef<HTMLInputElement | null>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const panelId = useId();

    const [mounted, setMounted] = useState(false);
    const [open, setOpen] = useState(false);
    const [uncontrolledVal, setUncontrolledVal] = useState<string>(() =>
      typeof props.defaultValue === 'string' ? props.defaultValue : '',
    );

    const isControlled = value !== undefined;
    const currentRaw = isControlled ? String(value ?? '') : uncontrolledVal;

    const parsed = useMemo(() => parseInputValue(currentRaw, inputType), [currentRaw, inputType]);
    const minDate = useMemo(() => parseBoundDate(min, inputType), [min, inputType]);
    const maxDate = useMemo(() => parseBoundDate(max, inputType), [max, inputType]);

    const [viewYear, setViewYear] = useState<number>(() => (parsed.date ?? today).getFullYear());
    const [viewMonth, setViewMonth] = useState<number>(() => (parsed.date ?? today).getMonth());
    const [timeDraft, setTimeDraft] = useState<string>(() => `${parsed.hour}:${parsed.minute}`);
    const [coords, setCoords] = useState<{ top: number; left: number; isMobile: boolean }>({
      top: 0,
      left: 0,
      isMobile: false,
    });

    useEffect(() => {
      setMounted(true);
    }, []);

    useEffect(() => {
      setTimeDraft(`${parsed.hour}:${parsed.minute}`);
    }, [parsed.hour, parsed.minute]);

    const setMergedRef = useCallback(
      (node: HTMLInputElement | null) => {
        innerInputRef.current = node;
        if (typeof forwardedRef === 'function') {
          forwardedRef(node);
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
      },
      [forwardedRef],
    );

    const panelWidth = 276;
    const estimatedHeight = inputType === 'month' ? 248 : 328;

    const updatePosition = useCallback(() => {
      const anchor = anchorRef.current;
      if (!anchor || typeof window === 'undefined') return;
      const isMobile = window.innerWidth < 640;
      if (isMobile) {
        setCoords({ top: 0, left: 0, isMobile: true });
        return;
      }

      const rect = anchor.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const actualHeight = panelRef.current?.offsetHeight ?? estimatedHeight;

      const placeAbove = spaceBelow < actualHeight + 14 && spaceAbove > spaceBelow;
      const top = placeAbove
        ? Math.max(12, rect.top - actualHeight - 6)
        : Math.min(window.innerHeight - actualHeight - 12, rect.bottom + 6);

      const left = Math.max(12, Math.min(rect.left, window.innerWidth - panelWidth - 12));
      setCoords({ top, left, isMobile: false });
    }, [estimatedHeight]);

    const close = useCallback((restoreFocus = true) => {
      setOpen(false);
      if (restoreFocus) triggerRef.current?.focus();
    }, []);

    const openPanel = () => {
      if (disabled) return;
      const base = parsed.date ?? today;
      setViewYear(base.getFullYear());
      setViewMonth(base.getMonth());
      setTimeDraft(`${parsed.hour}:${parsed.minute}`);
      setOpen(true);
    };

    useLayoutEffect(() => {
      if (!open) return;
      updatePosition();
      const raf = requestAnimationFrame(updatePosition);
      window.addEventListener('resize', updatePosition);
      window.addEventListener('scroll', updatePosition, true);
      return () => {
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', updatePosition);
        window.removeEventListener('scroll', updatePosition, true);
      };
    }, [open, updatePosition]);

    useEffect(() => {
      if (!open) return;
      const onMouseDown = (e: MouseEvent) => {
        const target = e.target as Node;
        if (anchorRef.current?.contains(target)) return;
        if (panelRef.current?.contains(target)) return;
        close(false);
      };
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopImmediatePropagation();
          close(true);
        }
      };
      document.addEventListener('mousedown', onMouseDown);
      document.addEventListener('keydown', onKeyDown, true);
      return () => {
        document.removeEventListener('mousedown', onMouseDown);
        document.removeEventListener('keydown', onKeyDown, true);
      };
    }, [open, close]);

    const commitValue = (nextVal: string) => {
      if (!isControlled) setUncontrolledVal(nextVal);
      if (innerInputRef.current) {
        setNativeInputValue(innerInputRef.current, nextVal);
      }
    };

    const isDayDisabled = useCallback(
      (d: Date) => {
        const time = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        if (minDate) {
          const minT = new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate()).getTime();
          if (time < minT) return true;
        }
        if (maxDate) {
          const maxT = new Date(maxDate.getFullYear(), maxDate.getMonth(), maxDate.getDate()).getTime();
          if (time > maxT) return true;
        }
        return false;
      },
      [minDate, maxDate],
    );

    const isMonthDisabled = useCallback(
      (y: number, m: number) => {
        const val = y * 12 + m;
        if (minDate && val < minDate.getFullYear() * 12 + minDate.getMonth()) return true;
        if (maxDate && val > maxDate.getFullYear() * 12 + maxDate.getMonth()) return true;
        return false;
      },
      [minDate, maxDate],
    );

    const shiftMonth = (delta: number) => {
      const next = new Date(viewYear, viewMonth + delta, 1);
      setViewYear(next.getFullYear());
      setViewMonth(next.getMonth());
    };

    const parseTimeText = (raw: string): { hh: string; mm: string } | null => {
      const m = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
      if (!m) return null;
      const hNum = Number(m[1]);
      const mNum = Number(m[2]);
      if (hNum < 0 || hNum > 23 || mNum < 0 || mNum > 59) return null;
      return { hh: pad2(hNum), mm: pad2(mNum) };
    };

    const handleSelectDay = (d: Date) => {
      if (isDayDisabled(d)) return;
      if (inputType === 'date') {
        commitValue(formatYMD(d));
        close(true);
        return;
      }
      const t = parseTimeText(timeDraft) ?? { hh: parsed.hour || '09', mm: parsed.minute || '00' };
      commitValue(`${formatYMD(d)}T${t.hh}:${t.mm}`);
    };

    const commitTimeDraft = (raw: string, shouldClose = false) => {
      const t = parseTimeText(raw);
      if (!t) {
        setTimeDraft(`${parsed.hour}:${parsed.minute}`);
        return;
      }
      const base = parsed.date ?? today;
      setViewYear(base.getFullYear());
      setViewMonth(base.getMonth());
      const formatted = `${t.hh}:${t.mm}`;
      setTimeDraft(formatted);
      commitValue(`${formatYMD(base)}T${formatted}`);
      if (shouldClose) close(true);
    };

    const handleSelectMonth = (m: number) => {
      if (isMonthDisabled(viewYear, m)) return;
      commitValue(formatYM(viewYear, m));
      close(true);
    };

    const handleToday = () => {
      const now = new Date();
      if (inputType === 'month') {
        if (!isMonthDisabled(now.getFullYear(), now.getMonth())) {
          commitValue(formatYM(now.getFullYear(), now.getMonth()));
          close(true);
        }
        return;
      }
      const dayOnly = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (isDayDisabled(dayOnly)) return;
      if (inputType === 'date') {
        commitValue(formatYMD(dayOnly));
        close(true);
        return;
      }
      setViewYear(now.getFullYear());
      setViewMonth(now.getMonth());
      const t = parseTimeText(timeDraft) ?? { hh: pad2(now.getHours()), mm: pad2(now.getMinutes()) };
      commitValue(`${formatYMD(dayOnly)}T${t.hh}:${t.mm}`);
    };

    const handleClear = () => {
      commitValue('');
      close(true);
    };

    const renderDayGrid = () => {
      const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
      const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
      const cells: React.ReactNode[] = [];

      for (let i = 0; i < firstWeekday; i++) {
        cells.push(<div key={`empty-${i}`} aria-hidden />);
      }

      for (let n = 1; n <= daysInMonth; n++) {
        const d = new Date(viewYear, viewMonth, n);
        const disabledDay = isDayDisabled(d);
        const selected = isSameDay(d, parsed.date);
        const isToday = isSameDay(d, today);

        cells.push(
          <button
            key={n}
            type="button"
            disabled={disabledDay}
            aria-pressed={selected}
            aria-label={`${dayLabel(d)}${isToday ? ', hoje' : ''}`}
            onClick={() => handleSelectDay(d)}
            className={cn(
              'w-8 h-8 mx-auto rounded-full grid place-items-center text-small font-medium tabular-nums transition-colors cursor-pointer',
              FOCUS,
              disabledDay && 'text-text-subtle/35 cursor-not-allowed',
              !disabledDay && !selected && 'text-text hover:bg-surface-overlay',
              isToday && !selected && !disabledDay && 'text-brand font-semibold',
              selected && 'bg-brand text-brand-contrast font-semibold',
            )}
          >
            {n}
          </button>,
        );
      }

      return (
        <div>
          <div className="flex items-center justify-between mb-3">
            <span className="text-small font-semibold text-text tracking-tight" aria-live="polite">
              {monthTitle(viewYear, viewMonth)}
            </span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Mês anterior"
                className={cn(
                  'w-7 h-7 rounded-md grid place-items-center text-text-muted hover:text-text hover:bg-surface-overlay cursor-pointer transition-colors',
                  FOCUS,
                )}
              >
                <ChevronLeft className="w-4 h-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Próximo mês"
                className={cn(
                  'w-7 h-7 rounded-md grid place-items-center text-text-muted hover:text-text hover:bg-surface-overlay cursor-pointer transition-colors',
                  FOCUS,
                )}
              >
                <ChevronRight className="w-4 h-4" aria-hidden />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 mb-1" aria-hidden>
            {WEEKDAYS.map((w, idx) => (
              <span
                key={idx}
                title={WEEKDAY_NAMES[idx]}
                className="text-center text-caption font-medium text-text-subtle h-6 grid place-items-center"
              >
                {w}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-y-0.5">{cells}</div>
        </div>
      );
    };

    const renderMonthGrid = () => (
      <div>
        <div className="flex items-center justify-between mb-3">
          <span className="text-small font-semibold text-text tabular-nums" aria-live="polite">
            {viewYear}
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setViewYear((y) => y - 1)}
              aria-label="Ano anterior"
              className={cn(
                'w-7 h-7 rounded-md grid place-items-center text-text-muted hover:text-text hover:bg-surface-overlay cursor-pointer transition-colors',
                FOCUS,
              )}
            >
              <ChevronLeft className="w-4 h-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setViewYear((y) => y + 1)}
              aria-label="Próximo ano"
              className={cn(
                'w-7 h-7 rounded-md grid place-items-center text-text-muted hover:text-text hover:bg-surface-overlay cursor-pointer transition-colors',
                FOCUS,
              )}
            >
              <ChevronRight className="w-4 h-4" aria-hidden />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {MONTHS_SHORT.map((name, idx) => {
            const disabledM = isMonthDisabled(viewYear, idx);
            const selected =
              !!parsed.date && parsed.date.getFullYear() === viewYear && parsed.date.getMonth() === idx;
            const isCurrent = today.getFullYear() === viewYear && today.getMonth() === idx;

            return (
              <button
                key={name}
                type="button"
                disabled={disabledM}
                aria-pressed={selected}
                onClick={() => handleSelectMonth(idx)}
                className={cn(
                  'h-8 rounded-lg text-small font-medium transition-colors cursor-pointer',
                  FOCUS,
                  disabledM && 'text-text-subtle/35 cursor-not-allowed',
                  !disabledM && !selected && 'text-text-muted hover:bg-surface-overlay hover:text-text',
                  isCurrent && !selected && !disabledM && 'text-brand font-semibold',
                  selected && 'bg-brand text-brand-contrast font-semibold',
                )}
              >
                {name}
              </button>
            );
          })}
        </div>
      </div>
    );

    const showFooter =
      inputType === 'datetime-local' || !required || inputType === 'date' || inputType === 'month';

    return (
      <div ref={anchorRef} className="relative w-full">
        <input
          ref={setMergedRef}
          type={inputType}
          disabled={disabled}
          min={min}
          max={max}
          required={required}
          value={value}
          onChange={(e) => {
            if (!isControlled) setUncontrolledVal(e.target.value);
            onChange?.(e);
          }}
          className={cn(controlClassName, 'pr-10 trustcare-date-input')}
          {...props}
        />

        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          onClick={() => (open ? close() : openPanel())}
          aria-label={open ? 'Fechar calendário' : 'Abrir calendário'}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-controls={open ? panelId : undefined}
          className={cn(
            'absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg grid place-items-center transition-colors cursor-pointer touch-manipulation',
            'text-text-muted hover:text-text hover:bg-surface-overlay',
            open && 'text-brand bg-brand/15',
            FOCUS,
            'disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-text-muted',
          )}
        >
          {inputType === 'datetime-local' ? (
            <CalendarClock className="w-4 h-4" aria-hidden />
          ) : (
            <CalendarIcon className="w-4 h-4" aria-hidden />
          )}
        </button>

        {mounted &&
          createPortal(
            <AnimatePresence>
              {open && (
                <>
                  {coords.isMobile && (
                    <div
                      aria-hidden
                      onClick={() => close(false)}
                      className="fixed inset-0 z-[199] bg-black/50 backdrop-blur-xs"
                    />
                  )}
                  <motion.div
                    ref={panelRef}
                    id={panelId}
                    role="dialog"
                    aria-label={
                      inputType === 'datetime-local'
                        ? 'Selecionar data e horário'
                        : inputType === 'month'
                          ? 'Selecionar mês'
                          : 'Selecionar data'
                    }
                    initial={{ opacity: 0, scale: 0.97, y: -4 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.98, y: -3, transition: { duration: 0.1 } }}
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    style={
                      coords.isMobile
                        ? undefined
                        : {
                            position: 'fixed',
                            top: `${coords.top}px`,
                            left: `${coords.left}px`,
                            width: `${panelWidth}px`,
                          }
                    }
                    className={cn(
                      'z-[200] rounded-2xl border border-glass-border-strong bg-surface-raised p-4',
                      'shadow-[0_20px_44px_-12px_rgba(0,0,0,0.65)]',
                      coords.isMobile && 'fixed inset-x-4 top-20 mx-auto max-w-[296px]',
                    )}
                  >
                    {inputType === 'month' ? renderMonthGrid() : renderDayGrid()}

                    {showFooter && (
                      <div className="mt-3 pt-3 border-t border-glass-divider flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={handleToday}
                            className={cn(
                              'h-7 px-2 rounded-md text-caption font-medium text-text-muted hover:text-text hover:bg-surface-overlay transition-colors cursor-pointer',
                              FOCUS,
                            )}
                          >
                            {inputType === 'month' ? 'Este mês' : 'Hoje'}
                          </button>
                          {!required && currentRaw !== '' && (
                            <button
                              type="button"
                              onClick={handleClear}
                              className={cn(
                                'h-7 px-2 rounded-md text-caption font-medium text-text-muted hover:text-text hover:bg-surface-overlay transition-colors cursor-pointer',
                                FOCUS,
                              )}
                            >
                              Limpar
                            </button>
                          )}
                        </div>

                        {inputType === 'datetime-local' && (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              aria-label="Horário"
                              value={timeDraft}
                              maxLength={5}
                              onChange={(e) => setTimeDraft(e.target.value)}
                              onBlur={(e) => commitTimeDraft(e.target.value, false)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitTimeDraft(timeDraft, true);
                                }
                              }}
                              className={cn(
                                'w-[68px] h-7 rounded-md bg-surface-sunken border border-border px-1.5 text-center text-caption font-mono font-medium text-text',
                                'focus:border-brand focus:outline-none',
                              )}
                            />
                            <button
                              type="button"
                              onClick={() => commitTimeDraft(timeDraft, true)}
                              className={cn(
                                'h-7 px-3 rounded-md text-caption font-semibold bg-text text-surface hover:opacity-90 transition-opacity cursor-pointer',
                                FOCUS,
                              )}
                            >
                              OK
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </motion.div>
                </>
              )}
            </AnimatePresence>,
            document.body,
          )}
      </div>
    );
  },
);
