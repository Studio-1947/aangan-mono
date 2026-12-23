/** The not-live-yet queue: what each step means, and the WhatsApp nudge for it. */
export interface WaitingHost {
  provider_id: string;
  business_name: string;
  business_type: string;
  owner_name: string | null;
  phone: string | null;
  plan_status: string;
  kyc_status: string;
  created_at: string;
  next_step: string;
  /** Mandatory profile items still missing (lib/hostProfile.ts missingMandatory). */
  profile_missing: ({ key: string; label: string } | string)[];
  documents: { doc_type: string; label: string; required: boolean; state: string }[];
  profile_left: { key: string; label: string }[];
  /** Each listing and its own yearly membership (backend lib/listingPlan.ts listingPlanShape). */
  listings?: { id: string; title: string; type: string; plan: ListingPlan }[];
}

type ListingPlan =
  | { needed: false; free: boolean }
  | { needed: true; member: boolean; lapsed: boolean; on_free_start: boolean; grace: { used: number; limit: number; paused: boolean } | null; expires_at: string | null; member_no: string | null };

/** One listing's membership in a few words, and how loud to show it. */
export function planChip(plan: ListingPlan): { text: string; cls: string } {
  if (plan.needed === false) return { text: (plan as { free: boolean }).free ? 'Free (shop)' : 'No plan', cls: 'bg-mist text-ink-soft' };
  const p = plan as Extract<ListingPlan, { needed: true }>;
  const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  if (p.member) return { text: `Member ${p.member_no || ''} · until ${date(p.expires_at)}`.replace('  ', ' '), cls: 'bg-pine/10 text-pine' };
  if (p.lapsed) return { text: `Lapsed ${date(p.expires_at)}`, cls: 'bg-flag/10 text-flag' };
  if (p.grace) return { text: p.grace.paused ? `Free start used up (${p.grace.limit}/${p.grace.limit}) · pay due` : `Free start · ${p.grace.used}/${p.grace.limit} bookings`, cls: p.grace.paused ? 'bg-flag/10 text-flag' : 'bg-gold/15 text-gold-dark' };
  return { text: 'Not paid', cls: 'bg-gold/15 text-gold-dark' };
}

/** Each step: what it means, whose turn it is, and the nudge to send the host. */
export const STEPS: Record<string, { label: string; team: boolean; cls: string; nudge?: string }> = {
  review_documents: { label: 'Your turn: review documents', team: true, cls: 'bg-pine/10 text-pine' },
  pay_plan: { label: 'Plan not paid', team: false, cls: 'bg-gold/15 text-gold-dark', nudge: 'your aangan host plan is not paid yet. Open your dashboard on aanganerp.in to activate it.' },
  finish_profile: { label: 'Profile incomplete', team: false, cls: 'bg-gold/15 text-gold-dark', nudge: 'a few profile items are still missing on aangan, so you cannot send your documents yet:' },
  upload_documents: { label: 'Documents not sent', team: false, cls: 'bg-gold/15 text-gold-dark', nudge: 'please upload these documents on your aangan dashboard so we can verify you:' },
  fix_rejected: { label: 'Re-upload a rejected document', team: false, cls: 'bg-flag/10 text-flag', nudge: 'one of your documents needs to be uploaded again on aangan:' },
  verify_location: { label: 'Location check not done', team: false, cls: 'bg-gold/15 text-gold-dark', nudge: 'please confirm your location on your aangan dashboard (Documents tab). It is the last step before you go live.' },
};

/** What is still missing for this host, in words, for the row and the WhatsApp nudge. */
export function missingItems(h: WaitingHost): string[] {
  if (h.next_step === 'finish_profile') {
    return h.profile_missing.length
      ? h.profile_missing.map((m) => (typeof m === 'string' ? m : m.label))
      : h.profile_left.map((p) => p.label);
  }
  if (h.next_step === 'upload_documents') return h.documents.filter((d) => d.required && d.state === 'missing').map((d) => d.label);
  if (h.next_step === 'fix_rejected') return h.documents.filter((d) => d.required && d.state === 'rejected').map((d) => d.label);
  if (h.next_step === 'review_documents') return h.documents.filter((d) => d.state === 'in_review').map((d) => d.label);
  return [];
}

export function waLink(h: WaitingHost): string | null {
  const step = STEPS[h.next_step];
  if (!h.phone || !step?.nudge) return null;
  const items = missingItems(h);
  const text = `Hi ${h.owner_name || h.business_name}, this is the aangan team. For ${h.business_name}, ${step.nudge}${items.length ? '\n- ' + items.join('\n- ') : ''}\nReply here if you need help.`;
  return `https://wa.me/${h.phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

