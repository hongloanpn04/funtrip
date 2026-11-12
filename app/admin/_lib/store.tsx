'use client';

import { createContext, useContext, useMemo, useSyncExternalStore, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { demoTickets, type Ticket } from './data';
import { initialData, type Row } from './operations';
import { adminRole, customerRole, initialAccounts, initialFares } from './settings';

type Log = { time: string; ticket: string; action: string; actorId?: string };
const demoData = {
  operations: initialData,
  fares: initialFares,
  accounts: initialAccounts,
  tickets: demoTickets,
  actorId: null as string | null,
  logs: [{ time: '2026-11-01T07:45:00+07:00', ticket: 'VE002', action: 'Xác nhận lên xe', actorId: 'TK004' }] as Log[],
};
type DemoData = typeof demoData;
type EditableKey = 'operations' | 'fares' | 'accounts';
type AdminState = DemoData & {
  setOperations: Dispatch<SetStateAction<DemoData['operations']>>;
  setFares: Dispatch<SetStateAction<DemoData['fares']>>;
  setAccounts: Dispatch<SetStateAction<DemoData['accounts']>>;
  activeActorId: string | null;
  setActorId: (id: string) => void;
  saveTicket: (ticket: Ticket, action: string) => void;
  resetDemo: () => void;
};

const storageKey = 'funtrip-admin-demo-v1';
const listeners = new Set<() => void>();
let fallback: string | undefined;

function getSnapshot() {
  try {
    return fallback ?? window.localStorage.getItem(storageKey);
  } catch {
    return fallback ?? null;
  }
}

function readData(snapshot: string | null): DemoData {
  if (!snapshot) return demoData;
  try {
    const stored = JSON.parse(snapshot) as (DemoData & { operations: DemoData['operations'] & { seats?: Row[] } }) | null;
    if (stored && Array.isArray(stored.tickets) && Array.isArray(stored.logs) &&
      Array.isArray(stored.accounts) &&
      Object.keys(demoData.operations).every((key) => Array.isArray(stored.operations?.[key as keyof DemoData['operations']])) &&
      Object.keys(demoData.fares).every((key) => Array.isArray(stored.fares?.[key as keyof DemoData['fares']]))) {
      const legacyMaps = Array.isArray(stored.operations.seats) ? stored.operations.seats : [];
      return {
        operations: {
          routes: stored.operations.routes,
          trips: stored.operations.trips,
          drivers: stored.operations.drivers,
          vehicles: stored.operations.vehicles.map(({ id, plate, type, capacity, floors, status, seatmap }) => {
            const legacyMap = legacyMaps.find((map) => map.id === seatmap);
            return {
              id, plate, type, status,
              capacity: legacyMap?.capacity ?? capacity,
              floors: legacyMap?.floors ?? floors ?? '1',
            };
          }),
        },
        fares: stored.fares,
        tickets: stored.tickets,
        logs: stored.logs,
        actorId: stored.actorId ?? null,
        accounts: stored.accounts.map((account) => ({
          ...account,
          id: account.id ?? `TK-${account.phone}`,
          role: account.role === adminRole ? adminRole : customerRole,
        })),
      };
    }
  } catch {
    // A corrupt browser copy can be replaced by the next edit.
  }
  return demoData;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  function onStorage(event: StorageEvent) {
    if (event.key === storageKey || event.key === null) listener();
  }
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function updateData(update: (previous: DemoData) => DemoData) {
  const serialized = JSON.stringify(update(readData(getSnapshot())));
  try {
    window.localStorage.setItem(storageKey, serialized);
    fallback = undefined;
  } catch {
    fallback = serialized;
  }
  listeners.forEach((listener) => listener());
}

function setField<K extends EditableKey>(key: K, action: SetStateAction<DemoData[K]>) {
  updateData((previous) => ({
    ...previous,
    [key]: typeof action === 'function' ? action(previous[key]) : action,
  }));
}

const AdminContext = createContext<AdminState | null>(null);
const getServerSnapshot = () => null;

function findActiveActor({ accounts, actorId }: DemoData) {
  const available = accounts.filter((account) => account.role === adminRole && !account.locked);
  return available.find((account) => account.id === actorId) ?? available[0];
}

export function AdminProvider({ children }: { children: ReactNode }) {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const data = useMemo(() => readData(snapshot), [snapshot]);

  function saveTicket(ticket: Ticket, action: string) {
    const time = new Date().toISOString();
    updateData((previous) => ({
      ...previous,
      tickets: previous.tickets.some((item) => item.id === ticket.id)
        ? previous.tickets.map((item) => item.id === ticket.id ? ticket : item)
        : [...previous.tickets, ticket],
      logs: [{ time, ticket: ticket.id, action, actorId: findActiveActor(previous)?.id }, ...previous.logs],
    }));
  }

  return <AdminContext.Provider value={{
    ...data,
    setOperations: (action) => setField('operations', action),
    setFares: (action) => setField('fares', action),
    setAccounts: (action) => setField('accounts', action),
    activeActorId: findActiveActor(data)?.id ?? null,
    setActorId: (actorId) => updateData((previous) => ({ ...previous, actorId })),
    saveTicket,
    resetDemo: () => updateData(() => demoData),
  }}>{children}</AdminContext.Provider>;
}

export function useAdmin() {
  const admin = useContext(AdminContext);
  if (!admin) throw new Error('AdminProvider is required');
  return admin;
}

