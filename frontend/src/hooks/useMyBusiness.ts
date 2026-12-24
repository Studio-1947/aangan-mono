import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';

/**
 * The signed-in host's business and its listings, for the business profile and its form. Someone
 * signed out goes to log in (and back to `path`); an account with no business goes to set one up.
 */
export function useMyBusiness(path: string) {
  const nav = useNavigate();
  const { user, loading: authLoading, provider, refreshProvider } = useAuth();

  const [myListings, setMyListings] = useState<any[] | null>(null);
  const loadListings = useCallback((): Promise<any[]> => api.get('/bookings/provider')
    .then((r) => { const ls = r.data.listings || []; setMyListings(ls); return ls; })
    .catch(() => { setMyListings([]); return []; }), []);
  useEffect(() => { loadListings(); }, [loadListings]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { nav(`/login?next=${path}`); return; }
    if (user.role !== 'provider') { nav('/provider/onboard'); }
  }, [authLoading, user, nav, path]);

  // Signing in from "List your business" makes the account a host before any business is saved.
  // With no business there is no profile to show: go to setup instead of "Loading…" for ever.
  const [loadFailed, setLoadFailed] = useState(false);
  const checkBusiness = useCallback(() => {
    setLoadFailed(false);
    api.get('/providers/me')
      .then((r) => { if (!r.data?.provider) nav('/provider/onboard', { replace: true }); else refreshProvider(); })
      .catch((e) => { if (e?.response?.status === 404) nav('/provider/onboard', { replace: true }); else setLoadFailed(true); });
  }, [nav, refreshProvider]);
  useEffect(() => {
    if (authLoading || user?.role !== 'provider' || provider) return;
    checkBusiness();
  }, [authLoading, user?.role, provider, checkBusiness]);

  const type: string = provider?.business_type || '';
  // This business's own listings, oldest first.
  const listings = useMemo(() => (myListings || []).filter((l) => l.provider_id === provider?.id)
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))), [myListings, provider?.id]);
  // Every kind the business runs, none of them the "main" one (decision 2026-11-26): a driver who
  // also lists a homestay is asked the host's name, a homestay that also lists a cafe gets delivery.
  const kinds = useMemo(() => [...new Set<string>([type, ...listings.map((l) => l.type)].filter(Boolean))], [type, listings]);

  return { provider: provider as any, type, listings, listingsReady: myListings !== null, loadListings, kinds, loadFailed, retry: checkBusiness };
}
