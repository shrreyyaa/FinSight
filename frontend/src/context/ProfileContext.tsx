import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { FinancialProfile } from '../types/finsight';

interface ProfileContextValue {
  profiles: FinancialProfile[];
  activeProfile: FinancialProfile | null;
  loading: boolean;
  error: string | null;
  refreshProfiles: (selectId?: number) => Promise<void>;
  selectProfile: (id: number) => void;
  loadDemoProfile: () => Promise<FinancialProfile>;
  resetDemoProfile: () => Promise<FinancialProfile>;
}

const ProfileContext = createContext<ProfileContextValue | undefined>(undefined);
const STORAGE_KEY = 'finsight_active_profile_id';

export const ProfileProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profiles, setProfiles] = useState<FinancialProfile[]>([]);
  const [activeProfile, setActiveProfile] = useState<FinancialProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const pickActive = useCallback((list: FinancialProfile[], preferredId?: number) => {
    if (list.length === 0) return null;
    if (preferredId !== undefined) {
      const match = list.find((p) => p.id === preferredId);
      if (match) return match;
    }
    const storedRaw = window.localStorage.getItem(STORAGE_KEY);
    if (storedRaw) {
      const storedId = Number(storedRaw);
      const match = list.find((p) => p.id === storedId);
      if (match) return match;
    }
    return list.find((p) => p.is_demo) ?? list[0];
  }, []);

  const refreshProfiles = useCallback(
    async (selectId?: number) => {
      try {
        setError(null);
        const list = await api.listProfiles();
        setProfiles(list);
        const chosen = pickActive(list, selectId);
        setActiveProfile(chosen);
        if (chosen) {
          window.localStorage.setItem(STORAGE_KEY, String(chosen.id));
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to reach FinSight backend. Make sure FastAPI is running on port 8000.'
        );
      } finally {
        setLoading(false);
      }
    },
    [pickActive]
  );

  useEffect(() => {
    void refreshProfiles();
  }, [refreshProfiles]);

  const selectProfile = useCallback(
    (id: number) => {
      const match = profiles.find((p) => p.id === id);
      if (match) {
        setActiveProfile(match);
        window.localStorage.setItem(STORAGE_KEY, String(match.id));
      }
    },
    [profiles]
  );

  const loadDemoProfile = useCallback(async () => {
    const demo = await api.getDemoProfile();
    await refreshProfiles(demo.id);
    return demo;
  }, [refreshProfiles]);

  const resetDemoProfile = useCallback(async () => {
    const demo = await api.resetDemoProfile();
    await refreshProfiles(demo.id);
    return demo;
  }, [refreshProfiles]);

  return (
    <ProfileContext.Provider
      value={{
        profiles,
        activeProfile,
        loading,
        error,
        refreshProfiles,
        selectProfile,
        loadDemoProfile,
        resetDemoProfile,
      }}
    >
      {children}
    </ProfileContext.Provider>
  );
};

export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext);
  if (!ctx) {
    throw new Error('useProfile must be used inside a ProfileProvider');
  }
  return ctx;
}
