import { DEFAULT_CATEGORY_TREE, currentDate, currentMonth, currentTime, pad2, shiftMonth } from './model'
import type { Account, Category, CategoryType, LedgerRecord, RecordType, Transfer } from './model'
import { readStorageString, writeStorageString } from '../storage'

let database: any = null
let sqliteModule: any = null
let initPromise: Promise<void> | null = null
let databasePath = ''
let initError = ''

const ADJUST_CATEGORY = '账户调整'
const ADJUST_ICON = '调'
const ADJUST_COLOR = '#6C63FF'

// 当前 App 支持的数据库结构版本。新增表结构变更时 +1，并追加一条 MIGRATIONS。
const DB_VERSION = 2

const CREATE_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS ledger_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    amount INTEGER NOT NULL,
    category TEXT NOT NULL,
    icon TEXT NOT NULL,
    color TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    account TEXT NOT NULL DEFAULT '',
    account_id INTEGER NOT NULL DEFAULT 0,
    occurred_at TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS ledger_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    icon TEXT NOT NULL,
    color TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0,
    parent_id INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    UNIQUE(name, type)
  );
  CREATE TABLE IF NOT EXISTS ledger_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    balance INTEGER NOT NULL DEFAULT 0,
    icon TEXT NOT NULL DEFAULT '账',
    color TEXT NOT NULL DEFAULT '#6C63FF',
    is_default INTEGER NOT NULL DEFAULT 0,
    parent_id INTEGER NOT NULL DEFAULT 0,
    is_group INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS ledger_budgets (
    month TEXT PRIMARY KEY,
    amount INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS ledger_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS ledger_transfers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    amount INTEGER NOT NULL,
    category TEXT NOT NULL DEFAULT '转账',
    from_account_id INTEGER NOT NULL,
    from_account TEXT NOT NULL,
    to_account_id INTEGER NOT NULL,
    to_account TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    occurred_at TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
`

// 每条迁移都是幂等的：可以重复执行，不会因列/索引已存在而失败。
const MIGRATIONS: Record<number, string[]> = {
  1: [
    CREATE_SCHEMA_SQL,
    "ALTER TABLE ledger_records ADD COLUMN type TEXT NOT NULL DEFAULT 'expense'",
    "ALTER TABLE ledger_records ADD COLUMN amount INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_records ADD COLUMN category TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE ledger_records ADD COLUMN icon TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE ledger_records ADD COLUMN color TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE ledger_records ADD COLUMN note TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE ledger_records ADD COLUMN account TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE ledger_records ADD COLUMN account_id INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_records ADD COLUMN occurred_at TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE ledger_records ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_records ADD COLUMN reimburse_status INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_records ADD COLUMN reimburse_ref_id INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_categories ADD COLUMN name TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE ledger_categories ADD COLUMN type TEXT NOT NULL DEFAULT 'expense'",
    "ALTER TABLE ledger_categories ADD COLUMN icon TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE ledger_categories ADD COLUMN color TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE ledger_categories ADD COLUMN is_default INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_categories ADD COLUMN parent_id INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_categories ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_accounts ADD COLUMN name TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE ledger_accounts ADD COLUMN balance INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_accounts ADD COLUMN icon TEXT NOT NULL DEFAULT '账'",
    "ALTER TABLE ledger_accounts ADD COLUMN color TEXT NOT NULL DEFAULT '#6C63FF'",
    "ALTER TABLE ledger_accounts ADD COLUMN is_default INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_accounts ADD COLUMN parent_id INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_accounts ADD COLUMN is_group INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_budgets ADD COLUMN amount INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_meta ADD COLUMN value TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE ledger_transfers ADD COLUMN amount INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_transfers ADD COLUMN from_account_id INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_transfers ADD COLUMN from_account TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE ledger_transfers ADD COLUMN to_account_id INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE ledger_transfers ADD COLUMN to_account TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE ledger_transfers ADD COLUMN note TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE ledger_transfers ADD COLUMN occurred_at TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE ledger_transfers ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0",
    "CREATE INDEX IF NOT EXISTS idx_ledger_records_occurred_at ON ledger_records(occurred_at DESC)"
  ],
  2: [
    "ALTER TABLE ledger_transfers ADD COLUMN category TEXT NOT NULL DEFAULT '转账'"
  ]
}

export interface FrequentCategory extends Category {
  useCount: number
}

export function getDatabaseError(): string {
  return initError
}

// 断开连接，下一次调用 initDatabase 会重新加载原生库并打开数据库
export function resetDatabaseConnection(): void {
  try {
    if (database != null) database.close()
  } catch (error) {
    console.error('关闭数据库失败', error)
  }
  database = null
  initPromise = null
  initError = ''
}

async function loadSqliteModule(): Promise<any> {
  try {
    return await uni.loadUasm('uni_modules/uni-sqlite')
  } catch (error) {
    console.error('加载 sqlite 原生库失败，重试一次', error)
    return await uni.loadUasm('uni_modules/uni-sqlite')
  }
}

const DB_FILE_NAME = 'xiaohebao.db'
// 兼容旧版安装包遗留的数据库文件名，禁止删除，否则老用户数据无法迁移
const LEGACY_DB_FILE_NAME = 'fenli_ledger.db'

// 把 uni 虚拟路径（unifile://usr/ 等）转为 Android 真实绝对路径
function toRealPath(virtualPath: string): string {
  try {
    return uni.convert2AbsFullPath(virtualPath)
  } catch (error) {
    return ''
  }
}

// 只接受 Linux 绝对路径，且排除 APK 内只读的 android_asset 目录
function isWritablePath(path: string): boolean {
  return path.startsWith('/') && path.indexOf('/android_asset/') < 0
}

function dirOf(path: string): string {
  const index = path.lastIndexOf('/')
  return index > 0 ? path.substring(0, index) : path
}

function ensureDir(path: string): void {
  try {
    uni.getFileSystemManager().mkdirSync(path, true)
  } catch (error) {
    // 目录已存在，忽略
  }
}

function fileExists(path: string): boolean {
  try {
    uni.getFileSystemManager().accessSync(path)
    return true
  } catch (error) {
    return false
  }
}

// 按优先级列出可能的数据库路径，逐个尝试打开
function candidateDatabasePaths(): string[] {
  const list: string[] = []
  // #ifdef APP
  const userData = uni.env.USER_DATA_PATH
  if (userData != null && userData.length > 0) {
    const p = toRealPath(`${userData}/${DB_FILE_NAME}`)
    if (isWritablePath(p)) list.push(p)
    const legacy = toRealPath(`${userData}/${LEGACY_DB_FILE_NAME}`)
    if (isWritablePath(legacy)) list.push(legacy)
  }
  const internal = uni.env.ANDROID_INTERNAL_SANDBOX_PATH
  if (internal != null && internal.length > 0) {
    const p = toRealPath(`${internal}/${DB_FILE_NAME}`)
    if (isWritablePath(p)) list.push(p)
    const legacy = toRealPath(`${internal}/${LEGACY_DB_FILE_NAME}`)
    if (isWritablePath(legacy)) list.push(legacy)
  }
  // #endif
  // #ifndef APP
  list.push(DB_FILE_NAME)
  // #endif
  return list
}

// 旧位置有库、新位置没有时，自动迁移一次
function migrateLegacyDatabase(targetPath: string, candidates: string[]): void {
  try {
    if (fileExists(targetPath)) return
    const fs = uni.getFileSystemManager()
    for (let i = 0; i < candidates.length; i++) {
      const path = candidates[i]
      if (path == targetPath || !fileExists(path)) continue
      ensureDir(dirOf(targetPath))
      fs.copyFileSync(path, targetPath)
      console.log(`已迁移旧数据库：${path} -> ${targetPath}`)
      return
    }
  } catch (error) {
    console.error('迁移旧数据库失败', error)
  }
}

function tryOpenDatabase(sqlite: any, path: string): any | null {
  if (!isWritablePath(path)) return null
  ensureDir(dirOf(path))
  try {
    const db: any = new sqlite.DatabaseSync(path)
    db.exec('SELECT 1')
    return db
  } catch (error) {
    console.error(`打开数据库失败：${path}`, error)
    return null
  }
}

function readUserVersion(db: any): number {
  try {
    const row: any = db.prepare('PRAGMA user_version').get()
    if (row == null) return 0
    const value = Number(row['user_version'] ?? 0)
    if (isNaN(value) || value < 0) return 0
    return Math.round(value)
  } catch (error) {
    return 0
  }
}

function writeUserVersion(db: any, version: number): void {
  db.exec(`PRAGMA user_version = ${version}`)
}

function execMigrationSql(db: any, sql: string): void {
  try {
    db.exec(sql)
  } catch (error) {
    const text = `${error}`
    if (text.indexOf('duplicate column name') >= 0 || text.indexOf('already exists') >= 0) return
    throw error
  }
}

// 打开 / 导入 / 切换数据库后都会调用：按版本逐级升级，失败则回滚并恢复升级前备份。
function migrateDatabase(db: any, path: string, existedBefore: boolean): void {
  const from = readUserVersion(db)
  if (from > DB_VERSION) {
    throw new Error(`数据库版本 ${from} 高于当前支持的版本 ${DB_VERSION}，请升级应用后再打开`)
  }
  if (from == DB_VERSION) return
  let backupPath = ''
  if (existedBefore) {
    const dir = getBackupDir()
    ensureDir(dir)
    backupPath = `${dir}/auto_v${from}_${fileStamp()}.db`
    try {
      uni.getFileSystemManager().copyFileSync(path, backupPath)
    } catch (error) {
      console.error('升级前备份数据库失败', error)
    }
  }
  db.exec('BEGIN')
  try {
    for (let version = from + 1; version <= DB_VERSION; version++) {
      const steps = MIGRATIONS[version]
      if (steps == null) continue
      for (let i = 0; i < steps.length; i++) execMigrationSql(db, steps[i])
      writeUserVersion(db, version)
    }
    db.exec('COMMIT')
  } catch (error) {
    try {
      db.exec('ROLLBACK')
    } catch (rollbackError) {
      // 事务可能已回滚，忽略
    }
    try {
      db.close()
    } catch (closeError) {
      // 已关闭，忽略
    }
    if (backupPath.length > 0) {
      try {
        uni.getFileSystemManager().copyFileSync(backupPath, path)
      } catch (restoreError) {
        console.error('恢复升级前数据库失败', restoreError)
      }
    }
    throw error
  }
}

const SCHEMA_REQUIREMENTS: Array<{ table: string, columns: string[] }> = [
  { table: 'ledger_records', columns: ['id', 'type', 'amount', 'category', 'icon', 'color', 'note', 'account', 'account_id', 'occurred_at', 'created_at', 'reimburse_status', 'reimburse_ref_id'] },
  { table: 'ledger_categories', columns: ['id', 'name', 'type', 'icon', 'color', 'is_default', 'parent_id', 'sort_order'] },
  { table: 'ledger_accounts', columns: ['id', 'name', 'balance', 'icon', 'color', 'is_default', 'parent_id', 'is_group'] },
  { table: 'ledger_budgets', columns: ['month', 'amount'] },
  { table: 'ledger_meta', columns: ['key', 'value'] },
  { table: 'ledger_transfers', columns: ['id', 'amount', 'category', 'from_account_id', 'from_account', 'to_account_id', 'to_account', 'note', 'occurred_at', 'created_at'] }
]

function tableColumnNames(db: any, table: string): string[] {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<any>
  const result: string[] = []
  for (let i = 0; i < rows.length; i++) result.push(`${rows[i]['name']}`)
  return result
}

// 迁移后强校验：缺表或缺列视为不兼容，阻止带病启动。
function validateSchema(db: any): boolean {
  for (let i = 0; i < SCHEMA_REQUIREMENTS.length; i++) {
    const item = SCHEMA_REQUIREMENTS[i]
    const tableRows = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`).all(item.table) as Array<any>
    if (tableRows.length == 0) {
      console.error('数据库缺少表', item.table)
      return false
    }
    const columns = tableColumnNames(db, item.table)
    for (let j = 0; j < item.columns.length; j++) {
      if (columns.indexOf(item.columns[j]) < 0) {
        console.error('数据库缺少列', item.table, item.columns[j])
        return false
      }
    }
  }
  return true
}

