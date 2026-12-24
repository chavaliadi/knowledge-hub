export interface ValidationErrorDetail {
  path: string;
  message: string;
}

export interface ApiErrorBody {
  error: string;
  details?: ValidationErrorDetail[];
}

export function formatValidationError(details: ValidationErrorDetail[]): ApiErrorBody {
  return {
    error: 'Validation failed',
    details,
  };
}

export function formatApiError(message: string, details?: ValidationErrorDetail[]): ApiErrorBody {
  return details ? { error: message, details } : { error: message };
}

export function getErrorMessage(err: unknown, fallback = 'Internal server error'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err.trim()) return err;
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  return fallback;
}

