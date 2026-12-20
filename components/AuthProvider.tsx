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
import {
  supabase,
  supabaseUrl,
  supabaseAnonKey,
} from '@/lib/supabase';

import {
  useSpellingStore,
  ProgressSnapshot,
} from '@/store/useSpellingStore';

export interface SessionSummary {
  id: string;
  sessionName: string | null;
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
  signIn: (
    username: string,
    password: string
  ) => Promise<string | null>;
  register: (
    username: string,
    password: string
  ) => Promise<string | null>;
  signOut: () => Promise<void>;
  saveSessionSummary: (sessionName: string) => Promise<void>;
  resetToCloudProgress: () => Promise<void>;
  hasResumableProgress: () => boolean;
  getResumablePage: () => number;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const EMPTY_PROGRESS: ProgressSnapshot = {
  answers: {},
  autoMode: false,
  currentPage: 1,
};

export function AuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState<string | null>(null);

  const lastSyncedHash = useRef('');
  const readyUser = useRef<User | null>(null);
  const activeUserId = useRef<string | null>(null);
  const generation = useRef(0);
  const loadingAccount = useRef<Promise<void> | null>(null);
  const writeQueue = useRef<Promise<void>>(Promise.resolve());
  const pendingHash = useRef('');

  const snapshotNow = useCallback((): ProgressSnapshot => {
    const { answers, autoMode, currentPage } =
      useSpellingStore.getState();

    return { answers, autoMode, currentPage };
  }, []);

  const hashSnapshot = useCallback(
    (snap: ProgressSnapshot) => JSON.stringify(snap),
    []
  );

