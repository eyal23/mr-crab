import type { Session } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';

import { isDemo } from './store';
import { supabase } from './supabaseApi';

export function useSession(): { session: Session | null; loading: boolean } {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(!isDemo);
  useEffect(() => {
    if (isDemo) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return { session, loading };
}
