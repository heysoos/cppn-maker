// Small helpers for pictures that follow a control while it is dragged.

/** Which picture each canvas shows. A canvas has one name at a time, so a canvas moved to another
 *  picture (the large preview when another draw is picked) stops getting the old one's frames. */
export class PictureTargets<E> {
  private names = new Map<E, string>();
  constructor(private alive: (el: E) => boolean = () => true) {}

  attach(el: E, name: string): void {
    this.names.set(el, name);
  }

  targets(name: string): E[] {
    const out: E[] = [];
    for (const [el, n] of this.names) {
      if (!this.alive(el)) this.names.delete(el);
      else if (n === name) out.push(el);
    }
    return out;
  }
}

/** One request out at a time; while it is out, only the newest waiting request is kept and is sent
 *  the moment the answer comes back. A drag then updates as fast as the engine can draw. */
export class Paced<T> {
  private busy = false;
  private waiting: { item: T } | null = null;
  constructor(private sendNow: (item: T) => void) {}

  ask(item: T): void {
    if (this.busy) {
      this.waiting = { item };
      return;
    }
    this.busy = true;
    this.sendNow(item);
  }

  done(): void {
    const next = this.waiting;
    this.waiting = null;
    if (next) this.sendNow(next.item);
    else this.busy = false;
  }
}