async function openDatabase(): Promise<void> {
  const sqlite: any = await loadSqliteModule()
  sqliteModule = sqlite
  const candidates = candidateDatabasePaths()
  let opened: any = null
  let chosen = ''
  let chosenExisted = false
  for (let i = 0; i < candidates.length; i++) {
    const path = candidates[i]
    if (!isWritablePath(path)) continue
    migrateLegacyDatabase(path, candidates)
    const existedBefore = fileExists(path)
    const db = tryOpenDatabase(sqlite, path)
    if (db != null) {
      opened = db
      chosen = path
      chosenExisted = existedBefore
      break
    }
  }
  if (opened == null) {
    throw new Error(`无法打开数据库，尝试过：${candidates.join(' | ')}`)
  }
  databasePath = chosen
  database = opened
  migrateDatabase(opened, chosen, chosenExisted)
  if (!validateSchema(opened)) {
    try {
      opened.close()
    } catch (error) {
      // 已关闭，忽略
    }
    throw new Error('数据库结构不兼容，已停止打开以避免数据损坏')
  }
  migrateCategorySortOrder()
  seedDefaults()
}

function migrateCategorySortOrder(): void {
  const migrated: any = database.prepare("SELECT value FROM ledger_meta WHERE key = 'category_sort_v1'").get()
  if (migrated != null) return
  const rows = database.prepare('SELECT id, type, parent_id FROM ledger_categories ORDER BY type ASC, parent_id ASC, is_default DESC, id ASC').all() as Array<any>
  database.exec('BEGIN')
  try {
    const update = database.prepare('UPDATE ledger_categories SET sort_order = ? WHERE id = ?')
    let groupKey = ''
    let order = 0
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]
      const nextGroupKey = `${row['type']}:${row['parent_id']}`
      if (nextGroupKey != groupKey) {
        groupKey = nextGroupKey
        order = 0
      }
      update.run(order, Number(row['id']))
      order++
    }
    database.prepare("INSERT INTO ledger_meta (key, value) VALUES ('category_sort_v1', '1')").run()
    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

