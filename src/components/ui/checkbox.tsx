import * as React from 'react';
import { Check, Minus } from 'lucide-react';
import { cn } from '@/src/lib/utils';

export interface CheckboxProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> {
  checked: boolean | 'indeterminate';
  onCheckedChange?: (checked: boolean, shiftKey: boolean) => void;
}

const Checkbox = React.forwardRef<HTMLButtonElement, CheckboxProps>(
  ({ className, checked, onCheckedChange, disabled, onClick, ...props }, ref) => {
    const isChecked = checked === true;
    const isIndeterminate = checked === 'indeterminate';

    return (
      <button
        type="button"
        role="checkbox"
        aria-checked={isIndeterminate ? 'mixed' : isChecked}
        disabled={disabled}
        ref={ref}
        onClick={(e) => {
          onClick?.(e);
          if (!disabled) {
            onCheckedChange?.(!isChecked, e.shiftKey);
          }
        }}
        className={cn(
          'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50',
          isChecked || isIndeterminate
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-input bg-card hover:border-primary/60',
          className
        )}
        {...props}
      >
        {isIndeterminate ? (
          <Minus className="h-3 w-3 stroke-[3]" />
        ) : isChecked ? (
          <Check className="h-3 w-3 stroke-[3]" />
        ) : null}
      </button>
    );
  }
);
Checkbox.displayName = 'Checkbox';

export { Checkbox };
