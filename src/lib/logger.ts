/** Diagnostics never contain console arguments, access links or query parameters. */
import { getPublicApiBaseUrl } from '@/lib/env';
import { readConsent, subscribeConsent } from '@/lib/consent';

interface LogEntry {
  type: 'error';
  message: 'console.error' | 'error' | 'unhandledrejection';
  timestamp: string;
  url: string;
}

class ConsoleLogger {
  private logs: LogEntry[] = [];
  private maxLogs = 100;
  private backendUrl = getPublicApiBaseUrl();

  constructor() {
    this.initializeLogger();
  }

  private initializeLogger() {
    if (typeof window === 'undefined' || process.env.NODE_ENV === 'development') {
      return;
    }

    const originalError = console.error;
    console.error = (...args: unknown[]) => {
      originalError(...args);
      this.captureLog('console.error');
    };
    window.addEventListener('error', () => this.captureLog('error'));
    window.addEventListener('unhandledrejection', () => this.captureLog('unhandledrejection'));
    subscribeConsent(() => { if (!readConsent()?.analytics) this.clearLogs(); });
  }

  private captureLog(message: LogEntry['message']) {
    if (!readConsent()?.analytics) return;
    const entry: LogEntry = {
      type: 'error',
      message,
      timestamp: new Date().toISOString(),
      url: window.location.origin,
    };

    this.logs.push(entry);

    // Keep only last N logs
    if (this.logs.length > this.maxLogs) {
      this.logs = this.logs.slice(-this.maxLogs);
    }

    void this.sendToBackend([entry]);
  }

  private async sendToBackend(entries: LogEntry[]) {
    if (!entries.length || !readConsent()?.analytics) return;
    try {
      await fetch(`${this.backendUrl}/api/logs/`, {
        method: 'POST',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        headers: {
          'Content-Type': 'application/json',
          'X-IK-Analytics': '1',
        },
        // The API timestamps receipt using the portal's time zone.
        body: JSON.stringify({ logs: entries.map(({ type, message, url }) => ({ type, message, url })) }),
      });
    } catch { /* Do not report the logger's own failures. */ }
  }

  public getLogs(): LogEntry[] {
    return this.logs.map(entry => ({ ...entry }));
  }

  public downloadLogs() {
    const text = this.logs
      .map(
        (l) =>
          `[${l.timestamp}] ${l.type.toUpperCase()}: ${JSON.stringify(l.message)}`
      )
      .join('\n');

    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `logs-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  public clearLogs() {
    this.logs = [];
  }

  public sendAllLogs() {
    this.sendToBackend(this.logs);
  }
}

// Create singleton instance
const logger = new ConsoleLogger();

// Expose to window for manual access
if (typeof window !== 'undefined') {
  (window as any).logger = {
    getLogs: () => logger.getLogs(),
    downloadLogs: () => logger.downloadLogs(),
    clearLogs: () => logger.clearLogs(),
    sendAllLogs: () => logger.sendAllLogs(),
  };
}

export default logger;
