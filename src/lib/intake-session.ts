import { requireIdentitySession } from "./identity-auth";

const sessions = new WeakMap<Request, ReturnType<typeof requireIdentitySession>>();
/** Choosing where a new request is stored and checking its sender are one decision,
 * so both use one reading of the session. Every other check reads it again. */
export function intakeSession(request: Request) {
  const session = sessions.get(request) ?? requireIdentitySession(request);
  sessions.set(request, session);
  return session;
}
