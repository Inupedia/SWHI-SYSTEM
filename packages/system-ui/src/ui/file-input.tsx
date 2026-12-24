'use client';

import * as React from 'react';
import { useRef } from 'react';

import { cn } from '../lib/cn';
import { Button } from './button';
import { Input, type InputProps } from './input';

const fileInputClass =
  'h-auto min-h-(--control-height) cursor-pointer rounded-full py-1.5 text-control file:mr-3 file:rounded-full file:border-0 file:bg-muted file:px-3.5 file:py-1 file:text-control file:font-medium file:text-foreground hover:file:bg-accent disabled:cursor-not-allowed';

export const FileInput = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, ...props }, ref) => (
    <Input ref={ref} type="file" className={cn(fileInputClass, className)} {...props} />
  )
);
FileInput.displayName = 'FileInput';

export function FileButton({
  children,
  onSelect,
  accept,
  multiple = false,
  disabled = false,
  className,
  size,
  variant = 'outline',
  id,
}: {
  children: React.ReactNode;
  onSelect: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  className?: string;
  size?: React.ComponentProps<typeof Button>['size'];
  variant?: React.ComponentProps<typeof Button>['variant'];
  id?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={disabled}
        className={className}
        id={id}
        onClick={() => inputRef.current?.click()}
      >
        {children}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (files.length) onSelect(files);
        }}
      />
    </>
  );
}
