/// <reference types="node" />

export type SQLInputValue =
  | null
  | number
  | bigint
  | string
  | ArrayBuffer
  | NodeJS.ArrayBufferView

export type SQLOutputValue = null | number | bigint | string | ArrayBuffer

export interface DatabaseSyncOptions {
  open?: boolean
  readOnly?: boolean
  enableForeignKeyConstraints?: boolean
  enableDoubleQuotedStringLiterals?: boolean
  timeout?: number
}

export interface StatementResultingChanges {
  lastInsertRowid: number | bigint
  changes: number | bigint
}

export interface StatementColumnMetadata {
  column: string | null
  database: string | null
  name: string | null
  table: string | null
  type: string | null
}

export type NamedParameters = Record<string, SQLInputValue>
export type StatementRow = Record<string, SQLOutputValue> | SQLOutputValue[]

export class DatabaseSync {
  constructor(location: string, options?: DatabaseSyncOptions)
  open(): void
  close(): void
  exec(sql: string): void
  prepare(sql: string): StatementSync
  location(databaseName?: string): string | null
}

export class StatementSync {
  private constructor()
  run(...anonymousParameters: SQLInputValue[]): StatementResultingChanges
  run(namedParameters: NamedParameters, ...anonymousParameters: SQLInputValue[]): StatementResultingChanges
  get(...anonymousParameters: SQLInputValue[]): StatementRow | undefined
  get(namedParameters: NamedParameters, ...anonymousParameters: SQLInputValue[]): StatementRow | undefined
  all(...anonymousParameters: SQLInputValue[]): StatementRow[]
  all(namedParameters: NamedParameters, ...anonymousParameters: SQLInputValue[]): StatementRow[]
  columns(): StatementColumnMetadata[]
  setReadBigInts(enabled: boolean): void
  setReturnArrays(enabled: boolean): void
  setAllowBareNamedParameters(enabled: boolean): void
  setAllowUnknownNamedParameters(enabled: boolean): void
}

export class DatabaseAsync {
  constructor(location: string, options?: DatabaseSyncOptions)
  open(): Promise<void>
  close(): Promise<void>
  exec(sql: string): Promise<void>
  prepare(sql: string): Promise<StatementAsync>
  location(databaseName?: string): Promise<string | null>
}

export class StatementAsync {
  private constructor(statement: StatementSync)
  run(...anonymousParameters: SQLInputValue[]): Promise<StatementResultingChanges>
  run(namedParameters: NamedParameters, ...anonymousParameters: SQLInputValue[]): Promise<StatementResultingChanges>
  get(...anonymousParameters: SQLInputValue[]): Promise<StatementRow | undefined>
  get(namedParameters: NamedParameters, ...anonymousParameters: SQLInputValue[]): Promise<StatementRow | undefined>
  all(...anonymousParameters: SQLInputValue[]): Promise<StatementRow[]>
  all(namedParameters: NamedParameters, ...anonymousParameters: SQLInputValue[]): Promise<StatementRow[]>
  columns(): Promise<StatementColumnMetadata[]>
  setReadBigInts(enabled: boolean): Promise<void>
  setReturnArrays(enabled: boolean): Promise<void>
  setAllowBareNamedParameters(enabled: boolean): Promise<void>
  setAllowUnknownNamedParameters(enabled: boolean): Promise<void>
}
