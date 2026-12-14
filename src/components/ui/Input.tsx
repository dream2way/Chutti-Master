'use client';

import { useId, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

interface BaseFieldProps {
  label: string;
  hint?: string;
  error?: string;
  requiredMark?: boolean;
}

export function TextField({
  label,
  hint,
  error,
  requiredMark,
  id,
  className = '',
  ...rest
}: BaseFieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = `${inputId}-error`;
  const describedBy = [hintId, error ? errorId : undefined].filter(Boolean).join(' ') || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-xs font-bold text-[var(--text)]">
        {label}
        {requiredMark ? <span aria-hidden="true" className="ml-1 text-[var(--red)]">*</span> : null}
      </label>
      {hint ? (
        <span id={hintId} className="text-xs text-[var(--muted)]">
          {hint}
        </span>
      ) : null}
      <input
        id={inputId}
        aria-describedby={describedBy}
        aria-invalid={error ? 'true' : 'false'}
        className={`cm-input ${error ? 'user-invalid-fallback' : ''} ${className}`}
        {...rest}
      />
      <div
        id={errorId}
        className="cm-field-error"
        data-force-visible={error ? 'true' : undefined}
      >
        <span role="img" aria-label="Error">⚠️</span>{' '}
        {error ?? `Please check ${label.toLowerCase()}.`}
      </div>
    </div>
  );
}

export function SelectField({
  label,
  hint,
  error,
  requiredMark,
  id,
  children,
  className = '',
  ...rest
}: BaseFieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const autoId = useId();
  const selectId = id ?? autoId;
  const hintId = hint ? `${selectId}-hint` : undefined;
  const errorId = `${selectId}-error`;
  const describedBy = [hintId, error ? errorId : undefined].filter(Boolean).join(' ') || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={selectId} className="text-xs font-bold text-[var(--text)]">
        {label}
        {requiredMark ? <span aria-hidden="true" className="ml-1 text-[var(--red)]">*</span> : null}
      </label>
      {hint ? (
        <span id={hintId} className="text-xs text-[var(--muted)]">
          {hint}
        </span>
      ) : null}
      <select
        id={selectId}
        aria-describedby={describedBy}
        aria-invalid={error ? 'true' : 'false'}
        className={`cm-select ${error ? 'user-invalid-fallback' : ''} ${className}`}
        {...rest}
      >
        {children}
      </select>
      {error ? (
        <div id={errorId} className="cm-field-error" data-force-visible="true">
          <span role="img" aria-label="Error">⚠️</span> {error}
        </div>
      ) : null}
    </div>
  );
}

export function TextareaField({
  label,
  hint,
  error,
  requiredMark,
  id,
  className = '',
  ...rest
}: BaseFieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = `${fieldId}-error`;
  const describedBy = [hintId, error ? errorId : undefined].filter(Boolean).join(' ') || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="text-xs font-bold text-[var(--text)]">
        {label}
        {requiredMark ? <span aria-hidden="true" className="ml-1 text-[var(--red)]">*</span> : null}
      </label>
      {hint ? (
        <span id={hintId} className="text-xs text-[var(--muted)]">
          {hint}
        </span>
      ) : null}
      <textarea
        id={fieldId}
        aria-describedby={describedBy}
        aria-invalid={error ? 'true' : 'false'}
        className={`cm-textarea ${error ? 'user-invalid-fallback' : ''} ${className}`}
        {...rest}
      />
      {error ? (
        <div id={errorId} className="cm-field-error" data-force-visible="true">
          <span role="img" aria-label="Error">⚠️</span> {error}
        </div>
      ) : null}
    </div>
  );
}
