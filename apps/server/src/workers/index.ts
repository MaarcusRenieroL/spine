export interface InProcessWorker {
  name: string;
  intervalMs: number;
  start(): void;
  stop(): void;
}

export class WorkerRegistry {
  private readonly workers: InProcessWorker[] = [];

  register(worker: InProcessWorker): void {
    this.workers.push(worker);
  }

  startAll(): void {
    for (const w of this.workers) w.start();
  }

  stopAll(): void {
    for (const w of this.workers) w.stop();
  }

  listNames(): string[] {
    return this.workers.map((w) => w.name);
  }
}
