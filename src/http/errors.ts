import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ErrorCode, ErrorDetail, Meta } from "../schemas.ts";

export type { ErrorCode, ErrorDetail, Meta } from "../schemas.ts";

interface ApiErrorOptions {
  details?: ErrorDetail[];
  headers?: Record<string, string>;
  cause?: unknown;
}

export class ApiError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: ErrorCode;
  readonly details?: ErrorDetail[];
  readonly headers?: Record<string, string>;

  constructor(
    status: ContentfulStatusCode,
    code: ErrorCode,
    message: string,
    options: ApiErrorOptions = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = options.details;
    this.headers = options.headers;
  }
}

export function errorBody(
  code: ErrorCode,
  message: string,
  details?: ErrorDetail[],
) {
  return {
    success: false as const,
    error: {
      code,
      message,
      ...(details && details.length > 0 ? { details } : {}),
    },
  };
}

export function ok<T>(data: T, meta?: Meta) {
  return meta
    ? { success: true as const, data, meta }
    : { success: true as const, data };
}
