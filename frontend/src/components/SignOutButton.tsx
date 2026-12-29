import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SignOut, Trash } from '@phosphor-icons/react';
import { useAuth } from '@/context/AuthContext';
import { Button, ButtonLink } from '@/components/ag';

/**
 * Log out and Delete account, at the foot of the profile pages (traveller Profile and the
 * business profile). The header has no profile menu, so this is the way out at every width.
 * Two small, quiet buttons side by side, so they don't compete with the page's Save.
 * Each is as wide as its label needs; they stack when both do not fit.
 */
export default function SignOutButton({ className }: { className?: string }) {
  const { t } = useTranslation();
  const { logout } = useAuth();
  const nav = useNavigate();
  return (
    <div className={`flex flex-wrap gap-2 [&>*]:grow ${className || ''}`}>
      <Button size="sm" center icon={<SignOut />} onClick={() => { logout(); nav('/'); }} data-testid="account-sign-out">
        {t('nav.logout')}
      </Button>
      {/* The Terms (§11) and Contact (§7) say an account can be deleted from the dashboard: this is where. */}
      <ButtonLink to="/delete-account" size="sm" center icon={<Trash />} data-testid="account-delete">
        {t('nav.delete_account')}
      </ButtonLink>
    </div>
  );
}
