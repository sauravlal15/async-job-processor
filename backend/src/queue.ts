/**
 * Simple async FIFO queue. Workers await dequeue(); producers call enqueue().
 */
export class AsyncQueue<T> {
  private items: T[] = [];
  private waiters: Array<(value: T) => void> = [];

  enqueue(item: T): void {
    const waiter = this.waiters.shift();
    if (waiter) {
      waiter(item);
      return;
    }
    this.items.push(item);
  }

  dequeue(): Promise<T> {
    const next = this.items.shift();
    if (next !== undefined) {
      return Promise.resolve(next);
    }
    return new Promise<T>((resolve) => {
      this.waiters.push(resolve);
    });
  }

  size(): number {
    return this.items.length;
  }
}
