import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Calendar, Clock, Loader2 } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'md' | 'sm';
  loading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}) => {
  const sizeCls =
    size === 'sm' ? 'min-h-[40px] px-3.5 text-sm' : 'min-h-[44px] px-5 text-sm';

  const variantCls: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-[#205236] text-white shadow-2xs hover:bg-[#173D28] disabled:bg-[#E3DFD3] disabled:text-[#525E54] disabled:shadow-none',
    secondary:
      'bg-[#EBF3EA] text-[#205236] hover:bg-[#DFECE0] border border-[#C6D9C3] disabled:opacity-60',
    outline:
      'bg-white text-[#1D2820] border border-[#CFC9BC] hover:bg-[#F4F2EC] hover:border-[#B8B1A2] disabled:opacity-60',
    danger:
      'bg-[#B42318] text-white shadow-2xs hover:bg-[#911B12] disabled:bg-[#FECDCA] disabled:text-[#7A271A] disabled:shadow-none',
    ghost:
      'bg-transparent text-[#1D2820] hover:bg-[#EBF3EA] hover:text-[#205236] disabled:opacity-60',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-[10px] font-semibold transition-all duration-150 active:scale-[0.99] disabled:active:scale-100 cursor-pointer disabled:cursor-not-allowed ${sizeCls} ${variantCls[variant]} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
};

interface FieldWrapperProps {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  helper?: string;
  children: React.ReactNode;
}

export const FieldWrapper: React.FC<FieldWrapperProps> = ({
  id,
  label,
  required,
  error,
  helper,
  children,
}) => (
  <div className="flex flex-col gap-1.5">
    <label
      htmlFor={id}
      className="text-[13px] font-semibold leading-snug tracking-[-0.005em] text-[#1D2820]"
    >
      {label}
      {required && (
        <span className="ml-1 text-[#B42318]" aria-hidden="true">
          *
        </span>
      )}
    </label>
    {children}
    {error ? (
      <p id={`${id}-error`} role="alert" className="text-xs leading-relaxed font-medium text-[#B42318]">
        {error}
      </p>
    ) : helper ? (
      <p id={`${id}-helper`} className="text-xs leading-relaxed text-[#525E54]">
        {helper}
      </p>
    ) : null}
  </div>
);

function getDescribedBy(id: string, error?: string, helper?: string): string | undefined {
  if (error) return `${id}-error`;
  if (helper) return `${id}-helper`;
  return undefined;
}

const baseFieldCls =
  'w-full rounded-[10px] border bg-white text-sm text-[#1D2820] placeholder:text-[#788279] transition-all duration-150 focus:outline-none focus:ring-2 disabled:bg-[#F4F2EC] disabled:text-[#525E54]';

const fieldStateCls = (error?: string) =>
  error
    ? 'border-[#B42318] focus:border-[#B42318] focus:ring-[#B42318]/15'
    : 'border-[#CFC9BC] hover:border-[#B8B1A2] focus:border-[#205236] focus:ring-[#205236]/15';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  error?: string;
  helper?: string;
  rightAdornment?: React.ReactNode;
}

export const Input: React.FC<InputProps> = ({
  id,
  label,
  required,
  error,
  helper,
  rightAdornment,
  className = '',
  ...rest
}) => (
  <FieldWrapper
    id={id}
    label={label}
    required={required}
    error={error}
    helper={helper}
  >
    <div className="relative">
      <input
        id={id}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={getDescribedBy(id, error, helper)}
        className={`min-h-[44px] px-3.5 py-2.5 ${baseFieldCls} ${fieldStateCls(error)} ${
          rightAdornment ? 'pr-11' : ''
        } ${className}`}
        {...rest}
      />
      {rightAdornment && (
        <div className="absolute inset-y-0 right-2 flex items-center">
          {rightAdornment}
        </div>
      )}
    </div>
  </FieldWrapper>
);

interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  id: string;
  label: string;
  error?: string;
  helper?: string;
}

export const Textarea: React.FC<TextareaProps> = ({
  id,
  label,
  required,
  error,
  helper,
  className = '',
  ...rest
}) => (
  <FieldWrapper
    id={id}
    label={label}
    required={required}
    error={error}
    helper={helper}
  >
    <textarea
      id={id}
      required={required}
      aria-invalid={Boolean(error)}
      aria-describedby={getDescribedBy(id, error, helper)}
      className={`px-3.5 py-2.5 ${baseFieldCls} ${fieldStateCls(error)} ${className}`}
      {...rest}
    />
  </FieldWrapper>
);

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  id: string;
  label: string;
  error?: string;
  helper?: string;
}