function seedDefaults(): void {
  seedCategoryTree()
  seedAccounts()
  seedAccountsOnce()
}

function ensureGroup(name: string, color: string): number {
  const existing: any = database.prepare('SELECT id FROM ledger_accounts WHERE name = ?').get(name)
  if (existing != null) {
    const id = Number(existing['id'])
    database.prepare('UPDATE ledger_accounts SET is_group = 1, parent_id = 0 WHERE id = ?').run(id)
    return id
  }
  const result: any = database.prepare('INSERT INTO ledger_accounts (name, balance, icon, color, is_default, parent_id, is_group) VALUES (?, 0, ?, ?, 1, 0, 1)')
    .run(name, name.substring(0, 1), color)
  return Number(result['lastInsertRowid'])
}

function ensureAccount(name: string, color: string, parentId: number): number {
  const existing: any = database.prepare('SELECT id FROM ledger_accounts WHERE name = ?').get(name)
  if (existing != null) {
    const id = Number(existing['id'])
    if (parentId > 0) {
      database.prepare('UPDATE ledger_accounts SET parent_id = ?, is_group = 0 WHERE id = ? AND parent_id = 0').run(parentId, id)
    }
    return id
  }
  const result: any = database.prepare('INSERT INTO ledger_accounts (name, balance, icon, color, is_default, parent_id, is_group) VALUES (?, 0, ?, ?, 1, ?, 0)')
    .run(name, name.substring(0, 1), color, parentId)
  return Number(result['lastInsertRowid'])
}

function groupId(name: string): number {
  const row: any = database.prepare('SELECT id FROM ledger_accounts WHERE name = ? AND is_group = 1').get(name)
  return row == null ? 0 : Number(row['id'])
}

function topUpAccounts(): void {
  const net = groupId('网络账户')
  if (net > 0) ensureAccount('云闪付', '#E8A33D', net)
  const card = groupId('信用卡')
  if (card > 0) ensureAccount('京东白条', '#E8613C', card)
  const invest = ensureGroup('理财账户', '#F0A03C')
  ensureAccount('余额宝', '#F0A03C', invest)
  ensureAccount('基金', '#2FA57B', invest)
  ensureAccount('股票', '#D9534F', invest)
}

function seedAccounts(): void {
  const row: any = database.prepare('SELECT COUNT(*) AS total FROM ledger_accounts').get()
  const total = row == null ? 0 : Number(row['total'])
  if (total == 0) {
    const net = ensureGroup('网络账户', '#3FAE5A')
    ensureAccount('微信钱包', '#3FAE5A', net)
    ensureAccount('支付宝', '#3D8AE5', net)
    ensureAccount('现金', '#6C63FF', 0)
    ensureAccount('银行卡', '#4FA8DE', 0)
    const card = ensureGroup('信用卡', '#E0568C')
    ensureAccount('蚂蚁花呗', '#E0568C', card)
  } else {
    // 旧版本只有一级账户，这里升级为两级结构
    const groupRow: any = database.prepare('SELECT COUNT(*) AS total FROM ledger_accounts WHERE is_group = 1').get()
    if (groupRow != null && Number(groupRow['total']) == 0) {
      const net = ensureGroup('网络账户', '#3FAE5A')
      ensureAccount('微信', '#3FAE5A', net)
      ensureAccount('支付宝', '#3D8AE5', net)
      const card = ensureGroup('信用卡', '#E0568C')
      ensureAccount('蚂蚁花呗', '#E0568C', card)
    }
  }
}

// 只补一次默认账户，避免用户删掉后每次启动又被加回来
function seedAccountsOnce(): void {
  const meta: any = database.prepare("SELECT value FROM ledger_meta WHERE key = 'account_seed_v2'").get()
  if (meta != null) return
  topUpAccounts()
  database.prepare("INSERT OR REPLACE INTO ledger_meta (key, value) VALUES ('account_seed_v2', '1')").run()
}

