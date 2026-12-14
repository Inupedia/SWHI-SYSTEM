import { useState } from 'react';
import { Button, Field, FieldError, FieldLabel, Input } from '@swhi/system-ui';
import { Eye, EyeOff } from '@swhi/system-ui/icons';
import { StatusPill } from '../../components/StatusPill';

export interface ApiKeyFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  canReuseSaved: boolean;
  savedBadgeLabel: string;
  placeholderWhenSaved: string;
  placeholderWhenEmpty: string;
  showLabel: string;
  hideLabel: string;
  disabled?: boolean;
  error?: string;
}

export function ApiKeyField({
  id,
  label,
  value,
  onChange,
  canReuseSaved,
  savedBadgeLabel,
  placeholderWhenSaved,
  placeholderWhenEmpty,
  showLabel,
  hideLabel,
  disabled = false,
  error,
}: ApiKeyFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <Field>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {canReuseSaved && !value.trim() && (
          <StatusPill tone="success">{savedBadgeLabel}</StatusPill>
        )}
      </div>
      <div className="relative flex items-center">
        <Input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          disabled={disabled}
          minLength={8}
          maxLength={512}
          autoComplete="new-password"
          spellCheck={false}
          aria-invalid={Boolean(error) || undefined}
          placeholder={canReuseSaved ? placeholderWhenSaved : placeholderWhenEmpty}
          className="pr-10"
          onChange={(event) => onChange(event.target.value)}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="absolute right-1 text-muted-foreground"
          aria-label={visible ? hideLabel : showLabel}
          aria-pressed={visible}
          disabled={disabled}
          onClick={() => setVisible((prev) => !prev)}
        >
          {visible ? (
            <EyeOff className="size-4" aria-hidden="true" />
          ) : (
            <Eye className="size-4" aria-hidden="true" />
          )}
        </Button>
      </div>
      {error && <FieldError>{error}</FieldError>}
    </Field>
  );
}
