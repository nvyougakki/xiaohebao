'use strict'

const urlParams = new URL(globalThis.location.href).searchParams
const sqlite3Directory = urlParams.get('sqlite3.dir') || 'jswasm'
importScripts(`${sqlite3Directory}/sqlite3.js`)

const databases = new Map()
const statements = new Map()

let sqlite3Runtime = null
let nextDatabaseId = 0
let nextStatementId = 0

const serializeError = (error) => ({
  name: error && typeof error.name === 'string' ? error.name : 'Error',
  message: error && typeof error.message === 'string' ? error.message : String(error),
  stack: error && typeof error.stack === 'string' ? error.stack : undefined
})

const toResponse = (id, result) => {
  postMessage({
    type: 'response',
    id,
    result
  })
}

const toFailure = (id, error) => {
  postMessage({
    type: 'response',
    id,
    error: serializeError(error)
  })
}

const normalizeLocation = (location) => {
  if (typeof location !== 'string' || location.length === 0) {
    throw new TypeError('Database location must be a non-empty string')
  }
  if (location === ':memory:') {
    return location
  }
  return location.startsWith('/') ? location : `/${location}`
}

const getDatabaseEntry = (dbId) => {
  const entry = databases.get(dbId)
  if (!entry) {
    throw new Error(`Unknown database: ${dbId}`)
  }
  return entry
}

const getStatementEntry = (statementId) => {
  const entry = statements.get(statementId)
  if (!entry) {
    throw new Error(`Unknown statement: ${statementId}`)
  }
  return entry
}

const cloneArrayBuffer = (buffer) => buffer.slice(0)

const maybeNumberFromBigInt = (value) => {
  if (value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) {
    return Number(value)
  }
  return value
}

const normalizeValue = (value, readBigInts) => {
  if (value instanceof ArrayBuffer) {
    return cloneArrayBuffer(value)
  }

  if (ArrayBuffer.isView(value)) {
    const view = value
    return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength)
  }

  if (Array.isArray(value)) {
    return value.map((item) => normalizeValue(item, readBigInts))
  }

  if (value != null && typeof value === 'object') {
    const objectValue = Object.create(null)
    for (const key of Object.keys(value)) {
      objectValue[key] = normalizeValue(value[key], readBigInts)
    }
    return objectValue
  }

  if (typeof value === 'bigint' && !readBigInts) {
    return maybeNumberFromBigInt(value)
  }

  return value
}

const buildRow = (statement, options) => {
  const rawRow = options.returnArrays ? statement.get([]) : statement.get(Object.create(null))
  return normalizeValue(rawRow, options.readBigInts)
}

const normalizeStatementOptions = (options) => ({
  readBigInts: !!(options && options.readBigInts),
  returnArrays: !!(options && options.returnArrays),
  allowBareNamedParameters: !(options && options.allowBareNamedParameters === false),
  allowUnknownNamedParameters: !!(options && options.allowUnknownNamedParameters)
})

const normalizeNamedParameters = (statement, namedParameters, options) => {
  if (namedParameters == null) {
    return null
  }

  const result = Object.create(null)
  const parameterCount = statement.parameterCount

  for (const key of Object.keys(namedParameters)) {
    const value = namedParameters[key]
    let matchedName = null

    if (statement.getParamIndex(key) > 0) {
      matchedName = key
    } else if (options.allowBareNamedParameters) {
      const candidates = [
        `:${key}`,
        `@${key}`,
        `$${key}`
      ]
      for (let i = 0; i < candidates.length; i++) {
        if (statement.getParamIndex(candidates[i]) > 0) {
          matchedName = candidates[i]
          break
        }
      }
    }

    if (matchedName != null) {
      result[matchedName] = value
      continue
    }

    if (!options.allowUnknownNamedParameters) {
      const declaredNames = []
      for (let i = 1; i <= parameterCount; i++) {
        const parameterName = statement.getParamName(i)
        if (parameterName != null) {
          declaredNames.push(parameterName)
        }
      }
      throw new Error(`Unknown named parameter: ${key}. Declared parameters: ${declaredNames.join(', ')}`)
    }
  }

  return result
}

const bindStatement = (statementEntry, payload) => {
  const statement = statementEntry.statement
  const options = normalizeStatementOptions(payload.options)

  statement.reset(true)

  if (payload.namedParameters != null) {
    const namedParameters = normalizeNamedParameters(statement, payload.namedParameters, options)
    if (namedParameters != null) {
      statement.bind(namedParameters)
    }
  }

  if (Array.isArray(payload.anonymousParameters) && payload.anonymousParameters.length > 0) {
    statement.bind(payload.anonymousParameters)
  }

  return options
}

const finalizeStatement = (statementId) => {
  const entry = statements.get(statementId)
  if (!entry) {
    return
  }
  try {
    entry.statement.finalize()
  } finally {
    statements.delete(statementId)
  }
}

const closeDatabase = (dbId) => {
  const entry = getDatabaseEntry(dbId)
  for (const [statementId, statementEntry] of Array.from(statements.entries())) {
    if (statementEntry.dbId === dbId) {
      finalizeStatement(statementId)
    }
  }
  entry.database.close()
  databases.delete(dbId)
}

