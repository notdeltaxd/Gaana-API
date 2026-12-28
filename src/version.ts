export const APP_NAME = "gaana-api";
export const APP_VERSION = "3.0.0";

export function detectRuntime(): string {
  const runtime = globalThis as {
    Bun?: unknown;
    Deno?: { version?: { deno?: string } };
    process?: { versions?: { bun?: string; node?: string } };
  };

  if (runtime.Bun) {
    return `bun ${runtime.process?.versions?.bun ?? "unknown"}`;
  }
  if (runtime.Deno) {
    return `deno ${runtime.Deno.version?.deno ?? "unknown"}`;
  }
  return `node ${runtime.process?.versions?.node ?? "unknown"}`;
}
