// Stand-ins for packages that need a server. The one-file build has no database
// address and no AI key, so none of these constructors can be reached.
function unavailable(name: string) { return class { constructor() { throw new Error(`${name} is not part of the one-file preview.`); } }; }
export class MongoClient extends unavailable("MongoDB") {}
export class MongoServerError extends Error { code = 0; }
export default class OpenAI extends unavailable("OpenAI") {}

export const NextResponse = { json: (body: unknown, init?: ResponseInit) => Response.json(body, init) };

import employees from "../../data/employees.csv?raw";
export const readFileSync = () => employees;
export const join = (...parts: string[]) => parts.join("/");
export const path = { join };
