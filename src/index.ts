import { serve as serveNode } from "@hono/node-server";
import { createApp } from "./app.ts";
import { detectRuntime } from "./version.ts";

interface BunServer {
  port?: number;
  stop(closeActiveConnections?: boolean): void | Promise<void>;
}

interface BunRuntime {
  serve(options: {
    port: number;
    hostname: string;
    fetch: (
      request: Request,
      server: { requestIP(request: Request): { address?: string } | null },
    ) => Response | Promise<Response>;
  }): BunServer;
}

interface DenoServer {
  shutdown(): Promise<void>;
}

interface DenoRuntime {
  serve(
    options: {
      port: number;
      hostname: string;
      onListen?: (address: { port: number }) => void;
    },
    handler: (
      request: Request,
      info?: { remoteAddr?: { hostname?: string } },
    ) => Response | Promise<Response>,
  ): DenoServer;
  addSignalListener(signal: string, listener: () => void): void;
  exit(code: number): never;
}

interface ProcessRuntime {
  once(event: string, listener: () => void): void;
  exitCode?: number;
}

const globals = globalThis as {
  Bun?: BunRuntime;
  Deno?: DenoRuntime;
  process?: ProcessRuntime;
};

const { app, config, logger } = createApp();
const runtime = detectRuntime();

async function main(): Promise<void> {
  if (globals.Bun) {
    const server = globals.Bun.serve({
      port: config.port,
      hostname: config.host,
      fetch: (request, bunServer) =>
        app.fetch(request, {
          requestIP: (input: Request) => bunServer.requestIP(input),
        }),
    });
    logger.info("server listening", {
      runtime,
      host: config.host,
      port: server.port ?? config.port,
      env: config.nodeEnv,
    });

    let closing = false;
    const shutdown = async (signal: string) => {
      if (closing) {
        return;
      }
      closing = true;
      logger.info("shutting down", { signal });
      await server.stop();
    };
    process?.once?.("SIGINT", () => void shutdown("SIGINT"));
    process?.once?.("SIGTERM", () => void shutdown("SIGTERM"));
    return;
  }

  if (globals.Deno) {
    const deno = globals.Deno;
    const server = deno.serve(
      {
        port: config.port,
        hostname: config.host,
        onListen: ({ port }) => {
          logger.info("server listening", {
            runtime,
            host: config.host,
            port,
            env: config.nodeEnv,
          });
        },
      },
      (request, info) =>
        app.fetch(request, {
          requestIP: () => ({ address: info?.remoteAddr?.hostname }),
        }),
    );

    let closing = false;
    const shutdown = async (signal: string) => {
      if (closing) {
        return;
      }
      closing = true;
      logger.info("shutting down", { signal });
      await server.shutdown();
    };
    deno.addSignalListener("SIGINT", () => void shutdown("SIGINT"));
    deno.addSignalListener("SIGTERM", () => void shutdown("SIGTERM"));
    return;
  }

  const server = serveNode(
    {
      fetch: app.fetch,
      port: config.port,
      hostname: config.host,
    },
    (info) => {
      logger.info("server listening", {
        runtime,
        host: config.host,
        port: info.port,
        env: config.nodeEnv,
      });
    },
  );

  let closing = false;
  const shutdown = (signal: string) => {
    if (closing) {
      return;
    }
    closing = true;
    logger.info("shutting down", { signal });
    server.close((error) => {
      if (error) {
        logger.error("shutdown failed", { message: error.message });
      }
    });
  };
  globals.process?.once?.("SIGINT", () => shutdown("SIGINT"));
  globals.process?.once?.("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((error: unknown) => {
  logger.error("server failed", {
    message: error instanceof Error ? error.message : String(error),
  });
  if (globals.Deno) {
    globals.Deno.exit(1);
  }
  if (globals.process) {
    globals.process.exitCode = 1;
  }
});
