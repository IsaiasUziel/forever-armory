import type { TopSearch } from '../shared/types';

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryAfterSeconds?: number,
    public limit?: string,
    public suggestions?: TopSearch[],
  ) {
    super(message);
  }
}
