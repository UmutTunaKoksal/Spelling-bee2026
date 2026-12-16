'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase, supabaseUrl, supabaseAnonKey } from '@/lib/supabase';
import { useSpellingStore, ProgressSnapshot } from '@/store/useSpellingStore';

export interface SessionSummary {
  id: string;
  completedAt: string;
  totalCorrect: number;
  totalIncorrect: number;
  totalWords: number;
  percentage: number;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  username: string | null;
  loading: boolean;
  signIn: (username: string, password: string) => Promise<string | null>;
  register: (username: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  saveSessionSummary: () => Promise<void>;
  resetToCloudProgress: () => Promise<void>;
  hasResumableProgress: () => boolean;
  getResumablePage: () => number;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const LEGACY_WORD_LIST_KEYS = [
  'spelling-bee-storage',
  'spelling-bee-storage-2026',
];

function readLegacyLocalProgress(): ProgressSnapshot | null {
  if (typeof window === 'undefined') return null;
  for (const key of LEGACY_WORD_LIST_KEYS) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const state = parsed?.state;
      if (state && typeof state === 'object' && state.answers) {
        return {
          answers: state.answers,
          autoMode: Boolean(state.autoMode),
          currentPage: Number(state.currentPage) > 0 ? Number(state.currentPage) : 1,
        };
      }
    } catch {
      // ignore malformed legacy data
    }
  }
  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState<string | null>(null);
  const lastSyncedHash = useRef<string>('');

  const snapshotNow = useCallback((): ProgressSnapshot => {
    const { answers, autoMode, currentPage } = useSpellingStore.getState();
    return { answers, autoMode, currentPage };
  }, []);

  const hashSnapshot = useCallback((snap: ProgressSnapshot): string => {
    return JSON.stringify(snap);
  }, []);

