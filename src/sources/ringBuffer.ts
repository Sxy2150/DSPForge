export class RingBuffer {
  private readonly buf: Float64Array;
  private writeIndex = 0;
  private count = 0;

  constructor(public readonly capacity: number) {
    if (capacity <= 0) {
      throw new Error('RingBuffer capacity must be positive');
    }
    this.buf = new Float64Array(capacity);
  }

  get length(): number {
    return this.count;
  }

  push(value: number): void {
    this.buf[this.writeIndex] = value;
    this.writeIndex = (this.writeIndex + 1) % this.capacity;
    if (this.count < this.capacity) {
      this.count++;
    }
  }

  pushBatch(values: ArrayLike<number>): void {
    for (let i = 0; i < values.length; i++) {
      this.push(values[i]);
    }
  }

  clear(): void {
    this.writeIndex = 0;
    this.count = 0;
  }

  toFloat64Array(): Float64Array {
    const out = new Float64Array(this.count);
    if (this.count === 0) return out;

    const start = (this.writeIndex - this.count + this.capacity) % this.capacity;
    const firstChunk = Math.min(this.count, this.capacity - start);
    out.set(this.buf.subarray(start, start + firstChunk), 0);
    if (firstChunk < this.count) {
      out.set(this.buf.subarray(0, this.count - firstChunk), firstChunk);
    }
    return out;
  }
}
