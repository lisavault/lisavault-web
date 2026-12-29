import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'

import { cn } from '@/lib/utils'

/**
 * Button.
 *
 * Five variants, and they carry meaning rather than decoration:
 *   primary   the one action this screen is for
 *   secondary a real alternative
 *   ghost     tertiary / toolbar actions
 *   danger    destructive and irreversible
 *   outline   quiet, bordered — used on marketing surfaces
 */

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
type Size = 'sm' | 'md' | 'lg' | 'icon'

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-brand-solid text-brand-fg hover:bg-brand-solid-hover shadow-sm shadow-brand/20 active:scale-[0.985]',
  secondary: 'bg-raised text-fg hover:bg-border border border-border active:scale-[0.985]',
  ghost: 'text-muted hover:text-fg hover:bg-raised',
  danger: 'bg-danger text-white hover:brightness-110 active:scale-[0.985]',
  outline: 'border border-border-strong text-fg hover:bg-raised active:scale-[0.985]',
}

/**
 * Heights are touch targets, not just aesthetics.
 *
 * `md` is the default and now meets the 44px platform minimum (Apple HIG 44pt, Material
 * 48dp). `sm` and `icon` sit below it deliberately — they exist for dense rows where a
 * 44px control would wreck the layout — but they clear WCAG 2.2 AA's 24px floor with room
 * to spare, and they should not be used as a screen's primary action.
 */
const SIZES: Record<Size, string> = {
  sm: 'h-9 px-3 text-secondary gap-1.5 rounded-lg',
  md: 'h-11 px-4 text-secondary gap-2 rounded-xl',
  lg: 'h-12 px-6 text-body gap-2 rounded-xl',
  icon: 'h-10 w-10 rounded-lg',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: ReactNode
  fullWidth?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'primary', size = 'md', loading, icon, fullWidth, children, disabled, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center font-medium whitespace-nowrap',
        'transition-all duration-150 select-none',
        'disabled:pointer-events-none disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        fullWidth && 'w-full',
        className,
      )}
      {...props}
    >
      {loading ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        icon
      )}
      {children}
    </button>
  )
})

/** Square icon-only button. `label` becomes the accessible name — always required. */
export const IconButton = forwardRef<
  HTMLButtonElement,
  Omit<ButtonProps, 'size' | 'children'> & { label: string; children: ReactNode }
>(function IconButton({ label, children, className, variant = 'ghost', ...props }, ref) {
  return (
    <Button
      ref={ref}
      size="icon"
      variant={variant}
      aria-label={label}
      title={label}
      className={className}
      {...props}
    >
      {children}
    </Button>
  )
})
