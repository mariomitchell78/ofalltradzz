import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { homeFor } from '@ofalltradzz/api';
import { backend, type AppUser } from './backend';

type AuthState = { ready: boolean; user: AppUser | null; home: ReturnType<typeof homeFor> };
const AuthContext = createContext<AuthState>({ ready: false, user: null, home: 'onboarding' });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ ready: false, user: null, home: 'onboarding' });
  useEffect(() => {
    const apply = (user: AppUser | null) => setState({ ready: true, user, home: homeFor(user?.roles ?? []) });
    backend.getUser().then(apply);
    return backend.onChange(apply);
  }, []);
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