  const pullCloudProgress = useCallback(async (user: User) => {
    const { data, error } = await supabase
      .from('user_progress')
      .select('answers, auto_mode, current_page')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error || !data) return null;
    const answers = (data.answers ?? {}) as Record<number, ProgressSnapshot['answers'][number]>;
    const snapshot: ProgressSnapshot = {
      answers,
      autoMode: Boolean(data.auto_mode),
      currentPage: Number(data.current_page) > 0 ? Number(data.current_page) : 1,
    };
    lastSyncedHash.current = hashSnapshot(snapshot);
    useSpellingStore.getState().replaceState(snapshot);
    return snapshot;
  }, [hashSnapshot]);

  const pushCloudProgress = useCallback(async (user: User, snap: ProgressSnapshot) => {
    const { error } = await supabase.from('user_progress').upsert({
      user_id: user.id,
      answers: snap.answers,
      auto_mode: snap.autoMode,
      current_page: snap.currentPage,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' });
    if (!error) {
      lastSyncedHash.current = hashSnapshot(snap);
    }
  }, [hashSnapshot]);

  // Initial session load + auth state subscription
  useEffect(() => {
    let cancelled = false;

    supabase.auth.getSession().then(async ({ data }) => {
      if (cancelled) return;
      const initial = data.session ?? null;
      setSession(initial);
      if (initial?.user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('username')
          .eq('id', initial.user.id)
          .maybeSingle();
        if (!cancelled) setUsername(profile?.username ?? null);

        // Cross-device sync: decide between cloud progress and local progress.
        const cloud = await pullCloudProgress(initial.user);
        const local = readLegacyLocalProgress();
        if (local) {
          const cloudAnswered = Object.keys(cloud?.answers ?? {}).length;
          const localAnswered = Object.keys(local.answers).length;
          if (localAnswered > 0 && localAnswered >= cloudAnswered) {
            // Adopt (migrate) the locally stored progress into this account.
            useSpellingStore.getState().replaceState(local);
            await pushCloudProgress(initial.user, local);
          } else if (localAnswered > 0 && cloudAnswered > 0 && localAnswered !== cloudAnswered) {
            // Merge: keep both sets of answers, cloud wins on conflicts.
            const merged: ProgressSnapshot = {
              answers: { ...local.answers, ...(cloud?.answers ?? {}) },
              autoMode: cloud?.autoMode ?? local.autoMode,
              currentPage: Math.max(local.currentPage, cloud?.currentPage ?? 1),
            };
            useSpellingStore.getState().replaceState(merged);
            await pushCloudProgress(initial.user, merged);
          } else if (cloudAnswered === 0 && localAnswered === 0) {
            // Nothing to migrate; keep local preferences.
          }
          // Clear the legacy local copy after migration so it is not re-offered.
          try {
            for (const key of LEGACY_WORD_LIST_KEYS) {
              window.localStorage.removeItem(key);
            }
          } catch {
            // ignore
          }
        }
      }
      if (!cancelled) setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === 'SIGNED_OUT') {
        setUsername(null);
        lastSyncedHash.current = '';
        useSpellingStore.getState().replaceState({ answers: {}, autoMode: false, currentPage: 1 });
      }
      if (event === 'SIGNED_IN' && nextSession?.user && !username) {
        (async () => {
          const { data: profile } = await supabase
            .from('profiles')
            .select('username')
            .eq('id', nextSession.user.id)
            .maybeSingle();
          if (profile?.username) setUsername(profile.username);
        })();
      }
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced auto-sync of progress changes while signed in
  useEffect(() => {
    if (!session?.user) return;
    const unsub = useSpellingStore.subscribe((state) => {
      const snap: ProgressSnapshot = {
        answers: state.answers,
        autoMode: state.autoMode,
        currentPage: state.currentPage,
      };
      const hash = hashSnapshot(snap);
      if (hash === lastSyncedHash.current) return;
      const timer = setTimeout(() => {
        lastSyncedHash.current = hash;
        pushCloudProgress(session.user, snap);
      }, 800);
      const prevLast = lastSyncedHash.current;
      return () => {
        clearTimeout(timer);
        lastSyncedHash.current = prevLast;
      };
    });
    return unsub;
  }, [session?.user, hashSnapshot, pushCloudProgress]);

  const signIn = useCallback(async (name: string, password: string): Promise<string | null> => {
    const email = `${name.trim().toLowerCase()}@users.spellingbee.local`;
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      if (error.message === 'Email not confirmed') {
        return 'Wrong username or password.';
      }
      return 'Wrong username or password.';
    }
    return null;
  }, []);

  const register = useCallback(async (name: string, password: string): Promise<string | null> => {
    try {
      const res = await fetch(`${supabaseUrl}/functions/v1/auth-username`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${supabaseAnonKey}`,
        },
        body: JSON.stringify({ username: name.trim().toLowerCase(), password }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        return typeof body?.error === 'string' ? body.error : 'Could not create the account. Try again.';
      }
      return null;
    } catch {
      return 'Could not reach the server. Try again.';
    }
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    useSpellingStore.getState().replaceState({ answers: {}, autoMode: false, currentPage: 1 });
  }, []);

  const saveSessionSummary = useCallback(async () => {
    const user = session?.user;
    if (!user) return;
    const store = useSpellingStore.getState();
    const totalCorrect = store.getTotalCorrect();
    const totalIncorrect = store.getTotalIncorrect();
    const totalAnswered = totalCorrect + totalIncorrect;
    if (totalAnswered === 0) return;
    const totalWords = Object.keys(store.answers).length
      ? Math.max(...Object.keys(store.answers).map(Number))
      : 0;
    const percentage = totalWords > 0 ? Math.round((totalCorrect / totalWords) * 100) : 0;

    const { error } = await supabase.from('test_sessions').insert({
      user_id: user.id,
      total_correct: totalCorrect,
      total_incorrect: totalIncorrect,
      total_words: totalWords,
      percentage,
      answers: store.answers,
      word_list: 'canada-spelling-bee-2027-school-qualification',
    });
    if (!error) {
      // Archive this run: clear in-progress state but keep the summary in history.
      store.resetTest();
      await pushCloudProgress(user, { answers: {}, autoMode: store.autoMode, currentPage: 1 });
    }
  }, [session?.user, pushCloudProgress]);

  const hasResumableProgress = useCallback(() => {
    const state = useSpellingStore.getState();
    return Object.keys(state.answers).length > 0;
  }, []);

  const getResumablePage = useCallback(() => {
    const state = useSpellingStore.getState();
    return state.currentPage > 0 ? state.currentPage : 1;
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    session,
    user: session?.user ?? null,
    username,
    loading,
    signIn,
    register,
    signOut,
    saveSessionSummary,
    resetToCloudProgress: async () => {
      if (session?.user) await pullCloudProgress(session.user);
    },
    hasResumableProgress,
    getResumablePage,
  }), [session, username, loading, signIn, register, signOut, saveSessionSummary, pullCloudProgress, hasResumableProgress, getResumablePage]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
