import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from '@phosphor-icons/react';
import { Button } from '@/components/ag';
import Sheet from '@/components/listing-detail/Sheet';

/**
 * "Sent" confirmation after anything reaches the aangan team (feedback, a reported problem):
 * a sheet with the green tick of the other done screens (.ag-done), so nobody is left wondering
 * whether it went (2026-11-30: people missed the toast, and hosts got no sign at all).
 */
export default function FeedbackSent({ open, onClose, title, body, testid = 'feedback-sent' }: {
  open: boolean;
  onClose: () => void;
  title?: string;
  body?: string;
  testid?: string;
}) {
  const { t } = useTranslation();
  if (!open) return null;
  return (
    <Sheet onClose={onClose} labelledBy={`${testid}-title`} testid={testid} closeTestid={`${testid}-close`}>
      <div className="ag-done" role="status">
        <span className="big" aria-hidden="true"><Check weight="bold" /></span>
        <h2 id={`${testid}-title`} className="!text-[22px] !leading-7 m-0">{title || t('feedbackSent.title', 'Feedback sent')}</h2>
        <p className="ag-lead m-0">{body || t('feedbackSent.body', 'Thank you! The aangan team reads every note.')}</p>
        <Button variant="primary" onClick={onClose} data-autofocus data-testid={`${testid}-done`}>
          {t('feedbackSent.done', 'Done')}
        </Button>
      </div>
    </Sheet>
  );
}
