import * as React from 'react';
import { cn } from '../lib/cn.js';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => (
  <input
    type={type}
    className={cn(
      'flex h-9 w-full rounded-[10px] border border-input bg-card px-3 py-1.5 text-[13px] text-foreground shadow-none transition-[border-color,box-shadow,background-color] placeholder:text-muted-foreground hover:border-muted-foreground/45 focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/15 disabled:cursor-not-allowed disabled:opacity-50',
      className
    )}
    ref={ref}
    {...props}
  />
));
Input.displayName = 'Input';
