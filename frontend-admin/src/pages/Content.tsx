import { useState } from 'react';
import { Database } from 'lucide-react';
import api from '@/lib/api';
import { useAdminData } from '@/context/AdminDataContext';
import SpotsTab, { type AdminSpot } from '@/components/admin/SpotsTab';
import SpotFormModal, { type SpotFormPayload } from '@/components/admin/SpotFormModal';
import PlaceSuggestionsTab from '@/components/admin/PlaceSuggestionsTab';
import ReferralsTab from '@/components/admin/ReferralsTab';
import SearchInsightsTab from '@/components/admin/SearchInsightsTab';
import { Page, PageHeader, RefreshButton, ActionMessage, DataGate, GhostButton } from '@/components/layout/Page';
import ActiveMark from '@/components/ActiveMark';

type Tab = 'spots' | 'suggestions' | 'referrals' | 'search';
const TABS: { id: Tab; label: string }[] = [
  { id: 'spots', label: 'Tourist Spots' },
  { id: 'suggestions', label: 'Place suggestions' },
  { id: 'referrals', label: 'Referrals' },
  { id: 'search', label: 'Search' },
];

/**
 * What travellers read and how they find it: the admin-authored tourist spots, places people
 * suggested, referral codes and what people search for. The spot actions are the old Console
 * page's, unchanged.
 */
export default function Content() {
  const { spots, reload, setActionMsg, seed } = useAdminData();
  const [tab, setTab] = useState<Tab>('spots');
  const [spotForm, setSpotForm] = useState<{ spot: AdminSpot | null } | null>(null);
  // Each row clears only its own entry, so two overlapping row actions cannot re-enable each other.
  const [busyIds, setBusyIds] = useState<string[]>([]);
  const markBusy = (id: string) => setBusyIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  const clearBusy = (id: string) => setBusyIds((prev) => prev.filter((x) => x !== id));

  // Create and edit share one handler; the modal only closes when this resolves, so a failed save
  // keeps the admin's work.
  const submitSpot = async (payload: SpotFormPayload) => {
    const editing = spotForm?.spot;
    const { data } = editing
      ? await api.patch(`/admin/spots/${editing.id}`, payload)
      : await api.post('/admin/spots', payload);
    setActionMsg(
      editing
        ? `Spot "${data.item.title}" saved.`
        : `Spot "${data.item.title}" created${data.item.published ? ' and published' : ' as a draft'}.`
    );
    await reload({ background: true });
  };

  const deleteSpot = async (spot: AdminSpot) => {
    const warning = spot.review_count > 0 ? `\n\nThis will also delete its ${spot.review_count} review(s) and any saves.` : '';
    if (!confirm(`Delete the tourist spot "${spot.title}"?${warning}`)) return;
    markBusy(spot.id);
    try {
      await api.delete(`/admin/spots/${spot.id}`);
      setActionMsg(`Spot "${spot.title}" deleted.`);
      await reload({ background: true });
    } catch (e: any) {
      setActionMsg(e?.response?.data?.detail || 'Failed to delete that spot.');
    } finally {
      clearBusy(spot.id);
    }
  };

  const togglePublished = async (spot: AdminSpot) => {
    markBusy(spot.id);
    try {
      await api.post(`/admin/spots/${spot.id}/publish`, { published: !spot.published });
      setActionMsg(`"${spot.title}" is now ${spot.published ? 'a draft, hidden from visitors' : 'live on the site'}.`);
      await reload({ background: true });
    } catch (e: any) {
      setActionMsg(e?.response?.data?.detail || 'Failed to change that spot’s visibility.');
    } finally {
      clearBusy(spot.id);
    }
  };

  const toggleFeatured = async (spot: AdminSpot) => {
    markBusy(spot.id);
    try {
      // Only `featured` is sent: the backend merges it over the stored extras.
      await api.patch(`/admin/spots/${spot.id}`, { extras: { featured: !spot.featured } });
      setActionMsg(`"${spot.title}" ${spot.featured ? 'removed from' : 'added to'} featured spots.`);
      await reload({ background: true });
    } catch (e: any) {
      setActionMsg(e?.response?.data?.detail || 'Failed to update that spot.');
    } finally {
      clearBusy(spot.id);
    }
  };

  const live = spots.filter((s) => s.published).length;
  return (
    <DataGate>
      <Page testId="content-page">
        <PageHeader
          eyebrow="Engage"
          title="Spots, referrals & search"
          subtitle={`${spots.length} tourist spots · ${live} live · ${spots.length - live} drafts`}
          actions={<>
            <GhostButton onClick={seed} title="Adds back any built-in spots and events that are missing (also ones deleted on purpose)">
              <Database size={14} aria-hidden="true" /> Seed spots &amp; events
            </GhostButton>
            <RefreshButton />
          </>}
        />
        <ActionMessage />

        <div className="relative flex border-b border-[var(--line)] overflow-x-auto whitespace-nowrap" role="tablist" aria-label="Content">
          <ActiveMark dep={tab} />
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
              onClick={() => { setTab(t.id); setActionMsg(''); }}
              className={`px-5 py-3 text-sm transition-colors ${tab === t.id ? 'text-ink' : 'text-ink-soft hover:text-ink'}`}>
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'spots' && (
          <SpotsTab
            spots={spots}
            busyIds={busyIds}
            onCreate={() => { setActionMsg(''); setSpotForm({ spot: null }); }}
            onEdit={(spot) => { setActionMsg(''); setSpotForm({ spot }); }}
            onDelete={deleteSpot}
            onTogglePublished={togglePublished}
            onToggleFeatured={toggleFeatured}
          />
        )}
        {tab === 'suggestions' && <PlaceSuggestionsTab onApproved={() => reload({ background: true })} />}
        {tab === 'referrals' && <ReferralsTab />}
        {tab === 'search' && <SearchInsightsTab />}

        <SpotFormModal open={!!spotForm} spot={spotForm?.spot} onClose={() => setSpotForm(null)} onSubmit={submitSpot} />
      </Page>
    </DataGate>
  );
}
