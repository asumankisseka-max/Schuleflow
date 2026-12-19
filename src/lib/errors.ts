export class AppError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status = 500, code?: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = new.target.name;
    this.status = status;
    this.code = code;
  }
}

export class ValidationAppError extends AppError {
  constructor(message: string, code?: string) {
    super(message, 400, code);
  }
}

export class PermissionError extends AppError {
  constructor(message: string, code?: string) {
    super(message, 403, code);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string, code?: string) {
    super(message, 404, code);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, code?: string) {
    super(message, 409, code);
  }
}

export class QuotaExceededError extends AppError {
  constructor(message: string, code = 'QUOTA_EXCEEDED') {
    super(message, 402, code);
  }
}
