import React from 'react';
import { useTranslation } from 'react-i18next';
import { SealCheck } from '@phosphor-icons/react';
import { Status } from '@/components/ag';
import { canBeVerified } from '@/lib/verified';

/**
 * Shown to a host whose documents are approved. A homestay, driver or guide reads the same
 * "aangan Verified" travellers see; a café or shop, which never carries that badge, reads
 * "Documents verified".
 */
export default function VerifiedBadge({ type, size = 'sm' }: { type?: string | null; size?: 'sm' | 'md' }) {
  const { t } = useTranslation();
  return (
    <Status tone="ok" title={t('kyc.verifiedTooltip')}>
      <SealCheck size={size === 'md' ? 16 : 14} weight="fill" aria-hidden="true" />{' '}
      {canBeVerified(type) ? t('kyc.aangan_verified', 'aangan Verified') : t('kyc.docs_verified', 'Documents verified')}
    </Status>
  );
}
