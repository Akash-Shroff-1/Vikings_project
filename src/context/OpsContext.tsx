'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  SEED_SCHEMA_VERSION,
  createAllOperatorSeedStates,
  createSeedState,
} from '@/lib/seedData';
import {
  applyRiverRiseApproval,
  generateRiverRisePlan,
  type RiverRisePlanItem,
  type WeatherCancelOptions,
} from '@/lib/ruleEngine';
import type { AppState, Customer, OperatorId } from '@/lib/types';

// Bumped v5 storage key so previous cached heldSeats/sample states reset cleanly on reload.
const STORAGE_KEY = 'okghumo-gatekeeper:multi-op:v5';
const MULTI_OP_STORAGE_VERSION = 5;

export type OwnerTabId = 'decisions' | 'empty_seats' | 'weather_cancel' | 'summary_8pm';
export type SummaryFilterId = 'all' | 'owner_callback' | 'held' | 'safety_blocked';

interface PersistedMultiOperatorPayload {
  storageVersion: number;
  activeOperatorId: OperatorId;
  operators: Record<OperatorId, AppState>;
}

interface Store {
  activeOperatorId: OperatorId;
  operators: Record<OperatorId, AppState>;
  /** True once initial client hydration has run. */
  hydrated: boolean;
  /** Incremented only on explicit user/desk state mutations so we sync to /api/state. */
  mutationSeq: number;
  /** Whether local state should be persisted to localStorage. */
  dirtyLocal: boolean;
}

type Action =
  | { type: 'hydrate'; stored: PersistedMultiOperatorPayload | null }
  | { type: 'hydrate_remote'; appState: AppState }
  | { type: 'switch_operator'; operatorId: OperatorId }
  | { type: 'update'; updater: (prev: AppState) => AppState }
  | { type: 'reset_active' };

function reducer(store: Store, action: Action): Store {
  switch (action.type) {
    case 'hydrate':
      if (!action.stored) {
        return { ...store, activeOperatorId: 'ganga-rapid', hydrated: true };
      }
      return {
        ...store,
        activeOperatorId: 'ganga-rapid',
        operators: action.stored.operators,
        hydrated: true,
        dirtyLocal: true,
      };
    case 'hydrate_remote':
      return {
        ...store,
        activeOperatorId: 'ganga-rapid',
        operators: {
          ...store.operators,
          [action.appState.operatorId]: action.appState,
        },
        hydrated: true,
        dirtyLocal: true,
      };
    case 'switch_operator':
      return {
        ...store,
        activeOperatorId: 'ganga-rapid',
      };
    case 'update': {
      const opId = store.activeOperatorId;
      return {
        ...store,
        operators: {
          ...store.operators,
          [opId]: action.updater(store.operators[opId]),
        },
        mutationSeq: store.mutationSeq + 1,
        dirtyLocal: true,
      };
    }
    case 'reset_active': {
      const opId = store.activeOperatorId;
      return {
        ...store,
        operators: {
          ...store.operators,
          [opId]: createSeedState(opId),
        },
        mutationSeq: 0,
        dirtyLocal: false,
      };
    }
  }
}

function isOperatorId(value: unknown): value is OperatorId {
  return value === 'ganga-rapid' || value === 'bir-skyflyers';
}

function isAppState(value: unknown): value is AppState {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    v.schemaVersion === SEED_SCHEMA_VERSION &&
    isOperatorId(v.operatorId) &&
    typeof v.operatorName === 'string' &&
    typeof v.shortOperatorLabel === 'string' &&
    typeof v.weatherConfig === 'object' &&
    v.weatherConfig !== null &&
    ['activities', 'slots', 'customers', 'escalations', 'approvedFaqs', 'callbacks'].every(
      (key) => Array.isArray(v[key]),
    )
  );
}

function isPersistedMultiOperatorPayload(
  value: unknown,
): value is PersistedMultiOperatorPayload {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  if (v.storageVersion !== MULTI_OP_STORAGE_VERSION || !isOperatorId(v.activeOperatorId)) {
    return false;
  }
  if (typeof v.operators !== 'object' || v.operators === null) return false;
  const ops = v.operators as Record<string, unknown>;
  return isAppState(ops['ganga-rapid']) && isAppState(ops['bir-skyflyers']);
}

function parseStored(raw: string | null): PersistedMultiOperatorPayload | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isPersistedMultiOperatorPayload(parsed) ? parsed : null;
  } catch {
    console.warn('[OpsContext] Ignoring unreadable saved state.');
    return null;
  }
}

