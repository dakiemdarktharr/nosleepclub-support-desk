/** Requests in the one-file build run one at a time (see backend.ts), so one current value is enough. */
export class AsyncLocalStorage<T> {
  private current: T | undefined;
  getStore() { return this.current; }
  run<R>(value: T, work: () => R): R {
    const before = this.current;
    this.current = value;
    const restore = () => { this.current = before; };
    let result: R;
    try { result = work(); } catch (error) { restore(); throw error; }
    if (result instanceof Promise) return result.finally(restore) as R;
    restore();
    return result;
  }
}
