import { useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import { useI18n } from '../i18n';

export function CopyLinkButton({
  path,
  label,
  failed,
}: {
  path: string;
  label: string;
  failed: string;
}) {
  const { t } = useI18n();
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  async function copy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setState('copied');
    } catch {
      setState('failed');
    }
    window.setTimeout(() => setState('idle'), 2500);
  }
  return (
    <button type="button" className="button quiet" onClick={() => void copy()}>
      {state === 'copied' ? <Check size={16} /> : <Share2 size={16} />}
      <span aria-live="polite">
        {state === 'copied' ? t.character.copied : state === 'failed' ? failed : label}
      </span>
    </button>
  );
}
