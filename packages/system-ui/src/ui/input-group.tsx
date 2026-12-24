'use client';

import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '../lib/cn';
import { LiquidGlassPaneLayer, useLiquidGlassTheme } from '../lib/liquid-glass-surface';
import { Button } from './button';
import { useControlSize, type ControlSize } from './control-size';
import { Input, InsideInputGroupContext, type InputProps } from './input';
import { Textarea } from './textarea';

const inputGroupVariants = cva(
  'group/input-group relative isolate flex w-full items-center rounded-full border border-input bg-card/80 shadow-soft outline-none transition-[color,box-shadow,border-color] has-[>textarea]:h-auto has-[>textarea]:rounded-3xl',
  {
    variants: {
      size: {
        md: 'h-(--control-height) rounded-full',
        lg: 'h-(--control-height-lg) rounded-full',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  }
);

function InputGroup({
  className,
  size,
  children,
  ...props
}: React.ComponentProps<'div'> & { size?: ControlSize }) {
  const resolvedSize = useControlSize(size);
  const glass = useLiquidGlassTheme();

  return (
    <InsideInputGroupContext.Provider value={true}>
      <div
        data-glass-host={glass.isSolid ? undefined : ''}
        data-slot="input-group"
        data-control-size={resolvedSize}
        role="group"
        className={cn(
          inputGroupVariants({ size: resolvedSize }),
          'has-[>[data-align=inline-start]]:[&>input]:pl-2',
          'has-[>[data-align=inline-end]]:[&>input]:pr-2',
          'has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>[data-align=block-start]]:rounded-3xl has-[>[data-align=block-start]]:[&>input]:pb-3',
          'has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-end]]:rounded-3xl has-[>[data-align=block-end]]:[&>input]:pt-3',
          'focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20 has-[[data-slot=input-group-control]:focus]:border-ring has-[[data-slot=input-group-control]:focus]:ring-2 has-[[data-slot=input-group-control]:focus]:ring-ring/20',
          'has-[[data-slot=input-group-control][aria-invalid=true]]:border-destructive has-[[data-slot=input-group-control][aria-invalid=true]:focus]:border-destructive',
          className
        )}
        {...props}
      >
        <LiquidGlassPaneLayer kind="field" />
        {children}
      </div>
    </InsideInputGroupContext.Provider>
  );
}

const inputGroupAddonVariants = cva(
  "relative z-10 flex h-auto cursor-text select-none items-center justify-center gap-2 py-1.5 text-control font-medium text-muted-foreground group-data-[disabled=true]/input-group:opacity-50 [&>kbd]:rounded-full [&>svg:not([class*='size-'])]:size-4",
  {
    variants: {
      align: {
        'inline-start':
          'order-first pl-3.5 has-[>button]:ml-[-0.45rem] has-[>kbd]:ml-[-0.35rem]',
        'inline-end':
          'order-last pr-3.5 has-[>button]:mr-[-0.4rem] has-[>kbd]:mr-[-0.35rem]',
        'block-start':
          'order-first w-full justify-start px-4 pt-3 [.border-b]:pb-3 group-has-[>input]/input-group:pt-2.5',
        'block-end':
          'order-last w-full justify-start px-4 pb-3 [.border-t]:pt-3 group-has-[>input]/input-group:pb-2.5',
      },
    },
    defaultVariants: {
      align: 'inline-start',
    },
  }
);

function InputGroupAddon({
  className,
  align = 'inline-start',
  onClick,
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof inputGroupAddonVariants>) {
  return (
    <div
      role="group"
      data-slot="input-group-addon"
      data-align={align}
      className={cn(inputGroupAddonVariants({ align }), className)}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || (e.target as HTMLElement).closest('button')) {
          return;
        }
        e.currentTarget.parentElement
          ?.querySelector<HTMLElement>('[data-slot="input-group-control"]')
          ?.focus();
      }}
      {...props}
    />
  );
}

const inputGroupButtonVariants = cva(
  'flex items-center gap-1.5 rounded-full text-control shadow-none',
  {
    variants: {
      size: {
        md: 'h-8 gap-1.5 rounded-full px-3 has-[>svg]:px-2.5 [&>svg:not([class*="size-"])]:size-3.5',
        'icon-md': 'size-8 rounded-full p-0 has-[>svg]:p-0',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  }
);

function InputGroupButton({
  className,
  type = 'button',
  variant = 'ghost',
  size = 'md',
  ...props
}: Omit<React.ComponentProps<typeof Button>, 'size'> &
  VariantProps<typeof inputGroupButtonVariants>) {
  return (
    <Button
      type={type}
      data-size={size}
      variant={variant}
      className={cn(inputGroupButtonVariants({ size }), className)}
      {...props}
    />
  );
}

function InputGroupText({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        "relative z-10 flex items-center gap-2 text-control text-muted-foreground [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none",
        className
      )}
      {...props}
    />
  );
}

function InputGroupInput({ className, ...props }: InputProps) {
  return (
    <Input
      data-slot="input-group-control"
      className={cn(
        'relative z-10 h-full flex-1 rounded-[inherit] border-0 bg-transparent px-3 shadow-none outline-none focus:border-0 focus:ring-0 focus:outline-none focus-visible:border-0 focus-visible:ring-0 focus-visible:outline-none dark:bg-transparent',
        className
      )}
      {...props}
    />
  );
}

function InputGroupTextarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <Textarea
      data-slot="input-group-control"
      className={cn(
        'relative z-10 flex-1 resize-none rounded-[inherit] border-0 bg-transparent px-4 py-3 shadow-none outline-none focus:border-0 focus:ring-0 focus:outline-none focus-visible:border-0 focus-visible:ring-0 focus-visible:outline-none dark:bg-transparent',
        className
      )}
      {...props}
    />
  );
}

export {
  InputGroup,
  inputGroupVariants,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupInput,
  InputGroupTextarea,
};
