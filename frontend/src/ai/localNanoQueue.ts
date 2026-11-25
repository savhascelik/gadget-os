export type NanoQueuePriority = 'interactive' | 'inbox_adapter';

export interface NanoQueueSnapshot {
  activeCount: number;
  queuedCount: number;
  queuedInteractive: number;
  queuedInbox: number;
}

interface QueuedTaskEntry {
  start: () => void;
}

export class LocalNanoScheduler {
  private readonly maxConcurrency: number;
  private activeCount = 0;
  private readonly interactiveQueue: QueuedTaskEntry[] = [];
  private readonly inboxQueue: QueuedTaskEntry[] = [];
  private readonly listeners = new Set<() => void>();

  constructor(maxConcurrency: number = 1) {
    this.maxConcurrency = Math.max(1, Math.floor(maxConcurrency));
  }

  public getSnapshot(): NanoQueueSnapshot {
    const queuedInteractive = this.interactiveQueue.length;
    const queuedInbox = this.inboxQueue.length;
    return {
      activeCount: this.activeCount,
      queuedCount: queuedInteractive + queuedInbox,
      queuedInteractive,
      queuedInbox,
    };
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public schedule<T>(priority: NanoQueuePriority, taskFn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const executeSlot = () => {
        this.activeCount += 1;
        this.notify();

        Promise.resolve()
          .then(() => taskFn())
          .then(resolve, reject)
          .finally(() => {
            this.activeCount = Math.max(0, this.activeCount - 1);
            this.pumpNext();
            this.notify();
          });
      };

      if (this.activeCount < this.maxConcurrency) {
        executeSlot();
        return;
      }

      const entry: QueuedTaskEntry = { start: executeSlot };
      if (priority === 'interactive') {
        this.interactiveQueue.push(entry);
      } else {
        this.inboxQueue.push(entry);
      }
      this.notify();
    });
  }

  private pumpNext(): void {
    while (this.activeCount < this.maxConcurrency) {
      const next = this.interactiveQueue.shift() ?? this.inboxQueue.shift();
      if (!next) break;
      next.start();
    }
  }

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Ignore subscriber errors so scheduler state stays consistent
      }
    }
  }
}

export const globalNanoScheduler = new LocalNanoScheduler(1);
