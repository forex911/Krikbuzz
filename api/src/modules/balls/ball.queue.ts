export class MatchQueue {
  private readonly tails = new Map<string, Promise<void>>();

  enqueue<T>(matchId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(matchId) ?? Promise.resolve();
    const result = previous.then(task, task);
    const nextTail = result.then(
      () => undefined,
      () => undefined,
    );
    this.tails.set(matchId, nextTail);

    void nextTail.then(() => {
      if (this.tails.get(matchId) === nextTail) {
        this.tails.delete(matchId);
      }
    });

    return result;
  }
}
