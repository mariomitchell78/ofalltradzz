import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { homeFor, rolesFromAccessToken } from '@ofalltradzz/api';
import type { AppRole } from '@ofalltradzz/schemas';
import { supabase } from './supabase';

type AuthState = { ready: boolean; session: Session | null; roles: AppRole[]; home: ReturnType<typeof homeFor> };
const AuthContext = createContext<AuthState>({ ready: false, session: null, roles: [], home: 'onboarding' });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ ready: false, session: null, roles: [], home: 'onboarding' });

  useEffect(() => {
    const apply = (session: Session | null) => {
      // Roles in the JWT are a UX hint only; the database enforces access with RLS.
      const roles = rolesFromAccessToken(session?.access_token);
      setState({ ready: true, session, roles, home: homeFor(roles) });
    };
    supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => apply(session));
    return () => data.subscription.unsubscribe();
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