export const Select: React.FC<SelectProps> = ({
  id,
  label,
  required,
  error,
  helper,
  className = '',
  children,
  ...rest
}) => (
  <FieldWrapper
    id={id}
    label={label}
    required={required}
    error={error}
    helper={helper}
  >
    <select
      id={id}
      required={required}
      aria-invalid={Boolean(error)}
      aria-describedby={getDescribedBy(id, error, helper)}
      className={`min-h-[44px] px-3.5 py-2.5 ${baseFieldCls} ${fieldStateCls(error)} ${className}`}
      {...rest}
    >
      {children}
    </select>
  </FieldWrapper>
);

interface DatePickerProps extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  error?: string;
  helper?: string;
}

export const DatePicker: React.FC<DatePickerProps> = ({
  id,
  label,
  required,
  error,
  helper,
  className = '',
  ...rest
}) => (
  <FieldWrapper
    id={id}
    label={label}
    required={required}
    error={error}
    helper={helper}
  >
    <div className="relative">
      <Calendar
        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#55645A]"
        aria-hidden="true"
      />
      <input
        id={id}
        type="date"
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={getDescribedBy(id, error, helper)}
        className={`min-h-[44px] pl-10 pr-3.5 py-2.5 ${baseFieldCls} ${fieldStateCls(error)} ${className}`}
        {...rest}
      />
    </div>
  </FieldWrapper>
);

const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

interface TimePickerProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  id: string;
  label: string;
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  error?: string;
  helper?: string;
}

export const TimePicker: React.FC<TimePickerProps> = ({
  id,
  label,
  value = '12:00',
  onChange,
  required,
  disabled,
  error,
  helper,
  className = '',
}) => {
  const [rawHour = '12', rawMinute = '00'] = value.split(':');
  const hour = HOURS_24.includes(rawHour) ? rawHour : '12';
  const minute = MINUTES_60.includes(rawMinute) ? rawMinute : '00';
  const describedBy = getDescribedBy(id, error, helper);

  const emitChange = (nextHour: string, nextMinute: string) => {
    if (!onChange) return;
    const nextValue = `${nextHour}:${nextMinute}`;
    onChange({
      target: { value: nextValue },
      currentTarget: { value: nextValue },
    } as React.ChangeEvent<HTMLInputElement>);
  };

  return (
    <FieldWrapper
      id={id}
      label={label}
      required={required}
      error={error}
      helper={helper}
    >
      <div
        className={`relative flex min-h-[44px] items-center pl-10 pr-3.5 ${baseFieldCls} ${
          error
            ? 'border-[#B42318] focus-within:border-[#B42318] focus-within:ring-2 focus-within:ring-[#B42318]/15'
            : 'border-[#CFC9BC] hover:border-[#B8B1A2] focus-within:border-[#205236] focus-within:ring-2 focus-within:ring-[#205236]/15'
        } ${disabled ? 'bg-[#F4F2EC] text-[#525E54]' : ''} ${className}`}
      >
        <Clock
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#55645A]"
          aria-hidden="true"
        />
        <select
          id={id}
          aria-label={`${label} (Jam)`}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          disabled={disabled}
          value={hour}
          onChange={(e) => emitChange(e.target.value, minute)}
          className="cursor-pointer bg-transparent py-2 text-sm font-medium text-[#1D2820] tabular-nums focus:outline-none disabled:cursor-not-allowed"
        >
          {HOURS_24.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <span className="mx-1.5 font-semibold text-[#525E54]" aria-hidden="true">
          :
        </span>
        <select
          aria-label={`${label} (Menit)`}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          disabled={disabled}
          value={minute}
          onChange={(e) => emitChange(hour, e.target.value)}
          className="cursor-pointer bg-transparent py-2 text-sm font-medium text-[#1D2820] tabular-nums focus:outline-none disabled:cursor-not-allowed"
        >
          {MINUTES_60.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <span className="ml-auto text-xs font-medium text-[#525E54]">
          24 jam
        </span>
      </div>
    </FieldWrapper>
  );
};

interface BackButtonProps {
  fallbackTo?: string;
  label?: string;
  className?: string;
}

/**
 * Navigasi kembali 1 langkah ke halaman sebelumnya, dengan fallback aman
 * bila halaman dibuka langsung di tab baru (tanpa riwayat router).
 */
export const BackButton: React.FC<BackButtonProps> = ({
  fallbackTo = '/paket',
  label = 'Kembali',
  className = '',
}) => {
  const navigate = useNavigate();

  const handleBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof idx === 'number' && idx > 0) {
      navigate(-1);
    } else {
      navigate(fallbackTo);
    }
  };

  return (
    <button
      type="button"
      onClick={handleBack}
      className={`inline-flex items-center gap-2 text-sm font-semibold text-[#205236] transition-colors hover:text-[#173D28] hover:underline cursor-pointer ${className}`}
    >
      <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
};