// 写入内置的两级分类，已存在的名称会被跳过，可反复调用
function seedCategoryTree(): void {
  const insertRoot = database.prepare(`INSERT OR IGNORE INTO ledger_categories (name, type, icon, color, is_default, parent_id, sort_order)
    VALUES (?, ?, ?, ?, 1, 0, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM ledger_categories WHERE type = ? AND parent_id = 0))`)
  const findId = database.prepare('SELECT id FROM ledger_categories WHERE name = ? AND type = ?')
  const insertChild = database.prepare(`INSERT OR IGNORE INTO ledger_categories (name, type, icon, color, is_default, parent_id, sort_order)
    VALUES (?, ?, ?, ?, 1, ?, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM ledger_categories WHERE type = ? AND parent_id = ?))`)
  for (let i = 0; i < DEFAULT_CATEGORY_TREE.length; i++) {
    const item = DEFAULT_CATEGORY_TREE[i]
    insertRoot.run(item.name, item.type, item.icon, item.color, item.type)
    const row: any = findId.get(item.name, item.type)
    const parentId = row == null ? 0 : Number(row['id'])
    for (let j = 0; j < item.children.length; j++) {
      const child = item.children[j]
      insertChild.run(child.name, child.type, child.icon, child.color, parentId, child.type, parentId)
    }
  }
}

export function initDatabase(): Promise<void> {
  if (initPromise == null) {
    initError = ''
    initPromise = openDatabase().catch((error: any) => {
      initPromise = null
      initError = `${error}`
      console.error('数据库初始化失败', error)
      throw error
    })
  }
  return initPromise
}

export function getDatabasePath(): string {
  return databasePath
}

export function getDatabaseDir(): string {
  const path = databasePath
  const index = path.lastIndexOf('/')
  return index > 0 ? path.substring(0, index) : path
}

export function getDatabasesDir(): string {
  return `${getDatabaseDir()}/databases`
}

export function getBackupDir(): string {
  return `${getDatabaseDir()}/backups`
}

// 切换日志存本地 storage，不写文件：appendFileSync 在文件不存在时不会自动创建，
// 且日志只是审计展示，依赖文件系统路径（尤其 databasePath 尚未就绪时）极易失败。
const SWITCH_LOG_KEY = 'db_switch_log'
const SWITCH_LOG_MAX = 200

function fileStamp(): string {
  const now = new Date()
  return `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`
}

