const WORKER_URL = './sqlite-opfs-worker.js?sqlite3.dir=./'

const pending = new Map()

let worker = null
let workerReady = null
let workerInfo = null
let workerError = null
let readyResolve = null
let readyReject = null
let requestId = 0

const createError = (error) => {
  if (error instanceof Error) {
    return error
  }

  const message = typeof error === 'string'
    ? error
    : (error && typeof error.message === 'string' ? error.message : 'Unknown sqlite worker error')

  const runtimeError = new Error(message)
  if (error && typeof error === 'object') {
    if (typeof error.name === 'string') {
      runtimeError.name = error.name
    }
    if (typeof error.stack === 'string') {
      runtimeError.stack = error.stack
    }
  }
  return runtimeError
}

const rejectAll = (error) => {
  for (const operation of pending.values()) {
    operation.reject(error)
  }
  pending.clear()
}

const failWorker = (error) => {
  workerError = createError(error)
  if (readyReject) {
    readyReject(workerError)
    readyResolve = null
    readyReject = null
  }
  rejectAll(workerError)
}

const handleWorkerMessage = ({
  data
}) => {
  if (data.type === 'ready') {
    workerInfo = data
    if (readyResolve) {
      readyResolve(data)
      readyResolve = null
      readyReject = null
    }
    return
  }

  if (data.type === 'fatal') {
    failWorker(data.error)
    return
  }

  if (data.type !== 'response') {
    return
  }

  const operation = pending.get(data.id)
  if (!operation) {
    return
  }

  pending.delete(data.id)
  if (data.error) {
    operation.reject(createError(data.error))
  } else {
    operation.resolve(data.result)
  }
}

const handleWorkerError = ({message}) => {
  failWorker({
    message
  })
}

const ensureWorkerReady = () => {
  if (workerError) {
    return Promise.reject(workerError)
  }

  if (workerReady) {
    return workerReady
  }

  worker = new Worker(new URL(WORKER_URL, import.meta.url))
  worker.addEventListener('message', handleWorkerMessage)
  worker.addEventListener('error', handleWorkerError)

  workerReady = new Promise((resolve, reject) => {
    readyResolve = resolve
    readyReject = reject
  })

  return workerReady
}

const request = async (type, payload = Object.create(null)) => {
  await ensureWorkerReady()

  return new Promise((resolve, reject) => {
    const id = ++requestId
    pending.set(id, {
      resolve,
      reject
    })
    worker.postMessage({
      id,
      type,
      payload
    })
  })
}

const isNamedParameters = (value) => {
  return value != null
    && typeof value === 'object'
    && !Array.isArray(value)
    && !(value instanceof ArrayBuffer)
    && !ArrayBuffer.isView(value)
}

const splitParameters = (argumentsList) => {
  if (argumentsList.length === 0) {
    return {
      namedParameters: null,
      anonymousParameters: []
    }
  }

  const first = argumentsList[0]
  if (isNamedParameters(first)) {
    return {
      namedParameters: first,
      anonymousParameters: argumentsList.slice(1)
    }
  }

  return {
    namedParameters: null,
    anonymousParameters: argumentsList.slice()
  }
}

class DatabaseSync {
  constructor(location, options = Object.create(null)) {
    this._locationInput = location
    this._options = options || Object.create(null)
    this._databaseId = null
    this._databaseLocation = null
    this._opening = null
    this._statements = new Set()

    if (this._options.open !== false) {
      this.open()
    }
  }

  async open() {
    if (this._databaseId != null) {
      return
    }

    if (this._opening) {
      return this._opening
    }

    this._opening = (async () => {
      const result = await request('open', {
        location: this._locationInput,
        options: this._options
      })
      this._databaseId = result.dbId
      this._databaseLocation = result.location ?? null
    })()

    try {
      await this._opening
    } finally {
      this._opening = null
    }
  }

  async close() {
    if (this._opening) {
      await this._opening
    }

    if (this._databaseId == null) {
      return
    }

    const databaseId = this._databaseId
    this._databaseId = null

    for (const statement of Array.from(this._statements)) {
      statement._dispose()
    }

    await request('close', {
      dbId: databaseId
    })
  }

  async exec(sql) {
    await this._ensureOpen()
    await request('exec', {
      dbId: this._databaseId,
      sql
    })
  }

