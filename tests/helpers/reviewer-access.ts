/** Stand-in for src/lib/support-access in workflow tests: every call runs as an
 * authorised reviewer on stored data, without an identity database.
 * The real access rules are covered by tests/access-isolation.test.ts. */
export const asReviewer = <T>(_request: Request, work: (actor: string) => Promise<T>) => work("public-demo-reviewer");
export const asIntake = <T>(_request: Request, _body: unknown, work: () => Promise<T>) => work();
export const asTicket = <T>(_request: Request, _id: string, work: (viewer: { reviewer: boolean }) => Promise<T>) =>
  work({ reviewer: true });
export const forViewer = <T>(row: T) => row;
