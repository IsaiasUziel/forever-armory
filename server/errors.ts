export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryAfterSeconds?: number,
    /** Which limit was hit, so clients can explain it in their language. */
    public limit?: string,
  ) {
    super(message);
  }
}
