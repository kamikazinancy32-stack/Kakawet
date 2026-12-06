/**
 * AppError is an error we throw ON PURPOSE with an HTTP status and a stable
 * machine-readable `code`. The error-handler middleware turns it into JSON:
 *
 *   { "error": { "code": "ODD_PARTICIPANT_COUNT", "message": "There are currently 7 ..." } }
 *
 * The Angular app can show `message` to the user and branch on `code`.
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const badRequest = (code: string, message: string, details?: unknown) =>
  new AppError(400, code, message, details);
export const unauthorized = (message = 'Please sign in to continue.') =>
  new AppError(401, 'UNAUTHENTICATED', message);
export const forbidden = (message = 'You do not have permission to do that.') =>
  new AppError(403, 'FORBIDDEN', message);
/**
 * We use 404 (not 403) when a user asks for something in a group they don't
 * belong to - so outsiders cannot even confirm that a private group/event exists.
 */
export const notFound = (what = 'Resource') => new AppError(404, 'NOT_FOUND', `${what} not found.`);
export const conflict = (code: string, message: string) => new AppError(409, code, message);
