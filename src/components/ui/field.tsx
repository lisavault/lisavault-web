import {
  Children,
  cloneElement,
  forwardRef,
  isValidElement,
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react'
import { AlertCircle, Eye, EyeOff } from 'lucide-react'

import { cn } from '@/lib/utils'
import { IconButton } from './button'

/** Form field primitives: label + control + hint/error, wired up for screen readers. */

interface FieldWrapperProps {
  label?: string
  hint?: ReactNode
  error?: string | null
  required?: boolean
  htmlFor?: string
  children: ReactNode
  className?: string
  /** Rendered on the label row, right-aligned — e.g. a "Forgot?" link. */
  action?: ReactNode
}

export function Field({
  label,
  hint,
  error,
  required,
  htmlFor,
  children,
  className,
  action,
}: FieldWrapperProps) {
  /**
   * Accessibility (audit 2026-12-28): most call sites passed no `htmlFor`, so a screen reader
   * heard "edit text, blank" — on card, identity (PAN, Aadhaar…) and custom fields. The field
   * now links its label to its single control automatically, and ties the hint or error to it
   * with aria-describedby, so "That doesn't look like a valid key" is actually read out.
   */
  const autoId = useId()
  const control = Children.count(children) === 1 && isValidElement(children)
    ? (children as ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>)
    : null
  const controlId = htmlFor ?? control?.props.id ?? (control ? `${autoId}-control` : undefined)
  const messageId = error || hint ? `${autoId}-message` : undefined
  const body = control
    ? cloneElement(control, {
      id: controlId,
      'aria-describedby': [control.props['aria-describedby'], messageId].filter(Boolean).join(' ') || undefined,
      'aria-invalid': error ? true : control.props['aria-invalid'],
    })
    : children

  return (
    <div className={cn('space-y-1.5', className)}>
      {(label || action) && (
        <div className="flex items-baseline justify-between gap-3">
          {label && (
            <label htmlFor={controlId} className="text-secondary font-medium text-fg">
              {label}
              {required && <span className="ml-0.5 text-danger">*</span>}
            </label>
          )}
          {action}
        </div>
      )}
      {body}
      {error ? (
        <p id={messageId} className="flex items-start gap-1.5 text-secondary text-danger">
          <AlertCircle className="mt-px size-3.5 shrink-0" aria-hidden />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p id={messageId} className="text-secondary leading-relaxed text-subtle">{hint}</p>
      ) : null}
    </div>
  )
}

const controlStyles =
  'w-full rounded-xl border bg-surface px-3.5 text-sm text-fg transition-colors ' +
  'placeholder:text-subtle focus:border-brand focus:outline-none ' +
  'disabled:cursor-not-allowed disabled:opacity-60'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean
  /** Leading icon, inset in the control. */
  icon?: ReactNode
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, invalid, icon, ...props },
  ref,
) {
  return (
    <div className="relative">
      {icon && (
        <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-subtle">
          {icon}
        </span>
      )}
      <input
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          controlStyles,
          'h-11',
          icon && 'pl-10',
          invalid ? 'border-danger' : 'border-border',
          className,
        )}
        {...props}
      />
    </div>
  )
})

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return (
      <textarea
        ref={ref}
        className={cn(controlStyles, 'min-h-24 resize-y border-border py-2.5 leading-relaxed', className)}
        {...props}
      />
    )
  },
)

/**
 * Password input with a reveal toggle.
 *
 * Monospace when revealed, because the moment anyone reads a password character by
 * character they need to tell O from 0.
 */
export const PasswordInput = forwardRef<HTMLInputElement, InputProps & { revealLabel?: string }>(
  function PasswordInput({ className, revealLabel = 'password', invalid, ...props }, ref) {
    const [visible, setVisible] = useState(false)
    const id = useId()

    return (
      <div className="relative">
        <input
          ref={ref}
          id={props.id ?? id}
          type={visible ? 'text' : 'password'}
          aria-invalid={invalid || undefined}
          className={cn(
            controlStyles,
            'h-11 pr-11',
            visible && 'font-mono tracking-tight',
            invalid ? 'border-danger' : 'border-border',
            className,
          )}
          {...props}
        />
        <div className="absolute top-1/2 right-1.5 -translate-y-1/2">
          <IconButton
            type="button"
            label={visible ? `Hide ${revealLabel}` : `Show ${revealLabel}`}
            onClick={() => setVisible((v) => !v)}
          >
            {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </IconButton>
        </div>
      </div>
    )
  },
)

/**
 * The one-time-code input used for emailed verification codes.
 * Six wide, centred, monospace boxes — the shape people expect, and it makes a
 * mistyped digit obvious.
 */
export function CodeInput({
  value,
  onChange,
  length = 6,
  autoFocus,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  length?: number
  autoFocus?: boolean
  disabled?: boolean
}) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, length))}
      inputMode="numeric"
      autoComplete="one-time-code"
      autoFocus={autoFocus}
      disabled={disabled}
      maxLength={length}
      aria-label={`${length}-digit verification code`}
      className={cn(
        'h-14 w-full rounded-xl border border-border bg-surface text-center',
        'font-mono text-2xl tracking-[0.5em] text-fg',
        'focus:border-brand focus:outline-none disabled:opacity-60',
      )}
    />
  )
}
