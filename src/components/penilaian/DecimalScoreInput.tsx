import React, { useState, useEffect } from 'react';

interface DecimalScoreInputProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  maxDecimals?: number;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  resetKey?: string;
}

const parseScore = (raw: string): number => {
  const normalized = raw.replace(/,/g, '.').trim();
  if (!normalized || normalized === '.') return 0;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const DecimalScoreInput: React.FC<DecimalScoreInputProps> = ({
  value,
  onChange,
  min = 0,
  max = 100,
  maxDecimals = 2,
  placeholder = 'Skor 0 - 100 (contoh: 94.5 atau 94,5)',
  className = '',
  disabled = false,
  resetKey,
}) => {
  const formatExternalValue = (num: number): string => {
    if (!Number.isFinite(num) || num === 0) return '';
    return String(num);
  };

  const [text, setText] = useState<string>(() => formatExternalValue(value));

  useEffect(() => {
    setText(formatExternalValue(value));
  }, [resetKey]);

  useEffect(() => {
    const parsedLocal = parseScore(text);
    if (Math.abs(parsedLocal - value) > 1e-9) {
      setText(formatExternalValue(value));
    }
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Izinkan tanda koma (,) maupun titik (.) sebagai pemisah desimal
    let next = e.target.value.replace(/,/g, '.').replace(/[^\d.]/g, '');

    // Hanya izinkan satu pemisah desimal
    const firstDotIdx = next.indexOf('.');
    if (firstDotIdx !== -1) {
      next =
        next.slice(0, firstDotIdx + 1) +
        next.slice(firstDotIdx + 1).replace(/\./g, '');
    }

    // Batasi jumlah angka di belakang koma
    if (firstDotIdx !== -1) {
      const [intPart, decPart] = next.split('.');
      next = `${intPart}.${decPart.slice(0, maxDecimals)}`;
    }

    if (next === '') {
      setText('');
      onChange(min);
      return;
    }

    const numericVal = parseScore(next);
    if (numericVal > max) {
      const clampedStr = String(max);
      setText(clampedStr);
      onChange(max);
      return;
    }

    setText(next);
    onChange(Math.max(min, numericVal));
  };

  const handleBlur = () => {
    if (!text || text === '.') {
      setText('');
      onChange(min);
      return;
    }
    const clamped = Math.min(max, Math.max(min, parseScore(text)));
    const factor = Math.pow(10, maxDecimals);
    const rounded = Math.round(clamped * factor) / factor;
    setText(rounded === 0 ? '' : String(rounded));
    onChange(rounded);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      value={text}
      onChange={handleChange}
      onBlur={handleBlur}
      placeholder={placeholder}
      disabled={disabled}
      className={className}
    />
  );
};
