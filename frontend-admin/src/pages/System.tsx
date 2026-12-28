import { useState } from 'react';
import { Database, ListChecks } from 'lucide-react';
import { useAdminData } from '@/context/AdminDataContext';
import MaintenanceSwitch from '@/components/admin/MaintenanceSwitch';
import AppReleaseCard from '@/components/admin/AppReleaseCard';
import RepeatListingsCard from '@/components/admin/RepeatListingsCard';
import MaintenanceTab from '@/components/admin/MaintenanceTab';
import CleanupPanel from '@/components/admin/CleanupPanel';
import { Page, PageHeader, RefreshButton, ActionMessage, DataGate } from '@/components/layout/Page';

/**
 * Website & App, in parts that all show at once: the site switch and built-in content side
 * by side, the mobile app's release (version, build, what's new), the clean-up checks as a grid (each says whether it ran and what it found, or run all
 * of them at once), and the one destructive action on its own at the bottom.
 */
export default function System() {
  const { seed, reload } = useAdminData();
  const [runAll, setRunAll] = useState(0);
  return (
    <DataGate>
      <Page testId="system-page">
        <PageHeader eyebrow="Operate" title="Website & App" subtitle="Changes here affect everyone using aangan." actions={<RefreshButton />} />
        <ActionMessage />

        <section aria-labelledby="site-h" className="flex flex-col gap-3">
          <h2 id="site-h" className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Website</h2>
          <div className="grid gap-4 grid-cols-1 lg:grid-cols-2 items-stretch">
            <MaintenanceSwitch />
            <div className="rounded-2xl border border-[var(--line)] bg-surface p-6 flex flex-col gap-3">
              <h3 className="font-display font-bold text-lg text-ink">Built-in content</h3>
              <p className="text-sm text-ink-soft leading-relaxed">
                Adds back any curated tourist spots, events and nature entries that are missing, including ones deleted on purpose. No businesses are added.
              </p>
              <button type="button" onClick={seed}
                className="mt-auto w-fit inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-primary text-primary-fg font-bold">
                <Database size={16} aria-hidden="true" /> Seed sample content
              </button>
            </div>
          </div>
        </section>

        <section aria-labelledby="app-h" className="flex flex-col gap-3">
          <h2 id="app-h" className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Mobile app</h2>
          <AppReleaseCard />
        </section>

        <section aria-labelledby="repeat-h" className="flex flex-col gap-3">
          <h2 id="repeat-h" className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Host listings</h2>
          <RepeatListingsCard />
        </section>

        <section aria-labelledby="clean-h" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="clean-h" className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Clean-up checks</h2>
              <p className="text-sm text-ink-soft mt-1">Each check only looks when asked; fixes always ask first. Take a database backup before a big clean-up.</p>
            </div>
            <button type="button" onClick={() => setRunAll((n) => n + 1)} data-testid="system-run-all"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl border border-[var(--line)] bg-surface text-sm font-bold text-ink hover:bg-mist">
              <ListChecks size={15} aria-hidden="true" /> Run all checks
            </button>
          </div>
          <MaintenanceTab runAll={runAll} onChanged={() => reload({ background: true })} />
        </section>

        <section aria-labelledby="danger-h" className="flex flex-col gap-3">
          <h2 id="danger-h" className="text-xs font-semibold uppercase tracking-wider text-flag">Danger zone</h2>
          <CleanupPanel onDone={() => reload({ background: true })} />
        </section>
      </Page>
    </DataGate>
  );
}
