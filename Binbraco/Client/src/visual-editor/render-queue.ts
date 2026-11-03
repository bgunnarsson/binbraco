export type Render = { seq: number; url: string };

/**
 * Which render the page may be sent. Nothing goes before the page's first `hello`. A page that
 * renders by reloading gets one render at a time: the document that got it cannot answer, and
 * anything sent while it reloads is lost, so the reloaded page's `hello` completes it and the
 * latest render asked for meanwhile goes next.
 */
export class RenderQueue {
  #seq = 0;
  #reloads = false;
  #waitingForHello = true;
  #next?: string;

  /** The render to send now, or undefined when it has to wait for the page. */
  request(url: string): Render | undefined {
    if (this.#waitingForHello) {
      this.#next = url;
      return undefined;
    }

    this.#waitingForHello = this.#reloads;
    return { seq: ++this.#seq, url };
  }

  /** Whether a page that renders by reloading has been sent a render and has not said hello since. */
  get reloading() {
    return this.#reloads && this.#waitingForHello && this.#seq > 0;
  }

  /** The page has said hello. True when that completes a render the page reloaded for. */
  connect(reloads: boolean) {
    const reloaded = this.#waitingForHello && this.#seq > 0;
    this.#reloads = reloads;
    this.#waitingForHello = false;
    return reloaded;
  }

  /** The page has reported `rendered`. True when it is the latest render, the only one that counts. */
  rendered(seq: number) {
    if (seq !== this.#seq) {
      return false;
    }

    this.#waitingForHello = false;
    return true;
  }

  /** The render asked for while the page could not take one, if it can now. */
  next(): Render | undefined {
    const url = this.#next;
    this.#next = undefined;
    return url === undefined ? undefined : this.request(url);
  }
}
