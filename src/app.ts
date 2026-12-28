import { OpenAPIHono } from "@hono/zod-openapi";
import { Scalar } from "@scalar/hono-api-reference";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { timeout } from "hono/timeout";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { loadConfig, type AppConfig } from "./config.ts";
import { GaanaClient } from "./gaana/client.ts";
import { GaanaService } from "./gaana/service.ts";
import {
  ApiError,
  errorBody,
  type ErrorCode,
  type ErrorDetail,
} from "./http/errors.ts";
import {
  createAuthMiddleware,
  createRateLimiter,
  requestId,
} from "./http/middleware.ts";
import { createLogger, type Logger } from "./logger.ts";
import { registerRoutes } from "./routes.ts";
import { APP_NAME, APP_VERSION } from "./version.ts";

export interface AppDependencies {
  config?: AppConfig;
  logger?: Logger;
  service?: GaanaService;
}

const HTTP_ERRORS = {
  400: { code: "VALIDATION_ERROR", message: "Invalid request" },
  401: { code: "UNAUTHORIZED", message: "Unauthorized" },
  404: { code: "NOT_FOUND", message: "Route not found" },
  429: { code: "RATE_LIMITED", message: "Too many requests" },
  504: { code: "REQUEST_TIMEOUT", message: "Request timed out" },
} as const satisfies Partial<
  Record<ContentfulStatusCode, { code: ErrorCode; message: string }>
>;

type KnownHttpStatus = keyof typeof HTTP_ERRORS;

function httpError(status: ContentfulStatusCode) {
  return (
    HTTP_ERRORS[status as KnownHttpStatus] ?? {
      code:
        status >= 500
          ? ("INTERNAL_ERROR" as const)
          : ("VALIDATION_ERROR" as const),
      message: status >= 500 ? "Internal server error" : "Request failed",
    }
  );
}

function validationDetails(
  target: string,
  issues: { path: PropertyKey[]; message: string }[],
): ErrorDetail[] {
  return issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.map(String).join(".") : target,
    message: issue.message,
  }));
}

export function createApp(dependencies: AppDependencies = {}) {
  const config = dependencies.config ?? loadConfig();
  const logger = dependencies.logger ?? createLogger(config.logLevel);
  const service =
    dependencies.service ??
    new GaanaService(
      new GaanaClient({
        deviceId: config.gaanaDeviceId,
        timeoutMs: config.upstreamTimeoutMs,
      }),
    );

  const app = new OpenAPIHono({
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json(
          errorBody(
            "VALIDATION_ERROR",
            "Invalid request",
            validationDetails(result.target, result.error.issues),
          ),
          400,
        );
      }
    },
  });

  app.use("*", requestId);

  app.use("*", async (c, next) => {
    const started = performance.now();
    await next();
    logger.info("request", {
      requestId: c.get("requestId"),
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      durationMs: Math.round((performance.now() - started) * 10) / 10,
    });
  });

  app.use("*", secureHeaders());
  app.use(
    "*",
    cors({
      origin: config.corsOrigin,
      allowMethods: ["GET", "OPTIONS"],
      allowHeaders: [
        "Authorization",
        "Content-Type",
        "X-API-Key",
        "X-Request-Id",
      ],
      exposeHeaders: [
        "X-Request-Id",
        "RateLimit-Limit",
        "RateLimit-Remaining",
        "RateLimit-Reset",
        "Retry-After",
      ],
      maxAge: 86_400,
    }),
  );

  app.use(
    "/api/*",
    timeout(
      config.requestTimeoutMs,
      () => new HTTPException(504, { message: "Request timed out" }),
    ),
  );
  app.use("/api/*", createRateLimiter(config));

  const auth = createAuthMiddleware(config.apiKeys);
  if (auth) {
    app.use("/api/*", auth);
  }

  registerRoutes(app, service);

  app.doc31("/openapi.json", {
    openapi: "3.1.0",
    info: {
      title: "Gaana API",
      version: APP_VERSION,
      description:
        "Unofficial REST API for Gaana. Successful responses are wrapped in `{ success: true, data, meta? }`; errors use `{ success: false, error }`.",
      license: {
        name: "AGPL-3.0-or-later",
        url: "https://www.gnu.org/licenses/agpl-3.0.html",
      },
    },
    tags: [
      { name: "System", description: "Health and metadata" },
      { name: "Search", description: "Search Gaana" },
      { name: "Songs", description: "Song details and streams" },
      { name: "Albums", description: "Album details and listings" },
      { name: "Playlists", description: "Playlist details" },
      { name: "Artists", description: "Artist details and tracks" },
      { name: "Discovery", description: "Trending, charts, and new releases" },
      { name: "Lyrics", description: "Lyrics listings and details" },
    ],
  });

  app.get(
    "/docs",
    Scalar({
      url: "/openapi.json",
      pageTitle: `${APP_NAME} API Reference`,
    }),
  );

  app.notFound((c) => c.json(errorBody("NOT_FOUND", "Route not found"), 404));

  app.onError((error, c) => {
    const id = c.get("requestId");
    if (id) {
      c.header("X-Request-Id", id);
    }
    c.header("X-Content-Type-Options", "nosniff");

    if (error instanceof ApiError) {
      for (const [name, value] of Object.entries(error.headers ?? {})) {
        c.header(name, value);
      }
      if (error.status >= 500) {
        logger.error("request failed", {
          requestId: id,
          code: error.code,
          status: error.status,
          message: error.message,
          cause: error.cause instanceof Error ? error.cause.message : undefined,
        });
      }
      return c.json(
        errorBody(error.code, error.message, error.details),
        error.status,
      );
    }

    if (error instanceof HTTPException) {
      const status = error.status as ContentfulStatusCode;
      const { code, message } = httpError(status);
      return c.json(errorBody(code, error.message || message), status);
    }

    logger.error("unhandled error", {
      requestId: id,
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });
    return c.json(errorBody("INTERNAL_ERROR", "Internal server error"), 500);
  });

  return { app, config, logger };
}
