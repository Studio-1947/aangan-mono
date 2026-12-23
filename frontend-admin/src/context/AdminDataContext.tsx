import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import type { AdminSpot } from '@/components/admin/SpotsTab';

/**
 * Everything the console's sections share: the figures and lists the old single Console page
 * loaded, and the row actions it handled. Loaded once after sign-in and refetched in the
 * background after any change, so moving between sections never waits on the network again and
 * never loses what the admin had typed into a filter.
 */
export type HostsWaiting = { hosts: any[]; counts: Record<string, number> };

type AdminData = {
  stats: Record<string, any> | null;
  users: any[];
  listings: any[];
  spots: AdminSpot[];
  bookings: any[];
  payments: any[];
  hostsWaiting: HostsWaiting | null;
  loading: boolean;
  error: string;
  /** Lists that failed on the last load while the rest arrived. */
  partial: string[];
  /** When the lists were last fetched. */
  loadedAt: Date | null;
  reload: (opts?: { background?: boolean }) => Promise<void>;
  /** One line of feedback after an action, shown at the top of the current section. */
  actionMsg: string;
  setActionMsg: (m: string) => void;
  seed: () => Promise<void>;
  deleteUser: (userId: string, name: string) => Promise<void>;
  deleteListing: (listingId: string, title: string) => Promise<void>;
  toggleProviderStatus: (providerId: string, currentStatus: string) => Promise<void>;
};

const Ctx = createContext<AdminData | null>(null);

export function AdminDataProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [stats, setStats] = useState<Record<string, any> | null>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [listings, setListings] = useState<any[]>([]);
  const [spots, setSpots] = useState<AdminSpot[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [hostsWaiting, setHostsWaiting] = useState<HostsWaiting | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [actionMsg, setActionMsg] = useState('');
  const [partial, setPartial] = useState<string[]>([]);

  // `background` refetches without the full loading state, for the same reason the old Console
  // page had it: a blocking reload unmounts the section and clears the admin's filters.
  const reload = useCallback(async ({ background = false }: { background?: boolean } = {}) => {
    if (!background) setLoading(true);
    setError('');
    setPartial([]);
    // Each list loads on its own: one slow or failing endpoint keeps its last rows and is named
    // in a notice, instead of blanking the whole console.
    const parts: [string, string, (d: any) => void][] = [
      ['stats', '/admin/stats', (d) => setStats(d)],
      ['users', '/admin/users', (d) => setUsers(d.items || [])],
      ['listings', '/admin/listings', (d) => setListings(d.items || [])],
      ['spots', '/admin/spots', (d) => setSpots(d.items || [])],
      ['bookings', '/admin/bookings', (d) => setBookings(d.items || [])],
      ['payments', '/admin/payments', (d) => setPayments(d.items || [])],
    ];
    const results = await Promise.allSettled(parts.map(([, url]) => api.get(url)));
    const failed: string[] = [];
    let denied = false;
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') parts[i][2](r.value.data);
      else {
        failed.push(parts[i][0]);
        const s = (r.reason as any)?.response?.status;
        if (s === 401 || s === 403) denied = true;
      }
    });
    if (denied) setError('Admin authorization required');
    else if (failed.length === parts.length) setError('Failed to load admin data');
    else setPartial(failed);
    if (failed.length < parts.length) setLoadedAt(new Date());
    if (!background) setLoading(false);
    // The verification queue is separate: a slow or failing host check must not hold up the
    // figures, so it loads on its own and the sections that need it say when it is missing.
    api.get('/admin/hosts/waiting')
      .then(({ data }) => setHostsWaiting({ hosts: data.hosts || [], counts: data.counts || {} }))
      .catch(() => setHostsWaiting(null));
  }, []);

  useEffect(() => {
    if (user?.role === 'admin') { reload(); return; }
    // Signed out: drop the last admin's data so the next account never sees it.
    setStats(null); setUsers([]); setListings([]); setSpots([]); setBookings([]); setPayments([]);
    setHostsWaiting(null); setLoadedAt(null); setError(''); setPartial([]); setActionMsg(''); setLoading(true);
  }, [user, reload]);

  const seed = useCallback(async () => {
    if (!confirm('Add the curated tourist spots, events and nature entries that are missing? No businesses are added.')) return;
    setActionMsg('Seeding...');
    try {
      const { data } = await api.post('/admin/seed');
      setActionMsg(`Added ${data.seeded} spots, events and nature entries.`);
      reload({ background: true });
    } catch {
      setActionMsg('Failed to seed listings.');
    }
  }, [reload]);

  const deleteUser = useCallback(async (userId: string, name: string) => {
    if (!confirm(`Are you sure you want to delete user "${name}"? This action is permanent.`)) return;
    try {
      await api.delete(`/admin/users/${userId}`);
      setActionMsg(`User "${name}" deleted successfully.`);
      reload({ background: true });
    } catch (e: any) {
      setActionMsg(e?.response?.data?.detail || 'Failed to delete user.');
    }
  }, [reload]);

  const deleteListing = useCallback(async (listingId: string, title: string) => {
    if (!confirm(`Are you sure you want to delete listing "${title}"?`)) return;
    try {
      await api.delete(`/admin/listings/${listingId}`);
      setActionMsg(`Listing "${title}" deleted successfully.`);
      reload({ background: true });
    } catch {
      setActionMsg('Failed to delete listing.');
    }
  }, [reload]);

  const toggleProviderStatus = useCallback(async (providerId: string, currentStatus: string) => {
    const nextStatus = currentStatus === 'active' ? 'suspended' : 'active';
    if (!confirm(`Are you sure you want to change provider status to "${nextStatus}"?`)) return;
    try {
      await api.put(`/admin/providers/${providerId}/status`, { status: nextStatus });
      setActionMsg(`Provider status updated to "${nextStatus}".`);
      reload({ background: true });
    } catch {
      setActionMsg('Failed to update provider status.');
    }
  }, [reload]);

  const value = useMemo<AdminData>(() => ({
    stats, users, listings, spots, bookings, payments, hostsWaiting, loading, error, partial, loadedAt,
    reload, actionMsg, setActionMsg, seed, deleteUser, deleteListing, toggleProviderStatus,
  }), [stats, users, listings, spots, bookings, payments, hostsWaiting, loading, error, partial, loadedAt,
    reload, actionMsg, seed, deleteUser, deleteListing, toggleProviderStatus]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAdminData(): AdminData {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAdminData must be used inside AdminDataProvider');
  return v;
}
