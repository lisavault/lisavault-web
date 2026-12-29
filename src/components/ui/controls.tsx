import type { ReactNode } from 'react'
import * as SwitchPrimitive from '@radix-ui/react-switch'
import * as CheckboxPrimitive from '@radix-ui/react-checkbox'
import * as SliderPrimitive from '@radix-ui/react-slider'
import * as TabsPrimitive from '@radix-ui/react-tabs'
import * as SelectPrimitive from '@radix-ui/react-select'
import { Check, ChevronDown } from 'lucide-react'

import { cn } from '@/lib/utils'

/** Switches, checkboxes, sliders, tabs, selects — on Radix, styled to the system. */

export function Switch({
  checked,
  onCheckedChange,
  disabled,
  label,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  label: string
}) {
  return (
    <SwitchPrimitive.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={label}
      className={cn(
        'relative h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors',
        'data-[state=checked]:bg-brand-solid data-[state=unchecked]:bg-border-strong',
        'disabled:cursor-not-allowed disabled:opacity-50',
      )}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'block size-5 rounded-full bg-white shadow-sm transition-transform',
          'data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0',
        )}
      />
    </SwitchPrimitive.Root>
  )
}

/** A labelled settings row: description on the left, control on the right. */
export function SettingRow({
  title,
  description,
  control,
  className,
}: {
  title: string
  description?: ReactNode
  control: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-start justify-between gap-6 py-3.5', className)}>
      <div className="min-w-0 space-y-0.5">
        <div className="text-body font-medium text-fg">{title}</div>
        {description && (
          <div className="text-secondary leading-relaxed text-muted">{description}</div>
        )}
      </div>
      <div className="shrink-0 pt-0.5">{control}</div>
    </div>
  )
}

export function Checkbox({
  checked,
  onCheckedChange,
  label,
  description,
  disabled,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  label: ReactNode
  description?: ReactNode
  disabled?: boolean
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-3',
        disabled && 'cursor-not-allowed opacity-60',
      )}
    >
      <CheckboxPrimitive.Root
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
        disabled={disabled}
        className={cn(
          'mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-md border transition-colors',
          'data-[state=checked]:border-brand-solid data-[state=checked]:bg-brand-solid',
          'data-[state=unchecked]:border-border-strong data-[state=unchecked]:bg-surface',
        )}
      >
        <CheckboxPrimitive.Indicator>
          <Check className="size-3 text-brand-fg" strokeWidth={3} />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <span className="min-w-0 space-y-0.5">
        <span className="block text-sm text-fg">{label}</span>
        {description && <span className="block text-secondary text-muted">{description}</span>}
      </span>
    </label>
  )
}

export function Slider({
  value,
  onValueChange,
  min,
  max,
  step = 1,
  label,
}: {
  value: number
  onValueChange: (value: number) => void
  min: number
  max: number
  step?: number
  label: string
}) {
  return (
    <SliderPrimitive.Root
      value={[value]}
      onValueChange={([next]) => onValueChange(next)}
      min={min}
      max={max}
      step={step}
      aria-label={label}
      className="relative flex h-5 w-full touch-none items-center select-none"
    >
      <SliderPrimitive.Track className="relative h-1.5 w-full grow rounded-full bg-border">
        <SliderPrimitive.Range className="absolute h-full rounded-full bg-brand" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        className={cn(
          'block size-4 rounded-full border-2 border-brand bg-surface shadow-sm transition-transform',
          // The global :focus-visible outline is squared off and reads badly on a round
          // thumb, so it is replaced by a ring — NOT removed. Killing it outright left the
          // generator's length control with no keyboard focus indicator at all (WCAG 2.4.7).
          'hover:scale-110',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand',
          'focus-visible:ring-offset-2 focus-visible:ring-offset-canvas',
        )}
      />
    </SliderPrimitive.Root>
  )
}

export const Tabs = TabsPrimitive.Root

export function TabsList({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <TabsPrimitive.List
      className={cn(
        'inline-flex items-center gap-1 rounded-xl border border-border bg-raised p-1',
        className,
      )}
    >
      {children}
    </TabsPrimitive.List>
  )
}

export function TabsTrigger({ value, children }: { value: string; children: ReactNode }) {
  return (
    <TabsPrimitive.Trigger
      value={value}
      className={cn(
        'rounded-lg px-3.5 py-1.5 text-secondary font-medium transition-colors',
        'text-muted hover:text-fg',
        'data-[state=active]:bg-surface data-[state=active]:text-fg data-[state=active]:shadow-sm',
      )}
    >
      {children}
    </TabsPrimitive.Trigger>
  )
}

export const TabsContent = TabsPrimitive.Content

export interface SelectOption {
  value: string
  label: string
}

export function Select({
  value,
  onValueChange,
  options,
  label,
  className,
  placeholder = 'Select…',
}: {
  value: string
  onValueChange: (value: string) => void
  options: SelectOption[]
  label: string
  className?: string
  placeholder?: string
}) {
  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange}>
      <SelectPrimitive.Trigger
        aria-label={label}
        className={cn(
          'inline-flex h-10 items-center justify-between gap-2 rounded-xl border border-border',
          'bg-surface px-3.5 text-sm text-fg transition-colors hover:border-border-strong',
          'focus:border-brand focus:outline-none',
          className,
        )}
      >
        <SelectPrimitive.Value placeholder={placeholder} />
        <SelectPrimitive.Icon>
          <ChevronDown className="size-4 text-subtle" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          className={cn(
            'z-50 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl',
            'border border-border bg-surface p-1 shadow-xl shadow-black/25',
          )}
        >
          <SelectPrimitive.Viewport>
            {options.map((option) => (
              <SelectPrimitive.Item
                key={option.value}
                value={option.value}
                className={cn(
                  'flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-2',
                  'text-sm text-fg outline-none select-none',
                  'data-[highlighted]:bg-raised',
                )}
              >
                <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator>
                  <Check className="size-3.5 text-brand" />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  )
}
