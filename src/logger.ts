export type LogLevel = 'error' | 'warn' | 'info' | 'debug';

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
};

export interface Logger {
  error(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  debug(message: string, meta?: Record<string, unknown>): void;
}

/**
 * Writes structured JSON logs exclusively to stderr so stdio MCP JSON-RPC
 * frames on stdout are never corrupted.
 */
export function createLogger(level: LogLevel = 'info'): Logger {
  const threshold = LEVEL_PRIORITY[level];

  const write = (entryLevel: LogLevel, message: string, meta?: Record<string, unknown>): void => {
    if (LEVEL_PRIORITY[entryLevel] > threshold) {
      return;
    }
    const record: Record<string, unknown> = {
      timestamp: new Date().toISOString(),
      level: entryLevel,
      message,
    };
    if (meta && Object.keys(meta).length > 0) {
      record.meta = meta;
    }
    process.stderr.write(`${JSON.stringify(record)}\n`);
  };

  return {
    error: (message, meta) => write('error', message, meta),
    warn: (message, meta) => write('warn', message, meta),
    info: (message, meta) => write('info', message, meta),
    debug: (message, meta) => write('debug', message, meta),
  };
}
