import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { homeFor } from '@ofalltradzz/api';
import { backend, type AppUser } from './backend';

type AuthState = { ready: boolean; user: AppUser | null; home: ReturnType<typeof homeFor> };
const AuthContext = createContext<AuthState>({ ready: false, user: null, home: 'onboarding' });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ ready: false, user: null, home: 'onboarding' });
  const qc = useQueryClient();
  const lastId = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const apply = (user: AppUser | null) => {
      // Never show one person's cached data to the next person who signs in.
      if (lastId.current !== undefined && lastId.current !== (user?.id ?? null)) qc.clear();
      lastId.current = user?.id ?? null;
      setState({ ready: true, user, home: homeFor(user?.roles ?? []) });
    };
    backend.getUser().then(apply);
    return backend.onChange(apply);
  }, []);
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
