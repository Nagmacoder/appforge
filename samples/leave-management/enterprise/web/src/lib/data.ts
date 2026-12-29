import { useCallback, useEffect, useState } from 'react';
import type { EntityId, EntityMap } from '../generated/types';
import { client } from './client';

export interface AppUser { id: string; name: string; email: string; role: string }

/** The only way pages read or change data. The prototype and the enterprise app each supply one. */
export interface DataClient {
  list<E extends EntityId>(entity: E): Promise<EntityMap[E][]>;
  get<E extends EntityId>(entity: E, id: string): Promise<EntityMap[E]>;
  create<E extends EntityId>(entity: E, data: Partial<EntityMap[E]>): Promise<EntityMap[E]>;
  update<E extends EntityId>(entity: E, id: string, data: Partial<EntityMap[E]>): Promise<EntityMap[E]>;
  remove<E extends EntityId>(entity: E, id: string): Promise<void>;
  /** Run a workflow step, such as "approve". */
  action<E extends EntityId>(entity: E, id: string, transition: string): Promise<EntityMap[E]>;
  users(): Promise<AppUser[]>;
}

const listeners = new Set<() => void>();
export const dataChanged = () => listeners.forEach(f => f());

export interface Loaded<T> { data: T | undefined; loading: boolean; error: string | null; reload: () => void }

export function useLoad<T>(load: () => Promise<T>, key: string): Loaded<T> {
  const [s, set] = useState<{ data?: T; loading: boolean; error: string | null; key: string }>({ loading: true, error: null, key });
  const [n, bump] = useState(0);
  const reload = useCallback(() => bump(x => x + 1), []);
  useEffect(() => { listeners.add(reload); return () => { listeners.delete(reload); }; }, [reload]);
  useEffect(() => {
    let live = true;
    load().then(data => live && set({ data, loading: false, error: null, key }), e => live && set({ loading: false, error: e instanceof Error ? e.message : 'Could not load', key }));
    return () => { live = false; };
    // The key describes everything `load` depends on.
  }, [key, n]);
  return s.key === key ? { data: s.data, loading: s.loading, error: s.error, reload } : { data: undefined, loading: true, error: null, reload };
}

export const useList = <E extends EntityId>(entity: E) => useLoad<EntityMap[E][]>(() => client.list(entity), `list:${entity}`);
export const useRecord = <E extends EntityId>(entity: E, id: string) => useLoad<EntityMap[E]>(() => client.get(entity, id), `get:${entity}:${id}`);
export const useUsers = () => useLoad(() => client.users(), 'users');
export { client };
