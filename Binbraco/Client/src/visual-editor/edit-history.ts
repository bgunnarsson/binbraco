const LIMIT = 100;

/** Undo and redo over whole-document snapshots, which are cheap because values are immutable. */
export class EditHistory<T> {
  #past: Array<T> = [];
  #future: Array<T> = [];
  #current?: T;

  get canUndo() {
    return this.#past.length > 0;
  }

  get canRedo() {
    return this.#future.length > 0;
  }

  record(snapshot: T) {
    if (this.#current !== undefined && JSON.stringify(this.#current) === JSON.stringify(snapshot)) {
      return;
    }

    if (this.#current !== undefined) {
      this.#past = [...this.#past, this.#current].slice(-LIMIT);
      this.#future = [];
    }
    this.#current = snapshot;
  }

  undo() {
    const previous = this.#past[this.#past.length - 1];
    if (previous === undefined) {
      return undefined;
    }

    this.#past = this.#past.slice(0, -1);
    this.#future = [this.#current!, ...this.#future];
    this.#current = previous;
    return previous;
  }

  redo() {
    const next = this.#future[0];
    if (next === undefined) {
      return undefined;
    }

    this.#future = this.#future.slice(1);
    this.#past = [...this.#past, this.#current!];
    this.#current = next;
    return next;
  }
}
