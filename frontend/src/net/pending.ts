/** One question to the engine at a time (a native file dialog), matched to its answer by id. */
export class Pending<T> {
  private current: { id: number; resolve: (value: T) => void } | null = null;
  private counter = 0;

  /** Start a request, or null if one is still waiting for its answer. */
  begin(): { id: number; promise: Promise<T> } | null {
    if (this.current) return null;
    const id = ++this.counter;
    const promise = new Promise<T>((resolve) => {
      this.current = { id, resolve };
    });
    return { id, promise };
  }

  resolve(id: number, value: T): void {
    if (this.current?.id !== id) return;
    const { resolve } = this.current;
    this.current = null;
    resolve(value);
  }

  /** Give up on the waiting request, if any (the connection dropped). */
  cancel(value: T): void {
    if (this.current) this.resolve(this.current.id, value);
  }
}