const openDatabase = (payload) => {
  const options = payload.options || Object.create(null)
  const location = normalizeLocation(payload.location)
  const runtime = sqlite3Runtime
  const openFlag = options.readOnly ? 'r' : 'c'

  let database
  if (location === ':memory:') {
    database = new runtime.oo1.DB(':memory:', openFlag)
  } else {
    if (!runtime.oo1.OpfsDb) {
      throw new Error('The opfs VFS is unavailable. Check COOP/COEP headers and browser support.')
    }
    database = new runtime.oo1.OpfsDb(location, openFlag)
  }

  if (options.enableForeignKeyConstraints === true) {
    database.exec('PRAGMA foreign_keys = ON')
  }
  if (options.enableForeignKeyConstraints === false) {
    database.exec('PRAGMA foreign_keys = OFF')
  }
  if (typeof options.timeout === 'number' && Number.isFinite(options.timeout)) {
    const timeout = Math.max(0, Math.trunc(options.timeout))
    database.exec(`PRAGMA busy_timeout = ${timeout}`)
  }

  const dbId = `db-${++nextDatabaseId}`
  databases.set(dbId, {
    database,
    location
  })

  return {
    dbId,
    location: database.dbFilename('main') || location,
    vfs: database.dbVfsName('main'),
    version: sqlite3Runtime.capi.sqlite3_libversion()
  }
}

const executeRun = (payload) => {
  const statementEntry = getStatementEntry(payload.statementId)
  const databaseEntry = getDatabaseEntry(statementEntry.dbId)
  const options = bindStatement(statementEntry, payload)

  try {
    statementEntry.statement.step()
    return normalizeValue({
      lastInsertRowid: sqlite3Runtime.capi.sqlite3_last_insert_rowid(databaseEntry.database.pointer),
      changes: databaseEntry.database.changes(false, true)
    }, options.readBigInts)
  } finally {
    statementEntry.statement.reset()
  }
}

const executeGet = (payload) => {
  const statementEntry = getStatementEntry(payload.statementId)
  const options = bindStatement(statementEntry, payload)

  try {
    if (!statementEntry.statement.step()) {
      return {
        row: undefined
      }
    }
    return {
      row: buildRow(statementEntry.statement, options)
    }
  } finally {
    statementEntry.statement.reset()
  }
}

const executeAll = (payload) => {
  const statementEntry = getStatementEntry(payload.statementId)
  const options = bindStatement(statementEntry, payload)
  const rows = []

  try {
    while (statementEntry.statement.step()) {
      rows.push(buildRow(statementEntry.statement, options))
    }
    return {
      rows
    }
  } finally {
    statementEntry.statement.reset()
  }
}

const executeColumns = (payload) => {
  const statementEntry = getStatementEntry(payload.statementId)
  const names = statementEntry.statement.getColumnNames([])
  return {
    columns: names.map((name) => ({
      column: null,
      database: null,
      name,
      table: null,
      type: null
    }))
  }
}

const runtimeInfo = () => ({
  version: sqlite3Runtime.capi.sqlite3_libversion(),
  opfsAvailable: !!sqlite3Runtime.oo1.OpfsDb,
  bigIntEnabled: !!sqlite3Runtime.wasm.bigIntEnabled
})

const handleRequest = (payload) => {
  switch (payload.type) {
    case 'runtimeInfo':
      return runtimeInfo()
    case 'open':
      return openDatabase(payload.payload)
    case 'close':
      closeDatabase(payload.payload.dbId)
      return {
        closed: true
      }
    case 'location': {
      const entry = getDatabaseEntry(payload.payload.dbId)
      return {
        location: entry.database.dbFilename(payload.payload.databaseName || 'main') || entry.location
      }
    }
    case 'exec': {
      const entry = getDatabaseEntry(payload.payload.dbId)
      entry.database.exec(payload.payload.sql)
      return {
        executed: true
      }
    }
    case 'prepare': {
      const entry = getDatabaseEntry(payload.payload.dbId)
      const statement = entry.database.prepare(payload.payload.sql)
      const statementId = `stmt-${++nextStatementId}`
      statements.set(statementId, {
        dbId: payload.payload.dbId,
        statement
      })
      return {
        statementId
      }
    }
    case 'statementRun':
      return executeRun(payload.payload)
    case 'statementGet':
      return executeGet(payload.payload)
    case 'statementAll':
      return executeAll(payload.payload)
    case 'statementColumns':
      return executeColumns(payload.payload)
    case 'statementFinalize':
      finalizeStatement(payload.payload.statementId)
      return {
        finalized: true
      }
    default:
      throw new Error(`Unknown action: ${payload.type}`)
  }
}

sqlite3InitModule().then((sqlite3) => {
  sqlite3Runtime = sqlite3

  postMessage({
    type: 'ready',
    ...runtimeInfo()
  })

  self.addEventListener('message', ({
    data
  }) => {
    try {
      toResponse(data.id, handleRequest(data))
    } catch (error) {
      toFailure(data.id, error)
    }
  })
}).catch((error) => {
  postMessage({
    type: 'fatal',
    error: serializeError(error)
  })
})
