import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '@/lib/api';
import { useAuth } from '@/context/AuthContext';

/**
 * One of the signed-in host's own listings, for its page (pages/ProviderListing) and its form
 * (pages/ProviderListingEdit). Someone signed out goes to log in (and back to `path`); an account
 * with no business goes to set one up.
 */
export function useMyListing(id: string | undefined, path: string) {
  const nav = useNavigate();
  const { user, loading: authLoading, provider, refreshProvider } = useAuth();
  const [listing, setListing] = useState<any>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');

  useEffect(() => {
    if (authLoading) return;
    if (!user) { nav(`/login?next=${path}`); return; }
    if (user.role !== 'provider') nav('/provider/onboard');
    else if (!provider) refreshProvider();
  }, [authLoading, user, provider, path, nav, refreshProvider]);

  // The host's listings, as the profile reads them; only this business's own can be opened here.
  const load = useCallback(() => api.get('/bookings/provider')
    .then((r) => {
      const l = (r.data.listings || []).find((x: any) => x.id === id && x.provider_id === provider?.id);
      setListing(l || null);
      setState(l ? 'ready' : 'missing');
      return l;
    })
    .catch(() => { setState('failed'); return null; }), [id, provider?.id]);

  return { listing, setListing, state, load, user, provider: provider as any, refreshProvider };
}
