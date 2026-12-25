import React, { useEffect, useState } from 'react';

interface NumericInputProps {
  value: number;
  min?: number;
  max?: number;
  step?: number | 'any';
  title?: string;
  className?: string;
  onCommit: (val: number) => void;
}

/**
 * Allows natural typing, backspacing, and decimal entry (e.g. "0.47") without
 * snapping back mid-keystroke; clamps and commits cleanly on valid edits, Enter, or blur.
 */
export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  min,
  max,
  step,
  title,
  className,
  onCommit,
}) => {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const clampAndCommit = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed === '-' || trimmed === '.') {
      setDraft(String(value));
      return;
    }
    let n = Number(trimmed);
    if (!Number.isFinite(n)) {
      setDraft(String(value));
      return;
    }
    if (min !== undefined && n < min) n = min;
    if (max !== undefined && n > max) n = max;
    onCommit(n);
    setDraft(String(n));
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      title={title}
      value={draft}
      step={step}
      onFocus={(e) => {
        setFocused(true);
        e.target.select();
      }}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        // Live-apply while typing if it's a clean in-range number (not trailing dot or empty)
        if (next.trim() !== '' && !next.endsWith('.') && !next.endsWith('-')) {
          const n = Number(next);
          if (
            Number.isFinite(n) &&
            (min === undefined || n >= min) &&
            (max === undefined || n <= max)
          ) {
            onCommit(n);
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        clampAndCommit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          clampAndCommit(draft);
          (e.target as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          setDraft(String(value));
          (e.target as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
};
