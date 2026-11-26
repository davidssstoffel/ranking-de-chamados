import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cx } from "./styles";

const CONTROL =
  "block w-full rounded-xl border bg-bg px-3 text-base text-fg placeholder:text-muted/70 focus:border-accent focus:outline-none";

export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1 block text-sm font-medium text-muted">
        {label}
        {required && <span className="text-alert-15"> *</span>}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-sm text-alert-15" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-sm text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function TextInput({ invalid, className, ...rest }, ref) {
    return (
      <input
        ref={ref}
        className={cx(CONTROL, "h-11", invalid ? "border-alert-15" : "border-border", className)}
        {...rest}
      />
    );
  },
);

export function Select({
  invalid,
  className,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select className={cx(CONTROL, "h-11", invalid ? "border-alert-15" : "border-border", className)} {...rest}>
      {children}
    </select>
  );
}

export function TextArea({
  invalid,
  className,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return (
    <textarea
      className={cx(CONTROL, "min-h-[5rem] py-2", invalid ? "border-alert-15" : "border-border", className)}
      {...rest}
    />
  );
}

/** Interruptor liga/desliga acessível (checkbox estilizado). */
export function Toggle({
  checked,
  onChange,
  label,
  description,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  description?: string;
  ariaLabel?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start py-1">
      <input
        type="checkbox"
        className="sr-only"
        checked={checked}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        className={cx(
          "relative mt-0.5 h-7 w-12 flex-none rounded-full transition-colors",
          checked ? "bg-accent" : "bg-border",
        )}
        aria-hidden
      >
        <span
          className={cx(
            "absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-6" : "translate-x-1",
          )}
        />
      </span>
      {(label || description) && (
        <span className="ml-3">
          {label && <span className="block text-base font-medium">{label}</span>}
          {description && <span className="block text-sm text-muted">{description}</span>}
        </span>
      )}
    </label>
  );
}
