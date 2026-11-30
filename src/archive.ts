// Persistent archive of closed terminals. The desktop app stores entries on disk through the
// Rust backend; the browser preview keeps them in memory only.
import { invoke } from '@tauri-apps/api/core';
import type { AgentKind } from './agent';
import { desktop } from './platform';

export type ArchivedTerminal = {
  id: string;
  tabName: string;
  cwd: string;
  agent?: AgentKind;
  foregroundProcess?: string;
  closedAt: number;
  transcriptBytes?: number;
};

export type ArchiveStore = {
  load: () => Promise<void>;
  list: () => ArchivedTerminal[];
  get: (id: string) => ArchivedTerminal | undefined;
  has: (id: string) => boolean;
  put: (entry: ArchivedTerminal, transcript: string) => Promise<void>;
  transcript: (id: string) => Promise<string>;
  remove: (id: string) => Promise<void>;
  clear: () => Promise<void>;
};

const AGENT_KINDS = new Set<string>(['agy', 'claude', 'codex']);

function normalize(raw: ArchivedTerminal): ArchivedTerminal {
  return { ...raw, agent: raw.agent && AGENT_KINDS.has(raw.agent) ? raw.agent : undefined };
}

export function createArchiveStore(onChange: () => void, onError: (message: string) => void): ArchiveStore {
  let entries: ArchivedTerminal[] = [];
  const previewTranscripts = new Map<string, string>();
  // Serialize disk writes so an update never lands before the entry it replaces.
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };
  const report = (error: unknown) => onError(`Archive: ${String(error)}`);

  return {
    async load() {
      if (!desktop) return;
      try {
        entries = (await enqueue(() => invoke<ArchivedTerminal[]>('archive_list'))).map(normalize);
        onChange();
      } catch (error) {
        report(error);
      }
    },
    list: () => entries,
    get: id => entries.find(entry => entry.id === id),
    has: id => entries.some(entry => entry.id === id),
    async put(entry, transcript) {
      entries = [entry, ...entries.filter(item => item.id !== entry.id)].sort((a, b) => b.closedAt - a.closedAt);
      onChange();
      if (!desktop) {
        previewTranscripts.set(entry.id, transcript);
        return;
      }
      try {
        const payload = { ...entry, closedAt: Math.round(entry.closedAt), transcriptBytes: 0 };
        await enqueue(() => invoke('archive_put', { entry: payload, transcript }));
      } catch (error) {
        report(error);
      }
    },
    async transcript(id) {
      if (!desktop) return previewTranscripts.get(id) ?? '';
      return enqueue(() => invoke<string>('archive_transcript', { id }));
    },
    async remove(id) {
      if (!entries.some(entry => entry.id === id)) return;
      entries = entries.filter(entry => entry.id !== id);
      previewTranscripts.delete(id);
      onChange();
      if (!desktop) return;
      try {
        await enqueue(() => invoke('archive_remove', { id }));
      } catch (error) {
        report(error);
      }
    },
    async clear() {
      entries = [];
      previewTranscripts.clear();
      onChange();
      if (!desktop) return;
      try {
        await enqueue(() => invoke('archive_clear'));
      } catch (error) {
        report(error);
      }
    },
  };
}
