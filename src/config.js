import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 3001),
  databaseUrl: process.env.DATABASE_URL || 'postgres://scidata:scidata_dev_password@localhost:5432/scidata',
  subCenterApiKey: process.env.SUBCENTER_API_KEY || 'geo-spatial-internal-key-2026',
  importSourceFile: process.env.IMPORT_SOURCE_FILE || 'nnu_geodata_all.json',
  importFetchApi: String(process.env.IMPORT_FETCH_API ?? 'true').toLowerCase() !== 'false',
  importApiDelayMs: Number(process.env.IMPORT_API_DELAY_MS || 250),
  importApiTimeoutMs: Number(process.env.IMPORT_API_TIMEOUT_MS || 20000),
  importApiRetries: Number(process.env.IMPORT_API_RETRIES || 3),
  importPauseOnRateLimitMs: Number(process.env.IMPORT_PAUSE_ON_RATE_LIMIT_MS || 300000),
  importMaxConsecutiveFailures: Number(process.env.IMPORT_MAX_CONSECUTIVE_FAILURES || 10),
  importSkipExisting: String(process.env.IMPORT_SKIP_EXISTING ?? 'true').toLowerCase() !== 'false',
  importStopOnError: String(process.env.IMPORT_STOP_ON_ERROR ?? 'false').toLowerCase() === 'true',
  importFailedLog: process.env.IMPORT_FAILED_LOG || './import-logs/nnu-import-failures.jsonl',
};
