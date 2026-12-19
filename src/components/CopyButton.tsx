import { useState } from 'react';
import { copyText } from '../lib/download';
import { CheckIcon, CopyIcon } from './Icons';

interface CopyButtonProps {
  text: string;
  label?: string;
  className?: string;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
}

export function CopyButton({
  text,
  label = 'Скопировать',
  className = '',
  disabled = false,
  variant = 'secondary',
}: CopyButtonProps) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const variantClass =
    variant === 'primary'
      ? 'rounded-lg bg-accent px-4 py-2.5 text-sm text-on-accent hover:bg-accent-strong'
      : 'rounded-full border border-line bg-surface px-3 py-1.5 text-xs text-ink hover:border-accent/50 hover:bg-accent-soft/60';

  async function handleClick() {
    const ok = await copyText(text);
    setState(ok ? 'copied' : 'failed');
    window.setTimeout(() => setState('idle'), 2200);
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled}
      className={`inline-flex items-center gap-1.5 font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${variantClass} ${className}`}
    >
      {state === 'copied' ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5" />}
      {state === 'copied' ? 'Скопировано' : state === 'failed' ? 'Не удалось' : label}
    </button>
  );
}