function logLine(message: string): string {
  const now = new Date()
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())} ${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())} ${message}`
}

export function appendSwitchLog(message: string): void {
  const text = readStorageString(SWITCH_LOG_KEY, '')
  const lines: string[] = text.length > 0 ? text.split('\n') : []
  lines.push(logLine(message))
  // 只保留最近若干条，避免日志无限增长
  const start = lines.length > SWITCH_LOG_MAX ? lines.length - SWITCH_LOG_MAX : 0
  writeStorageString(SWITCH_LOG_KEY, lines.slice(start).join('\n'))
}

export function readSwitchLog(): string[] {
  const result: string[] = []
  const text = readStorageString(SWITCH_LOG_KEY, '')
  if (text.length == 0) return result
  const lines = text.split('\n')
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].trim().length > 0) result.push(lines[i])
  }
  return result
}

// 最近一次校验失败的原因，供页面展示，避免只报「文件无效」而无法定位。
let lastValidationError = ''

export function getDatabaseValidationError(): string {
  return lastValidationError
}

// 直接读文件头判断是否为 SQLite 文件。不依赖 sqlite 原生模块，
// 打包 APK 里 UASM 打开「刚复制进沙盒的临时文件」偶发失败时用它兜底。
// 必须按二进制读（ArrayBuffer），用 utf-8 解码二进制会抛错或丢字节，导致兜底也失效。
const SQLITE_HEADER: number[] = [83, 81, 76, 105, 116, 101, 32, 102, 111, 114, 109, 97, 116, 32, 51]

function isSqliteFile(path: string): boolean {
  try {
    const buffer = uni.getFileSystemManager().readFileSync(path, null) as ArrayBuffer
    if (buffer == null || buffer.byteLength < SQLITE_HEADER.length) return false
    const bytes = new Uint8Array(buffer)
    for (let i = 0; i < SQLITE_HEADER.length; i++) {
      if (bytes[i] != SQLITE_HEADER[i]) return false
    }
    return true
  } catch (error) {
    return false
  }
}

function validateDatabaseFile(path: string): boolean {
  lastValidationError = ''
  if (sqliteModule == null) {
    lastValidationError = 'sqlite 模块未加载'
    return false
  }
  let version = 0
  let hasLedgerTable = false
  try {
    const temp: any = new sqliteModule.DatabaseSync(path)
    try {
      version = readUserVersion(temp)
      const rows = temp.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'ledger_records'").all() as Array<any>
      hasLedgerTable = rows.length > 0
    } finally {
      temp.close()
    }
  } catch (error) {
    console.error('校验数据库文件失败', error)
    lastValidationError = `无法打开：${error}`
  }
  if (version > DB_VERSION) {
    lastValidationError = `版本 ${version} 高于当前 ${DB_VERSION}`
    return false
  }
  if (hasLedgerTable) return true
  // 原生模块能打开文件但查不到表，或打开失败：用文件头兜底。
  // 真正的结构校验由随后 openDatabase 里的 migrateDatabase + validateSchema 完成，
  // 失败会自动回滚并恢复备份，所以这里放宽不会引入损坏风险。
  if (isSqliteFile(path)) {
    lastValidationError = ''
    return true
  }
  if (lastValidationError.length == 0) lastValidationError = '缺少账单表或不是 SQLite 文件'
  return false
}

function closeDatabase(): void {
  try {
    if (database != null) database.close()
  } catch (error) {
    console.error('关闭数据库失败', error)
  }
  database = null
  initPromise = null
}

// 备份当前数据库，再用指定文件替换，成功返回备份文件路径
async function replaceActiveDatabase(sourcePath: string): Promise<string> {
  await initDatabase()
  const fs = uni.getFileSystemManager()
  const activePath = databasePath
  ensureDir(getBackupDir())
  const backupPath = `${getBackupDir()}/backup_${fileStamp()}.db`
  fs.copyFileSync(activePath, backupPath)
  closeDatabase()
  try {
    fs.copyFileSync(sourcePath, activePath)
    if (!validateDatabaseFile(activePath)) {
      throw new Error(`数据库文件不兼容：${lastValidationError}`)
    }
    initPromise = null
    // 把重新打开也纳入保护：结构不兼容会在这里抛错，必须恢复备份，
    // 否则会把坏文件留在主库位置，导致下次启动直接打不开。
    await initDatabase()
  } catch (error) {
    try {
      fs.copyFileSync(backupPath, activePath)
    } catch (restoreError) {
      console.error('恢复备份失败', restoreError)
    }
    initPromise = null
    await initDatabase()
    throw error
  }
  return backupPath
}

export async function importDatabaseFile(sourcePath: string, sourceName: string): Promise<string> {
  await initDatabase()
  const fs = uni.getFileSystemManager()
  ensureDir(getDatabasesDir())
  const target = `${getDatabasesDir()}/imported_${fileStamp()}.db`
  fs.copyFileSync(sourcePath, target)
  if (!validateDatabaseFile(target)) {
    try {
      fs.unlinkSync(target)
    } catch (error) {
      // 忽略清理失败
    }
    throw new Error(`文件不是有效的记账数据库：${lastValidationError}`)
  }
  const backupPath = await replaceActiveDatabase(target)
  appendSwitchLog(`导入数据库 ${sourceName} -> ${target}，原数据库已备份 ${backupPath}`)
  return backupPath
}

export async function switchDatabaseFile(filePath: string): Promise<string> {
  await initDatabase()
  if (filePath == databasePath) return ''
  if (!validateDatabaseFile(filePath)) {
    throw new Error(`文件不是有效的记账数据库：${lastValidationError}`)
  }
  const backupPath = await replaceActiveDatabase(filePath)
  appendSwitchLog(`切换数据库 -> ${filePath}，原数据库已备份 ${backupPath}`)
  return backupPath
}

// 列出存储目录下所有 db 文件：当前目录（正在使用的库）、databases（导入）、backups（备份）
export function listDatabaseFiles(): string[] {
  const result: string[] = []
  const dirs = [getDatabaseDir(), getDatabasesDir(), getBackupDir()]
  const fs = uni.getFileSystemManager()
  for (let d = 0; d < dirs.length; d++) {
    const dir = dirs[d]
    try {
      const names = fs.readdirSync(dir)
      if (names == null) continue
      for (let i = 0; i < names.length; i++) {
        const name = names[i] as string
        if (!name.toLowerCase().endsWith('.db')) continue
        const path = `${dir}/${name}`
        if (result.indexOf(path) < 0) result.push(path)
      }
    } catch (error) {
      // 目录还不存在
    }
  }
  result.sort((a: string, b: string): number => a < b ? 1 : (a > b ? -1 : 0))
  // 正在使用的账单排在最前面
  const activeIndex = result.indexOf(databasePath)
  if (activeIndex > 0) {
    result.splice(activeIndex, 1)
    result.unshift(databasePath)
  }
  return result
}

export function deleteDatabaseFile(filePath: string): void {
  if (filePath == databasePath) {
    throw new Error('使用中的账单不能删除')
  }
  uni.getFileSystemManager().unlinkSync(filePath)
  appendSwitchLog(`删除账单文件 ${filePath}`)
}

export async function importCommonCategories(): Promise<void> {
  await initDatabase()
  seedCategoryTree()
}

function toRecord(row: any): LedgerRecord {
  return {
    id: Number(row['id']),
    type: row['type'] as RecordType,
    amount: Number(row['amount']),
    category: `${row['category']}`,
    icon: `${row['icon']}`,
    color: `${row['color']}`,
    note: `${row['note'] ?? ''}`,
    account: `${row['account'] ?? ''}`,
    accountId: Number(row['account_id'] ?? 0),
    occurredAt: `${row['occurred_at']}`,
    createdAt: Number(row['created_at']),
    reimburseStatus: Number(row['reimburse_status'] ?? 0)
  }
}

function toAccount(row: any): Account {
  return {
    id: Number(row['id']),
    name: `${row['name']}`,
    balance: Number(row['balance']),
    icon: `${row['icon']}`,
    color: `${row['color']}`,
    isDefault: Number(row['is_default']) == 1,
    parentId: Number(row['parent_id'] ?? 0),
    isGroup: Number(row['is_group'] ?? 0) == 1
  }
}

function recordEffect(record: LedgerRecord): number {
  return record.type == 'expense' ? -record.amount : record.amount
}

function changeBalance(accountId: number, accountName: string, delta: number): void {
  if (delta == 0) return
  if (accountId > 0) {
    database.prepare('UPDATE ledger_accounts SET balance = balance + ? WHERE id = ?').run(delta, accountId)
  } else if (accountName.length > 0) {
    database.prepare('UPDATE ledger_accounts SET balance = balance + ? WHERE name = ?').run(delta, accountName)
  }
}

function findRecordSync(id: number): LedgerRecord | null {
  const row: any = database.prepare('SELECT * FROM ledger_records WHERE id = ?').get(id)
  return row == null ? null : toRecord(row)
}

export async function getCategories(type: CategoryType): Promise<Category[]> {
  await initDatabase()
  const rows = database.prepare('SELECT * FROM ledger_categories WHERE type = ? ORDER BY sort_order ASC, id ASC').all(type) as Array<any>
  return rows.map((row: any): Category => {
    return {
      id: Number(row['id']),
      name: `${row['name']}`,
      type: row['type'] as CategoryType,
      icon: `${row['icon']}`,
      color: `${row['color']}`,
      isDefault: Number(row['is_default']) == 1,
      parentId: Number(row['parent_id'] ?? 0),
      sortOrder: Number(row['sort_order'] ?? 0)
    }
  })
}

export async function addCategory(name: string, type: CategoryType, color: string, parentId: number): Promise<void> {
  await initDatabase()
  const icon = name.substring(0, 1)
  database.prepare(`INSERT INTO ledger_categories (name, type, icon, color, is_default, parent_id, sort_order)
    VALUES (?, ?, ?, ?, 0, ?, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM ledger_categories WHERE type = ? AND parent_id = ?))`)
    .run(name, type, icon, color, parentId, type, parentId)
}

export async function saveCategoryOrder(categories: Category[]): Promise<void> {
  await initDatabase()
  database.exec('BEGIN')
  try {
    const update = database.prepare('UPDATE ledger_categories SET sort_order = ? WHERE id = ?')
    for (let i = 0; i < categories.length; i++) {
      update.run(i, categories[i].id)
    }
    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

export async function renameCategory(id: number, name: string): Promise<void> {
  await initDatabase()
  database.prepare('UPDATE ledger_categories SET name = ?, icon = ? WHERE id = ?').run(name, name.substring(0, 1), id)
}

export async function deleteCategory(id: number): Promise<void> {
  await initDatabase()
  database.prepare('DELETE FROM ledger_categories WHERE parent_id = ?').run(id)
  database.prepare('DELETE FROM ledger_categories WHERE id = ?').run(id)
}

export async function getAccounts(): Promise<Account[]> {
  await initDatabase()
  const rows = database.prepare('SELECT * FROM ledger_accounts ORDER BY is_group DESC, is_default DESC, id ASC').all() as Array<any>
  return rows.map((row: any): Account => toAccount(row))
}

// 记账、转账时可选的真实账户（不含一级分组账户）
export async function getLeafAccounts(): Promise<Account[]> {
  await initDatabase()
  const rows = database.prepare('SELECT * FROM ledger_accounts WHERE is_group = 0 ORDER BY parent_id ASC, id ASC').all() as Array<any>
  return rows.map((row: any): Account => toAccount(row))
}

export async function getAccount(id: number): Promise<Account | null> {
  await initDatabase()
  const row: any = database.prepare('SELECT * FROM ledger_accounts WHERE id = ?').get(id)
  return row == null ? null : toAccount(row)
}

export async function getAccountRecords(accountId: number, accountName: string): Promise<LedgerRecord[]> {
  await initDatabase()
  const rows = database.prepare('SELECT * FROM ledger_records WHERE account_id = ? OR (account_id = 0 AND account = ?) ORDER BY occurred_at DESC, id DESC')
    .all(accountId, accountName) as Array<any>
  return rows.map((row: any): LedgerRecord => toRecord(row))
}

export async function addAccount(name: string, balance: number, color: string, parentId: number, isGroup: boolean): Promise<void> {
  await initDatabase()
  database.prepare('INSERT INTO ledger_accounts (name, balance, icon, color, is_default, parent_id, is_group) VALUES (?, ?, ?, ?, 0, ?, ?)')
    .run(name, isGroup ? 0 : balance, name.substring(0, 1), color, parentId, isGroup ? 1 : 0)
}

export async function renameAccount(id: number, name: string): Promise<void> {
  await initDatabase()
  database.prepare('UPDATE ledger_accounts SET name = ? WHERE id = ?').run(name, id)
  database.prepare('UPDATE ledger_records SET account = ? WHERE account_id = ?').run(name, id)
}

export async function getGroupAccounts(): Promise<Account[]> {
  await initDatabase()
  const rows = database.prepare('SELECT * FROM ledger_accounts WHERE is_group = 1 ORDER BY id ASC').all() as Array<any>
  return rows.map((row: any): Account => toAccount(row))
}

export async function moveAccountToGroup(accountId: number, newParentId: number): Promise<void> {
  await initDatabase()
  database.prepare('UPDATE ledger_accounts SET parent_id = ? WHERE id = ? AND is_group = 0').run(newParentId, accountId)
}

export async function deleteAccount(id: number): Promise<void> {
  await initDatabase()
  database.prepare('DELETE FROM ledger_accounts WHERE parent_id = ?').run(id)
  database.prepare('DELETE FROM ledger_accounts WHERE id = ?').run(id)
}

export async function setAccountBalance(id: number, newBalance: number, recordChange: boolean): Promise<void> {
  await initDatabase()
  const row: any = database.prepare('SELECT * FROM ledger_accounts WHERE id = ?').get(id)
  if (row == null) return
  const account = toAccount(row)
  const diff = newBalance - account.balance
  database.exec('BEGIN')
  try {
    database.prepare('UPDATE ledger_accounts SET balance = ? WHERE id = ?').run(newBalance, id)
    if (recordChange && diff != 0) {
      const type: RecordType = diff > 0 ? 'income' : 'expense'
      database.prepare(`INSERT INTO ledger_records
        (type, amount, category, icon, color, note, account, account_id, occurred_at, created_at, reimburse_status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(type, Math.abs(diff), ADJUST_CATEGORY, ADJUST_ICON, ADJUST_COLOR, '余额调整', account.name, account.id,
          `${currentDate()} ${currentTime()}`, Date.now(), 0)
    }
    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

