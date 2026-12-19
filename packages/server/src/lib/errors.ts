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