  async prepare(sql) {
    await this._ensureOpen()
    const result = await request('prepare', {
      dbId: this._databaseId,
      sql
    })
    const statement = new StatementSync(this, result.statementId)
    this._statements.add(statement)
    return statement
  }

  async location(databaseName) {
    if (this._databaseId == null) {
      return this._databaseLocation
    }

    const result = await request('location', {
      dbId: this._databaseId,
      databaseName
    })
    this._databaseLocation = result.location ?? null
    return this._databaseLocation
  }

  async _ensureOpen() {
    if (this._databaseId != null) {
      return
    }
    await this.open()
  }

  _removeStatement(statement) {
    this._statements.delete(statement)
  }
}

class StatementSync {
  constructor(database, statementId) {
    this._database = database
    this._statementId = statementId
    this._readBigInts = false
    this._returnArrays = false
    this._allowBareNamedParameters = true
    this._allowUnknownNamedParameters = false
  }

  async run(...parameters) {
    return request('statementRun', this._createRequestPayload(splitParameters(parameters)))
  }

  async get(...parameters) {
    const result = await request('statementGet', this._createRequestPayload(splitParameters(parameters)))
    return result.row
  }

  async all(...parameters) {
    const result = await request('statementAll', this._createRequestPayload(splitParameters(parameters)))
    return result.rows
  }

  async columns() {
    const result = await request('statementColumns', this._createRequestPayload())
    return result.columns
  }

  setReadBigInts(enabled) {
    this._readBigInts = !!enabled
  }

  setReturnArrays(enabled) {
    this._returnArrays = !!enabled
  }

  setAllowBareNamedParameters(enabled) {
    this._allowBareNamedParameters = !!enabled
  }

  setAllowUnknownNamedParameters(enabled) {
    this._allowUnknownNamedParameters = !!enabled
  }

  async finalize() {
    if (this._statementId == null) {
      return
    }

    const statementId = this._statementId
    this._dispose()
    await request('statementFinalize', {
      statementId
    })
  }

  _createRequestPayload(parameters) {
    if (this._statementId == null) {
      throw new Error('Statement has already been finalized')
    }

    return {
      statementId: this._statementId,
      namedParameters: parameters ? parameters.namedParameters : null,
      anonymousParameters: parameters ? parameters.anonymousParameters : [],
      options: {
        readBigInts: this._readBigInts,
        returnArrays: this._returnArrays,
        allowBareNamedParameters: this._allowBareNamedParameters,
        allowUnknownNamedParameters: this._allowUnknownNamedParameters
      }
    }
  }

  _dispose() {
    if (this._statementId == null) {
      return
    }
    this._database._removeStatement(this)
    this._statementId = null
  }
}

class DatabaseAsync {
  constructor(location, options = Object.create(null)) {
    this._database = new DatabaseSync(location, options)
  }

  open() {
    return this._database.open()
  }

  close() {
    return this._database.close()
  }

  exec(sql) {
    return this._database.exec(sql)
  }

  async prepare(sql) {
    const statement = await this._database.prepare(sql)
    return new StatementAsync(statement)
  }

  location(databaseName) {
    return this._database.location(databaseName)
  }
}

class StatementAsync {
  constructor(statement) {
    this._statement = statement
  }

  run(...parameters) {
    return this._statement.run(...parameters)
  }

  get(...parameters) {
    return this._statement.get(...parameters)
  }

  all(...parameters) {
    return this._statement.all(...parameters)
  }

  columns() {
    return this._statement.columns()
  }

  async setReadBigInts(enabled) {
    this._statement.setReadBigInts(enabled)
  }

  async setReturnArrays(enabled) {
    this._statement.setReturnArrays(enabled)
  }

  async setAllowBareNamedParameters(enabled) {
    this._statement.setAllowBareNamedParameters(enabled)
  }

  async setAllowUnknownNamedParameters(enabled) {
    this._statement.setAllowUnknownNamedParameters(enabled)
  }
}

const Database = DatabaseSync
const Statement = StatementSync

const sqlite = {
  Database,
  Statement,
  DatabaseAsync,
  StatementAsync,
  DatabaseSync,
  StatementSync
}

async function createSqliteModule(moduleArg = {}) {
  await ensureWorkerReady();
  return sqlite;
}

export {
  Database,
  Statement,
  DatabaseAsync,
  StatementAsync,
  DatabaseSync,
  StatementSync
}

export default createSqliteModule

createSqliteModule();
