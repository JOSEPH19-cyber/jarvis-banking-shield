export class ApiError extends Error {
  constructor(
    message: string,
    public status: number | null = null,
    public kind: 'network' | 'http' | 'not_found' | 'not_implemented' = 'http',
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Erreur inconnue.';
}
