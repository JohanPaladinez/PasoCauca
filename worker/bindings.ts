export interface Result<T> {
  results: T[];
  meta: { changes: number };
}
export interface Statement {
  bind(...values: (string | number | null)[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<Result<T>>;
  run(): Promise<Result<unknown>>;
}
export interface Database {
  prepare(query: string): Statement;
  batch<T = unknown>(statements: Statement[]): Promise<Result<T>[]>;
}
export interface Bucket {
  get(key: string): Promise<{
    body: ReadableStream<Uint8Array>;
    httpMetadata?: { contentType?: string };
  } | null>;
  put(key: string, data: ArrayBuffer, options: { httpMetadata: { contentType: string } }): Promise<unknown>;
  delete(key: string): Promise<unknown>;
}
export interface Env {
  DB: Database;
  BUCKET: Bucket;
  PASO_ADMIN_CREDENTIAL?: string;
}
export interface Execution {
  waitUntil(promise: Promise<unknown>): void;
}
