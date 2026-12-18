/** Listeners told after something changed; a listener's throw never reaches the writer or the rest. */
export class ChangeListeners {
  private readonly listeners = new Set<() => void>()

  on(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** `notify`, then every listener. */
  after<T>(notify: (value: T) => void): (value: T) => void {
    return (value) => {
      notify(value)
      for (const listener of this.listeners) {
        try {
          listener()
        } catch (error) {
          console.warn('[runtime] a change listener failed', error)
        }
      }
    }
  }
}
