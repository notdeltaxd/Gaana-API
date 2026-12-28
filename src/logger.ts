import type { AppConfig } from "./config.ts";

export type LogLevel = AppConfig["logLevel"];
type LogFields = Record<string, unknown>;

export interface Logger {
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
}

const severity = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
} satisfies Record<LogLevel, number>;

export function createLogger(level: LogLevel): Logger {
  const write = (
    entryLevel: Exclude<LogLevel, "silent">,
    message: string,
    fields: LogFields = {},
  ) => {
    if (severity[entryLevel] < severity[level]) {
      return;
    }

    const line = JSON.stringify({
      time: new Date().toISOString(),
      level: entryLevel,
      message,
      ...fields,
    });

    if (entryLevel === "error") {
      console.error(line);
    } else {
      console.log(line);
    }
  };

  return {
    debug: (message, fields) => write("debug", message, fields),
    info: (message, fields) => write("info", message, fields),
    warn: (message, fields) => write("warn", message, fields),
    error: (message, fields) => write("error", message, fields),
  };
}