export async function saveRecord(record: LedgerRecord): Promise<number> {
  await initDatabase()
  database.exec('BEGIN')
  try {
    if (record.id > 0) {
      const old = findRecordSync(record.id)
      if (old != null) {
        changeBalance(old.accountId, old.account, -recordEffect(old))
      }
      database.prepare(`UPDATE ledger_records SET
        type = ?, amount = ?, category = ?, icon = ?, color = ?, note = ?, account = ?, account_id = ?, occurred_at = ?, reimburse_status = ?
        WHERE id = ?`)
        .run(record.type, record.amount, record.category, record.icon, record.color, record.note, record.account, record.accountId, record.occurredAt, record.reimburseStatus, record.id)
      changeBalance(record.accountId, record.account, recordEffect(record))
      database.exec('COMMIT')
      return record.id
    }
    const result: any = database.prepare(`INSERT INTO ledger_records
      (type, amount, category, icon, color, note, account, account_id, occurred_at, created_at, reimburse_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(record.type, record.amount, record.category, record.icon, record.color, record.note, record.account, record.accountId, record.occurredAt, Date.now(), record.reimburseStatus)
    changeBalance(record.accountId, record.account, recordEffect(record))
    database.exec('COMMIT')
    return Number(result['lastInsertRowid'])
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

export async function getRecord(id: number): Promise<LedgerRecord | null> {
  await initDatabase()
  return findRecordSync(id)
}

export async function deleteRecord(id: number): Promise<void> {
  await initDatabase()
  database.exec('BEGIN')
  try {
    const old = findRecordSync(id)
    if (old != null) {
      database.prepare('DELETE FROM ledger_records WHERE id = ?').run(id)
      // 级联删除这笔账单产生的报销入账记录，并还原收款账户余额
      const linked = database.prepare('SELECT * FROM ledger_records WHERE reimburse_ref_id = ?').all(id) as Array<any>
      for (let i = 0; i < linked.length; i++) {
        const item = toRecord(linked[i])
        changeBalance(item.accountId, item.account, -recordEffect(item))
        database.prepare('DELETE FROM ledger_records WHERE id = ?').run(item.id)
      }
      // 待报销的支出本身也扣减过余额，删除时一并还原
      changeBalance(old.accountId, old.account, -recordEffect(old))
    }
    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

const REIMBURSE_CATEGORY = '报销入账'
const REIMBURSE_ICON = '销'
const REIMBURSE_COLOR = '#2D9B73'

// 把待报销支出标记为已报销，并按选择的收款账户生成一笔报销入账（不计入收支统计）
export async function markReimbursed(id: number, toAccountId: number, toAccountName: string): Promise<void> {
  await initDatabase()
  database.exec('BEGIN')
  try {
    const old = findRecordSync(id)
    if (old == null || old.reimburseStatus != 1) throw new Error('该记录不是待报销账单')
    database.prepare('UPDATE ledger_records SET reimburse_status = 2 WHERE id = ?').run(id)
    const result: any = database.prepare(`INSERT INTO ledger_records
      (type, amount, category, icon, color, note, account, account_id, occurred_at, created_at, reimburse_status, reimburse_ref_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run('income', old.amount, REIMBURSE_CATEGORY, REIMBURSE_ICON, REIMBURSE_COLOR,
        old.note.length > 0 ? `报销到账：${old.note}` : '报销到账', toAccountName, toAccountId,
        `${currentDate()} ${currentTime()}`, Date.now(), 2, id)
    changeBalance(toAccountId, toAccountName, old.amount)
    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

// 把待报销改回普通支出（重新计入统计，报销状态不影响账户余额）
export async function cancelReimbursePending(id: number): Promise<void> {
  await initDatabase()
  database.exec('BEGIN')
  try {
    const old = findRecordSync(id)
    if (old == null || old.reimburseStatus != 1) throw new Error('该记录不是待报销账单')
    database.prepare('UPDATE ledger_records SET reimburse_status = 0 WHERE id = ?').run(id)
    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

export async function getPendingReimburses(): Promise<LedgerRecord[]> {
  await initDatabase()
  const rows = database.prepare('SELECT * FROM ledger_records WHERE reimburse_status = 1 ORDER BY occurred_at DESC, id DESC').all() as Array<any>
  return rows.map((row: any): LedgerRecord => toRecord(row))
}

export async function getMonthRecords(month: string): Promise<LedgerRecord[]> {
  await initDatabase()
  const rows = database.prepare('SELECT * FROM ledger_records WHERE occurred_at >= ? AND occurred_at < ? ORDER BY occurred_at DESC, id DESC')
    .all(`${month}-01 00:00`, `${shiftMonth(month, 1)}-01 00:00`) as Array<any>
  return rows.map((row: any): LedgerRecord => toRecord(row))
}

// 最近半年使用次数最多的二级分类（快捷记账用）
export async function getFrequentCategories(limit: number = 5, accountId: number = 0, accountName: string = ''): Promise<FrequentCategory[]> {
  await initDatabase()
  const records = await getAllRecords()
  const since = `${shiftMonth(currentMonth(), -6)}-01`
  const scoped: LedgerRecord[] = []
  for (let i = 0; i < records.length; i++) {
    const record = records[i]
    if (accountId > 0) {
      // 与账户明细保持同一口径：优先按 account_id，旧账单按账户名匹配
      if (record.accountId != accountId && !(record.accountId == 0 && record.account == accountName)) continue
    }
    scoped.push(record)
  }
  const recent: LedgerRecord[] = []
  for (let i = 0; i < scoped.length; i++) {
    if (scoped[i].occurredAt.substring(0, 10) >= since) recent.push(scoped[i])
  }
  // 半年内没有记录时退回该账户的全部记录，避免面板一直为空
  const source = recent.length > 0 ? recent : scoped
  const categories = (await getCategories('expense')).concat(await getCategories('income'))
  const parentIds: number[] = []
  for (let i = 0; i < categories.length; i++) {
    const parentId = categories[i].parentId
    if (parentId > 0 && parentIds.indexOf(parentId) < 0) parentIds.push(parentId)
  }
  // 按「类型 + 分类名」统计次数
  const keys: string[] = []
  const counts: number[] = []
  const samples: LedgerRecord[] = []
  for (let i = 0; i < source.length; i++) {
    const record = source[i]
    if (record.category.length == 0) continue
    const key = `${record.type}|${record.category}`
    const at = keys.indexOf(key)
    if (at >= 0) {
      counts[at] = counts[at] + 1
    } else {
      keys.push(key)
      counts.push(1)
      samples.push(record)
    }
  }
  const order: number[] = []
  for (let i = 0; i < keys.length; i++) order.push(i)
  for (let i = 0; i < order.length; i++) {
    for (let j = i + 1; j < order.length; j++) {
      if (counts[order[j]] > counts[order[i]]) {
        const tmp = order[i]
        order[i] = order[j]
        order[j] = tmp
      }
    }
  }
  const result: FrequentCategory[] = []
  for (let i = 0; i < order.length && result.length < limit; i++) {
    const record = samples[order[i]]
    let matched: Category | null = null
    // 优先匹配二级分类
    for (let j = 0; j < categories.length; j++) {
      const item = categories[j]
      if (item.type == record.type && item.name == record.category && item.parentId > 0 && parentIds.indexOf(item.id) < 0) matched = item
    }
    if (matched == null) {
      // 其次匹配任意现有分类（含一级），保证有记录就能展示
      for (let j = 0; j < categories.length; j++) {
        const item = categories[j]
        if (item.type == record.type && item.name == record.category) matched = item
      }
    }
    if (matched != null) {
      result.push({
        id: matched.id, name: matched.name, type: matched.type, icon: matched.icon, color: matched.color,
        isDefault: matched.isDefault, parentId: matched.parentId, sortOrder: matched.sortOrder,
        useCount: counts[order[i]]
      })
    } else {
      // 分类表里已删除的分类，用账单里的快照兜底
      result.push({
        id: -1, name: record.category, type: record.type, icon: record.icon, color: record.color,
        isDefault: false, parentId: 0, sortOrder: 0, useCount: counts[order[i]]
      })
    }
  }
  return result
}

export async function getYearRecords(year: number): Promise<LedgerRecord[]> {
  await initDatabase()
  const rows = database.prepare('SELECT * FROM ledger_records WHERE occurred_at >= ? AND occurred_at < ? ORDER BY occurred_at DESC, id DESC')
    .all(`${year}-01-01 00:00`, `${year + 1}-01-01 00:00`) as Array<any>
  return rows.map((row: any): LedgerRecord => toRecord(row))
}

export async function getAllRecords(): Promise<LedgerRecord[]> {
  await initDatabase()
  const rows = database.prepare('SELECT * FROM ledger_records ORDER BY occurred_at DESC, id DESC').all() as Array<any>
  return rows.map((row: any): LedgerRecord => toRecord(row))
}

export async function getBudget(month: string): Promise<number> {
  await initDatabase()
  const row: any = database.prepare('SELECT amount FROM ledger_budgets WHERE month = ?').get(month)
  return row == null ? 0 : Number(row['amount'])
}

export async function saveBudget(month: string, amount: number): Promise<void> {
  await initDatabase()
  database.prepare('INSERT OR REPLACE INTO ledger_budgets (month, amount) VALUES (?, ?)').run(month, amount)
}

export async function clearAllRecords(): Promise<void> {
  await initDatabase()
  database.exec('DELETE FROM ledger_records; DELETE FROM ledger_transfers; DELETE FROM ledger_budgets; UPDATE ledger_accounts SET balance = 0;')
}

function toTransfer(row: any): Transfer {
  const category = `${row['category'] ?? ''}`
  return {
    id: Number(row['id']),
    amount: Number(row['amount']),
    category: category.length > 0 ? category : '转账',
    fromAccountId: Number(row['from_account_id']),
    fromAccount: `${row['from_account']}`,
    toAccountId: Number(row['to_account_id']),
    toAccount: `${row['to_account']}`,
    note: `${row['note'] ?? ''}`,
    occurredAt: `${row['occurred_at']}`,
    createdAt: Number(row['created_at'])
  }
}

export async function getTransfer(id: number): Promise<Transfer | null> {
  await initDatabase()
  const row: any = database.prepare('SELECT * FROM ledger_transfers WHERE id = ?').get(id)
  return row == null ? null : toTransfer(row)
}

export async function saveTransfer(transfer: Transfer): Promise<number> {
  await initDatabase()
  const category = transfer.category != null && transfer.category.length > 0 ? transfer.category : '转账'
  database.exec('BEGIN')
  try {
    if (transfer.id > 0) {
      // 编辑：先还原原转账对余额的影响，再按新数据重新记账，避免出现差额。
      const row: any = database.prepare('SELECT * FROM ledger_transfers WHERE id = ?').get(transfer.id)
      if (row == null) throw new Error('转账记录不存在')
      const old = toTransfer(row)
      changeBalance(old.fromAccountId, old.fromAccount, old.amount)
      changeBalance(old.toAccountId, old.toAccount, -old.amount)
      database.prepare(`UPDATE ledger_transfers
        SET amount = ?, category = ?, from_account_id = ?, from_account = ?, to_account_id = ?, to_account = ?, note = ?, occurred_at = ?
        WHERE id = ?`)
        .run(transfer.amount, category, transfer.fromAccountId, transfer.fromAccount, transfer.toAccountId, transfer.toAccount,
          transfer.note, transfer.occurredAt, transfer.id)
      changeBalance(transfer.fromAccountId, transfer.fromAccount, -transfer.amount)
      changeBalance(transfer.toAccountId, transfer.toAccount, transfer.amount)
      database.exec('COMMIT')
      return transfer.id
    }
    const result: any = database.prepare(`INSERT INTO ledger_transfers
      (amount, category, from_account_id, from_account, to_account_id, to_account, note, occurred_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(transfer.amount, category, transfer.fromAccountId, transfer.fromAccount, transfer.toAccountId, transfer.toAccount,
        transfer.note, transfer.occurredAt, Date.now())
    changeBalance(transfer.fromAccountId, transfer.fromAccount, -transfer.amount)
    changeBalance(transfer.toAccountId, transfer.toAccount, transfer.amount)
    database.exec('COMMIT')
    return Number(result['lastInsertRowid'])
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

export async function getAccountTransfers(accountId: number, accountName: string): Promise<Transfer[]> {
  await initDatabase()
  const rows = database.prepare(`SELECT * FROM ledger_transfers
    WHERE from_account_id = ? OR to_account_id = ? OR from_account = ? OR to_account = ?
    ORDER BY occurred_at DESC, id DESC`)
    .all(accountId, accountId, accountName, accountName) as Array<any>
  return rows.map((row: any): Transfer => toTransfer(row))
}

export async function deleteTransfer(id: number): Promise<void> {
  await initDatabase()
  database.exec('BEGIN')
  try {
    const row: any = database.prepare('SELECT * FROM ledger_transfers WHERE id = ?').get(id)
    if (row != null) {
      const transfer = toTransfer(row)
      changeBalance(transfer.fromAccountId, transfer.fromAccount, transfer.amount)
      changeBalance(transfer.toAccountId, transfer.toAccount, -transfer.amount)
      database.prepare('DELETE FROM ledger_transfers WHERE id = ?').run(id)
    }
    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}
