import React from 'react';
import { useTranslation } from 'react-i18next';

/**
 * One saved detail on a host's page to read (the business profile, a listing): its name, and what
 * was saved ("Not added yet" when nothing was). Goes inside a <dl>.
 */
export default function Detail({ label, value }: { label: string; value?: string }) {
  const { t } = useTranslation();
  return (
    <div className="min-w-0">
      <dt className="ag-small">{label}</dt>
      <dd className={`m-0 whitespace-pre-line break-words text-base ${value ? 'text-[var(--ink-strong)]' : 'text-[var(--ink-muted)]'}`}>{value || t('hostProfile.not_added')}</dd>
    </div>
  );
}