function readStored(): PersistedMultiOperatorPayload | null {
  try {
    return parseStored(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    console.warn('[OpsContext] localStorage unavailable; running in memory.');
    return null;
  }
}

interface OpsContextValue {
  state: AppState;
  activeOperatorId: OperatorId;
  switchOperator: (operatorId: OperatorId) => void;
  hydrated: boolean;
  resetVersion: number;
  activeCustomerId: string;
  setActiveCustomerId: (customerId: string) => void;
  activeOwnerTab: OwnerTabId;
  setActiveOwnerTab: (tab: OwnerTabId) => void;
  summaryFilter: SummaryFilterId;
  setSummaryFilter: (filter: SummaryFilterId) => void;
  chatDraft: string;
  setChatDraft: (draft: string) => void;
  activeTimelineStepId: string | null;
  setActiveTimelineStepId: (stepId: string | null) => void;
  addMockCustomer: () => Customer;
  updateState: (updater: (prev: AppState) => AppState) => void;
  generateWeatherCancelPreview: (config?: WeatherCancelOptions) => RiverRisePlanItem[];
  approveWeatherCancel: (config?: WeatherCancelOptions, approvedAt?: string) => void;
  resetDemo: () => void;
}

const OpsContext = createContext<OpsContextValue | null>(null);

export function OpsProvider({ children }: { children: ReactNode }) {
  // Server and first client render both use fresh deterministic seed states.
  const [store, dispatch] = useReducer(reducer, undefined, () => ({
    activeOperatorId: 'ganga-rapid' as OperatorId,
    operators: createAllOperatorSeedStates(),
    hydrated: false,
    mutationSeq: 0,
    dirtyLocal: false,
  }));

  const [selectedCustomerByOp, setSelectedCustomerByOp] = useState<Record<OperatorId, string>>({
    'ganga-rapid': 'guest-1',
    'bir-skyflyers': 'guest-1',
  });
  const [activeOwnerTab, setActiveOwnerTab] = useState<OwnerTabId>('decisions');
  const [summaryFilter, setSummaryFilter] = useState<SummaryFilterId>('all');
  const [chatDraft, setChatDraft] = useState<string>('');
  const [activeTimelineStepId, setActiveTimelineStepId] = useState<string | null>(null);
  const [resetVersion, setResetVersion] = useState<number>(0);

  const hasLocalMutationRef = useRef(false);
  const lastSyncedMutationSeqRef = useRef(0);

  // Hydrate cleanly after mount: read localStorage immediately, then check /api/state (Supabase).
  useEffect(() => {
    let cancelled = false;
    dispatch({ type: 'hydrate', stored: readStored() });

    fetch('/api/state', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { state?: unknown } | null;
      })
      .then((payload) => {
        if (cancelled || hasLocalMutationRef.current) return;
        if (payload && isAppState(payload.state)) {
          dispatch({ type: 'hydrate_remote', appState: payload.state });
        }
      })
      .catch(() => {
        // Fallback to localStorage / seed silently when offline or unconfigured.
      });

    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      const next = parseStored(event.newValue);
      if (next) dispatch({ type: 'hydrate', stored: next });
    };
    window.addEventListener('storage', onStorage);
    return () => {
      cancelled = true;
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Persist to localStorage and sync state mutations to Supabase in the background.
  useEffect(() => {
    if (!store.hydrated) return;

    if (store.dirtyLocal) {
      try {
        const payload: PersistedMultiOperatorPayload = {
          storageVersion: MULTI_OP_STORAGE_VERSION,
          activeOperatorId: store.activeOperatorId,
          operators: store.operators,
        };
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch {
        console.warn('[OpsContext] Could not save state to localStorage.');
      }
    }

    if (store.mutationSeq > lastSyncedMutationSeqRef.current) {
      lastSyncedMutationSeqRef.current = store.mutationSeq;
      const currentAppState = store.operators[store.activeOperatorId];
      void fetch('/api/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: currentAppState }),
      }).catch(() => {
        // Background persistence failure should never interrupt UI.
      });
    }
  }, [store]);

  const activeState = store.operators[store.activeOperatorId];

  const activeCustomerId = useMemo(() => {
    const candidate = selectedCustomerByOp[store.activeOperatorId];
    const exists = activeState.customers.some((c) => c.id === candidate);
    if (exists) return candidate;
    return activeState.customers[0]?.id ?? 'guest-1';
  }, [activeState.customers, selectedCustomerByOp, store.activeOperatorId]);

  const setActiveCustomerId = useCallback(
    (customerId: string) => {
      setSelectedCustomerByOp((prev) => ({
        ...prev,
        [store.activeOperatorId]: customerId,
      }));
    },
    [store.activeOperatorId],
  );

  const switchOperator = useCallback((operatorId: OperatorId) => {
    void operatorId;
    dispatch({ type: 'switch_operator', operatorId: 'ganga-rapid' });
    setActiveOwnerTab('decisions');
    setSummaryFilter('all');
    setChatDraft('');
    setActiveTimelineStepId(null);
  }, []);

  const updateState = useCallback((updater: (prev: AppState) => AppState) => {
    hasLocalMutationRef.current = true;
    dispatch({ type: 'update', updater });
  }, []);

  const generateWeatherCancelPreview = useCallback(
    (config?: WeatherCancelOptions): RiverRisePlanItem[] =>
      generateRiverRisePlan(activeState, config),
    [activeState],
  );

  const approveWeatherCancel = useCallback(
    (config?: WeatherCancelOptions, approvedAt?: string) => {
      updateState((prev) => applyRiverRiseApproval(prev, config, approvedAt));
    },
    [updateState],
  );

  const addMockCustomer = useCallback((): Customer => {
    hasLocalMutationRef.current = true;
    const nextNum = activeState.customers.length + 1;
    const paddedPhone =
      store.activeOperatorId === 'bir-skyflyers'
        ? String(100 + nextNum).padStart(5, '0')
        : String(nextNum).padStart(5, '0');
    const newCustomer: Customer = {
      id: `guest-${nextNum}`,
      name: `Guest ${nextNum}`,
      mockPhone: `+91 90000 ${paddedPhone}`,
      notes: '',
      stage: 'enquiry',
      messages: [],
    };
    dispatch({
      type: 'update',
      updater: (prev) => ({
        ...prev,
        customers: [...prev.customers, newCustomer],
      }),
    });
    setSelectedCustomerByOp((prev) => ({
      ...prev,
      [store.activeOperatorId]: newCustomer.id,
    }));
    setChatDraft('');
    return newCustomer;
  }, [activeState.customers.length, store.activeOperatorId]);

  const resetDemo = useCallback(() => {
    const opId = store.activeOperatorId;
    hasLocalMutationRef.current = true;
    lastSyncedMutationSeqRef.current = 0;

    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage restrictions in private browsing
    }

    dispatch({ type: 'reset_active' });
    setSelectedCustomerByOp((prev) => ({
      ...prev,
      [opId]: 'guest-1',
    }));
    setActiveOwnerTab('decisions');
    setSummaryFilter('all');
    setChatDraft('');
    setActiveTimelineStepId(null);
    setResetVersion((v) => v + 1);

    void fetch('/api/state', { method: 'DELETE' }).catch(() => {
      // Reset continues cleanly locally even if DB is offline.
    });
  }, [store.activeOperatorId]);

  const value = useMemo<OpsContextValue>(
    () => ({
      state: activeState,
      activeOperatorId: store.activeOperatorId,
      switchOperator,
      hydrated: store.hydrated,
      resetVersion,
      activeCustomerId,
      setActiveCustomerId,
      activeOwnerTab,
      setActiveOwnerTab,
      summaryFilter,
      setSummaryFilter,
      chatDraft,
      setChatDraft,
      activeTimelineStepId,
      setActiveTimelineStepId,
      addMockCustomer,
      updateState,
      generateWeatherCancelPreview,
      approveWeatherCancel,
      resetDemo,
    }),
    [
      activeState,
      store.activeOperatorId,
      switchOperator,
      store.hydrated,
      resetVersion,
      activeCustomerId,
      setActiveCustomerId,
      activeOwnerTab,
      summaryFilter,
      chatDraft,
      activeTimelineStepId,
      addMockCustomer,
      updateState,
      generateWeatherCancelPreview,
      approveWeatherCancel,
      resetDemo,
    ],
  );

  return <OpsContext.Provider value={value}>{children}</OpsContext.Provider>;
}

export function useOps(): OpsContextValue {
  const ctx = useContext(OpsContext);
  if (!ctx) throw new Error('useOps must be used inside <OpsProvider>.');
  return ctx;
}