  // Download progress from Supabase
  const fetchCloudProgress = useCallback(async (user: User) => {
    const { data, error } = await supabase
      .from('user_progress')
      .select('answers, auto_mode, current_page')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      console.error('Cloud progress download failed:', error);
      return { success: false as const };
    }

    const snapshot: ProgressSnapshot = data
      ? {
          answers: (data.answers ?? {}) as ProgressSnapshot['answers'],
          autoMode: Boolean(data.auto_mode),
          currentPage:
            Number(data.current_page) > 0
              ? Number(data.current_page)
              : 1,
        }
      : { ...EMPTY_PROGRESS, answers: {} };

    console.log('Cloud progress loaded');

    return {
      success: true as const,
      snapshot,
    };
  }, []);

  // Upload progress to Supabase
  const pushCloudProgress = useCallback(
    (user: User, snap: ProgressSnapshot): Promise<void> => {
      const hash = hashSnapshot(snap);

      if (hash === pendingHash.current) {
        return writeQueue.current;
      }

      pendingHash.current = hash;

      const task = async () => {
        if (activeUserId.current !== user.id) return;

        try {
          const { error } = await supabase
            .from('user_progress')
            .upsert(
              {
                user_id: user.id,
                answers: snap.answers,
                auto_mode: snap.autoMode,
                current_page: snap.currentPage,
                updated_at: new Date().toISOString(),
              },
              { onConflict: 'user_id' }
            );

          if (error) {
            console.error('Cloud progress upload failed:', error);
            return;
          }

          if (activeUserId.current === user.id) {
            lastSyncedHash.current = hash;
          }

          console.log('Cloud progress saved');
        } catch (error) {
          console.error('Cloud synchronization failed:', error);
        } finally {
          if (pendingHash.current === hash) {
            pendingHash.current = '';
          }
        }
      };

      writeQueue.current = writeQueue.current.then(task, task);
      return writeQueue.current;
    },
    [hashSnapshot]
  );

  // Load the account and its cloud progress
  const loadAccount = useCallback(
    async (nextSession: Session | null): Promise<void> => {
      setSession(nextSession);

      const user = nextSession?.user;

      if (!user) {
        generation.current += 1;
        activeUserId.current = null;
        readyUser.current = null;
        loadingAccount.current = null;
        lastSyncedHash.current = '';
        pendingHash.current = '';

        setUsername(null);

        useSpellingStore.getState().replaceState({
          ...EMPTY_PROGRESS,
          answers: {},
        });

        setLoading(false);
        return;
      }

      if (activeUserId.current === user.id) {
        if (loadingAccount.current) {
          return loadingAccount.current;
        }

        if (readyUser.current?.id === user.id) return;
      }

      const requestId = ++generation.current;

      activeUserId.current = user.id;
      readyUser.current = null;
      lastSyncedHash.current = '';
      pendingHash.current = '';

      setLoading(true);
      setUsername(null);

      const task = async () => {
        try {
          const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select('username')
            .eq('id', user.id)
            .maybeSingle();

          if (generation.current !== requestId) return;

          if (profileError) {
            console.error('Profile download failed:', profileError);
          }

          setUsername(profile?.username ?? null);

          const result = await fetchCloudProgress(user);

          if (generation.current !== requestId) return;

          if (!result.success) {
            console.error('Automatic synchronization paused');
            return;
          }

          lastSyncedHash.current = hashSnapshot(result.snapshot);

          useSpellingStore
            .getState()
            .replaceState(result.snapshot);

          readyUser.current = user;

          console.log('Account synchronization initialized');
        } catch (error) {
          console.error('Account initialization failed:', error);
        } finally {
          if (generation.current === requestId) {
            loadingAccount.current = null;
            setLoading(false);
          }
        }
      };

      loadingAccount.current = task();
      return loadingAccount.current;
    },
    [fetchCloudProgress, hashSnapshot]
  );

  // Authentication subscription
  useEffect(() => {
    let cancelled = false;

    const { data: subscription } =
      supabase.auth.onAuthStateChange((_event, nextSession) => {
        setTimeout(() => {
          if (!cancelled) {
            void loadAccount(nextSession);
          }
        }, 0);
      });

    return () => {
      cancelled = true;
      subscription.subscription.unsubscribe();
    };
  }, [loadAccount]);

  // Save progress whenever the spelling store changes
  useEffect(() => {
    const unsubscribe = useSpellingStore.subscribe((state) => {
      const user = readyUser.current;
      if (!user) return;

      const snap: ProgressSnapshot = {
        answers: state.answers,
        autoMode: state.autoMode,
        currentPage: state.currentPage,
      };

      const hash = hashSnapshot(snap);

      if (
        hash === lastSyncedHash.current &&
        !pendingHash.current
      ) {
        return;
      }

      void pushCloudProgress(user, snap);
    });

    return unsubscribe;
  }, [hashSnapshot, pushCloudProgress]);

  // Login
  const signIn = useCallback(
    async (name: string, password: string): Promise<string | null> => {
      const email =
        `${name.trim().toLowerCase()}@users.spellingbee.local`;

      const { data, error } =
        await supabase.auth.signInWithPassword({
          email,
          password,
        });

      if (error) {
        return 'Wrong username or password.';
      }

      await loadAccount(data.session);
      return null;
    },
    [loadAccount]
  );

  // Registration
  const register = useCallback(
    async (name: string, password: string): Promise<string | null> => {
      try {
        const res = await fetch(
          `${supabaseUrl}/functions/v1/auth-username`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${supabaseAnonKey}`,
            },
            body: JSON.stringify({
              username: name.trim().toLowerCase(),
              password,
            }),
          }
        );

        const body = await res.json().catch(() => ({}));

        if (!res.ok) {
          return typeof body?.error === 'string'
            ? body.error
            : 'Could not create the account. Try again.';
        }

        return null;
      } catch {
        return 'Could not reach the server. Try again.';
      }
    },
    []
  );

  // Logout, after pending progress uploads
  const signOut = useCallback(async () => {
    const user = readyUser.current;

    if (user) {
      await pushCloudProgress(user, snapshotNow());
      await writeQueue.current;
    }

    const { error } = await supabase.auth.signOut();

    if (error) {
      console.error('Logout failed:', error);
      return;
    }

    await loadAccount(null);
  }, [loadAccount, pushCloudProgress, snapshotNow]);

  // Save completed session to history
  const saveSessionSummary = useCallback(
    async (sessionName: string) => {
      const user = readyUser.current;
      if (!user) return;

      const store = useSpellingStore.getState();

      const totalCorrect = store.getTotalCorrect();
      const totalIncorrect = store.getTotalIncorrect();
      const totalAnswered = totalCorrect + totalIncorrect;

      if (totalAnswered === 0) return;

      const totalWords = Object.keys(store.answers).length
        ? Math.max(...Object.keys(store.answers).map(Number))
        : 0;

      const percentage =
        totalWords > 0
          ? Math.round((totalCorrect / totalWords) * 100)
          : 0;

      await writeQueue.current;

      const { error } = await supabase
        .from('test_sessions')
        .insert({
          user_id: user.id,
          session_name: sessionName,
          total_correct: totalCorrect,
          total_incorrect: totalIncorrect,
          total_words: totalWords,
          percentage,
          answers: store.answers,
          word_list: 'canada-spelling-bee-2027-school-qualification',
        });

      if (error) {
        console.error('Session summary save failed:', error);
        return;
      }

      console.log('Session summary saved');

      if (readyUser.current?.id !== user.id) return;

      store.resetTest();

      await pushCloudProgress(user, snapshotNow());
    },
    [pushCloudProgress, snapshotNow]
  );

  // Restore saved cloud progress
  const resetToCloudProgress = useCallback(async () => {
    const user = session?.user;
    if (!user) return;

    readyUser.current = null;

    await writeQueue.current;

    const result = await fetchCloudProgress(user);

    if (activeUserId.current !== user.id) return;
    if (!result.success) return;

    lastSyncedHash.current = hashSnapshot(result.snapshot);

    useSpellingStore
      .getState()
      .replaceState(result.snapshot);

    readyUser.current = user;
  }, [session?.user, fetchCloudProgress, hashSnapshot]);

  const hasResumableProgress = useCallback(() => {
    return Object.keys(
      useSpellingStore.getState().answers
    ).length > 0;
  }, []);

  const getResumablePage = useCallback(() => {
    const page = useSpellingStore.getState().currentPage;
    return page > 0 ? page : 1;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      username,
      loading,
      signIn,
      register,
      signOut,
      saveSessionSummary,
      resetToCloudProgress,
      hasResumableProgress,
      getResumablePage,
    }),
    [
      session,
      username,
      loading,
      signIn,
      register,
      signOut,
      saveSessionSummary,
      resetToCloudProgress,
      hasResumableProgress,
      getResumablePage,
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);

  if (!ctx) {
    throw new Error(
      'useAuth must be used within AuthProvider'
    );
  }

  return ctx;
}