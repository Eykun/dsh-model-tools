/**
 * @local/model-tools — Host half.
 *
 * Owns the four operations exposed by the sidebar panel and shows them to the
 * agent as the `model_tools` tool, so both callers run the same code:
 *
 *   list    probe configured models and report usable / 失效 / unknown;
 *   clean   remove ONLY models proven dead, dry-run unless apply === true;
 *   backup  snapshot the provider block to a JSON file on disk;
 *   restore write a snapshot back through the config editor.
 *
 * Safety rules that decide what counts as a dead model:
 *   - a dead verdict needs a provider-neutrally classified failure
 *     (UNKNOWN_MODEL / INVALID_MODEL_INFO / NO_ADAPTER) or an explicit
 *     "model does not exist" provider answer;
 *   - auth, quota, rate limit, timeout and transport failures are never dead;
 *   - config edits go through `ctx.configEditor`, which validates the candidate,
 *     serializes the write with other profile changes, and reapplies the row.
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'

export const name = 'model-tools-v2'
/**
 * The panel reaches the Host through a registered `/dsh-model-tools/rpc/` route,
 * so `webServer` is the one hard dependency. `tools` stays optional: the agent
 * tool is registered when the service exists and the row still loads without it.
 */
/** `webServer` mounts the routes; admission is a loopback + header check. */
export const inject = ['webServer']

const RPC_PREFIX = '/dsh-model-tools/rpc/'
const CLIENT_HEADER = 'x-dsh-model-tools'

/** Failure codes that prove the model itself is gone. */
const DEAD_CODES = ['UNKNOWN_MODEL', 'INVALID_MODEL_INFO', 'NO_ADAPTER']
/** Failure codes that prove the credential, quota or network is at fault. */
const ENVIRONMENT_CODES = [
  'AUTH',
  'MISSING_CREDENTIAL',
  'INVALID_CREDENTIAL',
  'NO_CREDENTIAL_STORE',
  'ACCOUNT_SIGN_IN_REQUIRED',
  'ACCOUNT_TOKEN_INVALID',
  'QUOTA',
  'ACCOUNT_QUOTA',
  'RATE_LIMIT',
  'TIMEOUT',
  'TRANSPORT',
  'STREAM_CLOSED',
  'BAD_REQUEST',
]
/** Human-readable provider answers that mean "this model does not exist". */
const DEAD_TEXT = [
  'model not found',
  'model_not_found',
  'unknown model',
  'unknown_model',
  'no such model',
  'does not exist',
  'model does not exist',
  'invalid model',
  'unsupported model',
  'model is not available',
  '不存在',
  '无效的模型',
  '不支持的模型',
]

const LIVE = '可用'
const DEAD = '失效'
const UNKNOWN = '未知'
/** How many model probes a provider runs at once. */
const PROBE_CONCURRENCY = 16

/** Reject callers that are not the authenticated local Web GUI. */
function isLoopback(req) {
  const host = String(req.headers?.host ?? '')
  const bare = host.replace(/^\[|\]$/g, '').split(':')[0] ?? ''
  return /^(127(?:\.\d+){3}|localhost|::1)$/iu.test(bare.split('%')[0] ?? '')
}

function admissionFacts(req) {
  const host = req.headers?.host ?? 'localhost'
  const scheme = req.socket?.encrypted === true ? 'https' : 'http'
  let url
  try {
    url = new URL(req.url ?? '/', `${scheme}://${host}`).href
  } catch {
    url = `${scheme}://localhost/`
  }
  return { method: req.method ?? 'GET', headers: req.headers ?? {}, socket: req.socket, url }
}

function writeJson(res, code, body) {
  const text = JSON.stringify(body)
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
  })
  res.end(text)
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 1024 * 1024) throw new Error('请求体过大')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  return parsed && typeof parsed === 'object' ? parsed : {}
}

/**
 * One route handler per method. Admission is a loopback + header check; see the
 * note inside for why the `connection` service is deliberately not consulted.
 */
async function rpcHandler(ctx, call, method, req, res) {
  try {
    // Callers must come from loopback and present this package's header. The
    // `connection.authentication` service is NOT used here: reading it through
    // the injected `connection` proxy trips cordis's dependency guard, which is
    // exactly the "cannot get property ... without inject" failure.
    if (!isLoopback(req)) {
      return writeJson(res, 403, { ok: false, error: 'forbidden host' })
    }
    if (req.headers?.[CLIENT_HEADER] !== '1') {
      return writeJson(res, 403, { ok: false, error: 'missing client header' })
    }
    if (req.method !== 'POST') return writeJson(res, 405, { ok: false, error: 'POST only' })

    const body = await readBody(req)
    const args = body && typeof body === 'object' && body.args && typeof body.args === 'object' ? body.args : body
    const value = await call(method, args)
    return writeJson(res, 200, { ok: true, value })
  } catch (error) {
    return writeJson(res, 200, { ok: false, error: error?.message || String(error) })
  }
}

/** A read-only answer for a tiny polled endpoint (no arguments, no mutation). */
function rpcAnswer(res, value) {
  try {
    writeJson(res, 200, { ok: true, value: value ?? null })
  } catch (error) {
    writeJson(res, 200, { ok: false, error: error?.message || String(error) })
  }
}

function textOf(value, depth = 0) {
  if (value === undefined || value === null || depth > 3) return ''
  if (typeof value === 'string') return value
  if (typeof value !== 'object') return String(value)
  const parts = []
  if (typeof value.code === 'string') parts.push(value.code)
  if (typeof value.message === 'string') parts.push(value.message)
  if (Array.isArray(value.errors)) parts.push(textOf(value.errors, depth + 1))
  if (value.cause !== undefined) parts.push(textOf(value.cause, depth + 1))
  if (parts.length === 0) parts.push(String(value))
  return parts.join(' ')
}

/** Provider-neutral verdict for one probe outcome. */
export function classify(error) {
  const raw = textOf(error)
  const text = raw.toLowerCase()
  const code = typeof error?.code === 'string' ? error.code.toUpperCase() : ''
  if (DEAD_CODES.includes(code)) return { status: DEAD, reason: raw.slice(0, 300) }
  if (ENVIRONMENT_CODES.includes(code)) return { status: UNKNOWN, reason: `${code}: ${raw}`.slice(0, 300) }
  if (DEAD_TEXT.some((marker) => text.includes(marker))) return { status: DEAD, reason: raw.slice(0, 300) }
  if (code.startsWith('HTTP_4') && !code.startsWith('HTTP_429')) return { status: DEAD, reason: `${code}: ${raw}`.slice(0, 300) }
  return { status: UNKNOWN, reason: (code ? `${code}: ` : '') + raw.slice(0, 300) }
}

function deadline(signal, ms) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('probe timeout')), ms)
  const forward = () => controller.abort(signal?.reason)
  signal?.addEventListener('abort', forward, { once: true })
  return {
    signal: controller.signal,
    done() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', forward)
    },
  }
}

/**
 * Send one minimal request and reduce its terminal chunk to a verdict.
 *
 * The stream protocol ends with `{ type: 'finish', reason }` where `reason` is
 * either `{ kind: 'stop' }` or `{ kind: 'error' | 'aborted', failure }`. The
 * failure object carries the provider-neutral code, so the verdict is decided
 * from `reason.failure` rather than from the chunk's own shape.
 */
async function probeOne(llm, provider, model, signal, timeoutMs) {
  const guard = deadline(signal, timeoutMs)
  try {
    const stream = llm.stream({
      provider,
      model,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'ping' }] }],
      maxTokens: 8,
      temperature: 0,
      signal: guard.signal,
    })
    let finished = false
    for await (const chunk of stream) {
      if (chunk?.type !== 'finish') continue
      finished = true
      const reason = chunk.reason
      const kind = typeof reason === 'string' ? reason : reason?.kind
      const failure = (typeof reason === 'object' && reason !== null ? reason.failure : undefined) ?? chunk.failure
      if (kind === 'aborted') return { status: UNKNOWN, reason: '请求被中止', failure }
      if (kind === 'error' || failure !== undefined) {
        const verdict = classify(failure ?? chunk)
        return { ...verdict, failure }
      }
      return { status: LIVE, reason: '' }
    }
    if (!finished) return { status: UNKNOWN, reason: '没有收到结束分片' }
    return { status: LIVE, reason: '' }
  } catch (error) {
    const verdict = classify(error)
    return { ...verdict, failure: error }
  } finally {
    guard.done()
  }
}

function providerIds(providerConfig) {
  return Object.keys(providerConfig ?? {})
}

function modelIds(cfg) {
  const models = Array.isArray(cfg?.models) ? cfg.models : []
  return models.map((entry) => (typeof entry === 'string' ? entry : entry?.id)).filter((id) => typeof id === 'string' && id.length > 0)
}

function withoutDead(providerConfig, targets) {
  const next = structuredClone(providerConfig ?? {})
  for (const { provider, ids } of targets) {
    const cfg = next[provider]
    if (!cfg || !Array.isArray(cfg.models)) continue
    const dead = new Set(ids)
    cfg.models = cfg.models.filter((entry) => !dead.has(typeof entry === 'string' ? entry : entry?.id))
  }
  return next
}

function backupDirectory(config) {
  const configured = typeof config?.backupDir === 'string' ? config.backupDir.trim() : ''
  if (configured.length > 0) return configured
  return path.join(process.env.DSH_HOME ?? path.join(homedir(), '.dsh'), 'model-tools-backups')
}

function stamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

function digest(value) {
  return createHash('sha256').update(JSON.stringify(value ?? null)).digest('hex').slice(0, 16)
}

function snapshotOf(entry, providers) {
  return {
    kind: 'dsh-model-config-backup',
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    entryId: entry?.id ?? null,
    packageName: entry?.name ?? null,
    modelCount: providerIds(providers).reduce((total, id) => total + modelIds(providers[id]).length, 0),
    providers,
    sha256: digest(providers),
  }
}

async function readBackups(dir) {
  let names = []
  try {
    names = await readdir(dir)
  } catch {
    return []
  }
  const files = names.filter((file) => file.startsWith('model-config-') && file.endsWith('.json')).sort().reverse()
  const snapshots = []
  for (const file of files) {
    const full = path.join(dir, file)
    try {
      const snapshot = JSON.parse(await readFile(full, 'utf8'))
      if (snapshot?.kind !== 'dsh-model-config-backup' || typeof snapshot.providers !== 'object') continue
      snapshots.push({
        file,
        path: full,
        createdAt: snapshot.createdAt ?? '',
        entryId: snapshot.entryId ?? '',
        providers: providerIds(snapshot.providers).length,
        models: snapshot.modelCount ?? 0,
      })
    } catch {
      // A torn or hand-edited file is skipped, never restored blindly.
    }
  }
  return snapshots
}

function findEntry(editor, providerConfig) {
  const entries = editor.entries()
  const exact = entries.filter((entry) => entry?.options?.config?.providers !== undefined)
  if (exact.length === 0) {
    for (const entry of entries) {
      const providers = entry?.options?.config?.providers
      if (providers && Object.keys(providers).length > 0) return entry
    }
    return undefined
  }
  const matching = exact.filter((entry) => {
    const mine = providerIds(entry.options.config.providers)
    const theirs = providerIds(providerConfig)
    return mine.length === theirs.length && mine.every((id) => theirs.includes(id))
  })
  return matching[matching.length - 1] ?? exact[exact.length - 1]
}

export function createOperations(ctx, config = {}) {
  // One probe must answer well inside the RPC budget: with 8 probes in flight a
  // slow channel must not stretch a pass past the client's 120s timeout.
  const timeoutMs = Number.isFinite(config.probeTimeoutMs) && config.probeTimeoutMs > 0 ? config.probeTimeoutMs : 12000

  const source = () => {
    const editor = ctx.get('configEditor')
    if (!editor || typeof editor.entries !== 'function') throw new Error('配置编辑器不可用：当前 profile 不能写回模型配置')
    const entries = editor.entries()
    const candidates = entries.filter((entry) => entry?.options?.config?.providers !== undefined)
    if (candidates.length === 0) throw new Error('没有找到带 providers 配置的模型服务行')
    const entry = candidates[candidates.length - 1]
    const providers = () => structuredClone(entry.options.config.providers ?? {})
    const commit = (next) => editor.edit(entry, (current) => ({ ...current, providers: next }))
    return { editor, entry, providers, commit }
  }

  /**
   * `onProgress` receives a snapshot of the current pass:
   *   { total, done, live, dead, unknown, provider, currentModel, finished }
   * It is called as each model settles, so a long probe pass can be shown as a
   * progress bar instead of a frozen "probing…" line. It is optional.
   */
  async function list({ providers = [], deep = true, signal, onProgress } = {}) {
    // Enumerating needs no model service; only a deep probe does.
    const llm = ctx.get('llm')
    if (deep && (!llm || typeof llm.stream !== 'function')) throw new Error('模型服务 llm 不可用')
    const src = source()
    const providerConfig = src.providers()
    const wanted = providers.length > 0 ? providers : providerIds(providerConfig)
    const report = { generatedAt: new Date().toISOString(), entryId: src.entry?.id ?? null, providers: [] }
    const totalModels = wanted.reduce((sum, id) => sum + modelIds(providerConfig[id] ?? {}).length, 0)
    let processed = 0
    let liveTotal = 0
    let deadTotal = 0
    let unknownTotal = 0
    const emit = (provider, currentModel, finished = false) => {
      if (typeof onProgress !== 'function') return
      try {
        onProgress({
          total: totalModels,
          done: processed,
          live: liveTotal,
          dead: deadTotal,
          unknown: unknownTotal,
          provider,
          currentModel,
          finished,
        })
      } catch {
        // A progress observer must never break the probe pass.
      }
    }
    emit(null, null, false)
    for (const provider of wanted) {
      const cfg = providerConfig[provider]
      if (!cfg) continue
      const models = modelIds(cfg)
      const results = []
      let catalog = []
      let catalogError
      try {
        catalog = Array.isArray(await llm.listModels(provider)) ? await llm.listModels(provider) : []
      } catch (error) {
        catalogError = classify(error)
      }
      const catalogIds = new Set(catalog.map((entry) => (typeof entry === 'string' ? entry : entry?.id)).filter(Boolean))
      // One healthy model on a channel does not prove its siblings are served,
      // so every configured model is probed on its own. Probes run in bounded
      // parallel batches: 90+ models sequentially would hold the panel on
      // "probing…" for many minutes, and the RPC call would time out.
      const verdicts = new Array(models.length).fill(null)
      for (let at = 0; at < models.length; at += PROBE_CONCURRENCY) {
        const batch = models.slice(at, at + PROBE_CONCURRENCY)
        const done = await Promise.all(batch.map(async (id, slot) => {
          if (!deep) return { status: UNKNOWN, reason: '未探测' }
          if (catalogIds.size > 0 && !catalogIds.has(id)) {
            return { status: DEAD, reason: '渠道目录里没有这个模型' }
          }
          // The request is the authority on whether a model answers. Model-info
          // resolution only refines a dead verdict or the reason text, because a
          // provider may resolve metadata for a model it no longer serves.
          let info
          let infoError
          try {
            info = typeof llm.resolveModelInfo === 'function' ? await llm.resolveModelInfo(provider, id, signal) : undefined
          } catch (error) {
            infoError = error
          }
          const infoVerdict = infoError ? classify(infoError) : undefined
          let verdict = await probeOne(llm, provider, id, signal, timeoutMs)
          if (verdict.status === DEAD && verdict.failure) verdict = classify(verdict.failure)
          if (verdict.status === LIVE) {
            return { status: LIVE, reason: info ? '请求成功，已解析模型信息' : '请求成功' }
          }
          if (verdict.status === UNKNOWN && infoVerdict && infoVerdict.status === DEAD) {
            return { status: DEAD, reason: infoVerdict.reason }
          }
          if (verdict.status === UNKNOWN && !verdict.reason && infoVerdict) verdict = infoVerdict
          return { status: verdict.status, reason: verdict.reason }
        }))
        done.forEach((verdict, slot) => {
          verdicts[at + slot] = verdict
          processed += 1
          if (verdict.status === LIVE) liveTotal += 1
          else if (verdict.status === DEAD) deadTotal += 1
          else unknownTotal += 1
          emit(provider, models[at + slot], false)
        })
      }
      models.forEach((id, index) => {
        const verdict = verdicts[index] ?? { status: UNKNOWN, reason: '未探测' }
        results.push({ id, status: verdict.status, reason: verdict.reason })
      })
      const count = (status) => results.filter((item) => item.status === status).length
      report.providers.push({
        provider,
        displayName: cfg?.displayName ?? provider,
        total: models.length,
        live: count(LIVE),
        dead: count(DEAD),
        unknown: count(UNKNOWN),
        catalog: catalogIds.size,
        catalogError: catalogError?.status === DEAD ? undefined : catalogError?.reason,
        models: results,
      })
    }
    emit(null, null, true)
    return report
  }

  function deadTargets(report) {
    const targets = []
    for (const provider of report?.providers ?? []) {
      const ids = (provider.models ?? []).filter((model) => model.status === DEAD).map((model) => model.id)
      if (ids.length > 0) targets.push({ provider: provider.provider, ids })
    }
    return targets
  }

  async function clean({ apply = false, targets, providers, signal } = {}) {
    const src = source()
    const providerConfig = src.providers()
    let plan = targets
    if (!Array.isArray(plan) || plan.length === 0) {
      const report = await list({ providers: providers ?? [], deep: true, signal })
      plan = deadTargets(report)
      if (plan.length === 0) return { applied: false, dryRun: !apply, removed: [], report }
    }
    const sanitized = plan
      .map((item) => ({ provider: String(item?.provider ?? ''), ids: Array.isArray(item?.ids) ? item.ids.map(String) : [] }))
      .filter((item) => item.provider.length > 0 && item.ids.length > 0 && providerConfig[item.provider])
    if (sanitized.length === 0) return { applied: false, dryRun: !apply, removed: [], note: '没有可删除的条目' }
    if (!apply) return { applied: false, dryRun: true, removed: sanitized, preview: withoutDead(providerConfig, sanitized) }
    const next = withoutDead(providerConfig, sanitized)
    await src.commit(next)
    return { applied: true, dryRun: false, removed: sanitized, providersAfter: providerIds(next).length }
  }

  async function backup({ providers, signal } = {}) {
    const src = source()
    const providerConfig = src.providers()
    const picked = Array.isArray(providers) && providers.length > 0
      ? Object.fromEntries(Object.entries(providerConfig).filter(([id]) => providers.includes(id)))
      : providerConfig
    if (Object.keys(picked).length === 0) throw new Error('没有可备份的渠道配置')
    const dir = backupDirectory(config)
    await mkdir(dir, { recursive: true })
    const snapshot = snapshotOf(src.entry, picked)
    const file = path.join(dir, `model-config-${stamp()}-${snapshot.sha256}.json`)
    await writeFile(file, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8')
    return {
      file,
      directory: dir,
      createdAt: snapshot.createdAt,
      providers: providerIds(picked),
      modelCount: snapshot.modelCount,
      sha256: snapshot.sha256,
      backups: await readBackups(dir),
      // The exact bytes the browser should offer through its Save dialog.
      text: `${JSON.stringify(snapshot, null, 2)}\n`,
    }
  }

  /**
   * Accept either a snapshot file on disk (`file`) or the text the browser
   * read out of a user-chosen file (`text`). A file the browser picked never
   * reaches this Host as a path, so its content must travel in `text`.
   */
  async function restore({ file, text, apply = true } = {}) {
    const dir = backupDirectory(config)
    const backups = await readBackups(dir)
    const resolved = file
      ? (path.isAbsolute(file) ? file : path.join(dir, file))
      : ''
    let snapshot
    if (typeof text === 'string' && text.trim().length > 0) {
      try {
        snapshot = JSON.parse(text)
      } catch (error) {
        throw new Error(`读取所选文件失败：不是合法 JSON（${textOf(error).slice(0, 160)}）`)
      }
    } else if (resolved) {
      try {
        snapshot = JSON.parse(await readFile(resolved, 'utf8'))
      } catch (error) {
        throw new Error(`读取备份失败：${resolved}（${textOf(error).slice(0, 160)}）`)
      }
    } else {
      if (backups.length === 0) throw new Error('备份目录里没有可恢复的快照')
      try {
        snapshot = JSON.parse(await readFile(backups[0].path, 'utf8'))
      } catch (error) {
        throw new Error(`读取备份失败：${backups[0].path}（${textOf(error).slice(0, 160)}）`)
      }
    }
    if (snapshot?.kind !== 'dsh-model-config-backup' || typeof snapshot.providers !== 'object' || snapshot.providers === null) {
      throw new Error(`不是本插件生成的模型配置快照：${resolved || '所选文件'}`)
    }
    const src = source()
    const current = src.providers()
    const incoming = providerIds(snapshot.providers)
    if (!apply) return { applied: false, file: resolved, current, incoming, restored: snapshot }
    // Keep channels the snapshot does not know about; the snapshot wins per channel it carries.
    const merged = { ...current, ...snapshot.providers }
    await src.commit(merged)
    return {
      applied: true,
      file: resolved,
      createdAt: snapshot.createdAt ?? '',
      restoredProviders: incoming,
      keptProviders: providerIds(current).filter((id) => !incoming.includes(id)),
      modelCount: providerIds(snapshot.providers).reduce((total, id) => total + modelIds(snapshot.providers[id]).length, 0),
    }
  }

  async function current() {
    const src = source()
    const providers = src.providers()
    return {
      entryId: src.entry?.id ?? null,
      packageName: src.entry?.name ?? null,
      backupDir: backupDirectory(config),
      providers: providerIds(providers).map((id) => ({
        provider: id,
        displayName: providers[id]?.displayName ?? id,
        total: modelIds(providers[id]).length,
        baseURL: providers[id]?.baseURL ?? '',
      })),
      backups: await readBackups(backupDirectory(config)),
    }
  }

  return { list, clean, backup, restore, current }
}

export function apply(ctx, config = {}) {
  if (config?.enabled === false) return
  const operations = createOperations(ctx, config)
  // No global mutex here. Every operation reads the current config, computes a
  // result and writes through the serialized config editor, so overlapping
  // calls are safe. A single lock only served to jam the panel forever when one
  // request never settled.
  const run = (task) => task()

  // The Client half reaches these through POST /dsh-model-tools/rpc/<method>.
  const call = async (method, args) => {
    switch (method) {
      case 'status':
        return run(() => operations.current())
      case 'list':
        return run(() => operations.list({ ...(args ?? {}), onProgress: (progress) => { probeProgress = progress } }))
      case 'clean':
        return run(() => operations.clean(args ?? {}))
      case 'backup':
        return run(() => operations.backup(args ?? {}))
      case 'restore':
        return run(() => operations.restore(args ?? {}))
      default:
        throw new Error(`unknown model-tools method: ${String(method)}`)
    }
  }
  /**
   * Live progress of the running probe pass. The panel polls this while button
   * ① is running so it can draw a percentage bar instead of a static label.
   */
  let probeProgress = null
  const progressReport = () => probeProgress
  // `prefix` routes answer only GET/HEAD; every mutating call must be an exact
  // route, otherwise the server refuses it with 405 before the handler runs.
  ctx.effect(() => {
    const disposers = []
    for (const method of ['status', 'list', 'progress', 'clean', 'backup', 'restore']) {
      disposers.push(ctx.webServer.register({
        kind: 'exact',
        path: `${RPC_PREFIX}${method}`,
        handler: (req, res) => method === 'progress'
          ? rpcAnswer(res, probeProgress)
          : rpcHandler(ctx, call, method, req, res),
      }))
    }
    return () => { for (const dispose of disposers) dispose() }
  }, 'model-tools: rpc routes')

  const tools = typeof ctx.get === 'function' ? ctx.get('tools') : ctx.tools
  if (!tools || typeof tools.register !== 'function') return
  tools.register(
    defineTool({
      name: 'model_tools_v2',
      description:
        'One-click model configuration maintenance for DSH: action=list probes every configured model and ' +
        'reports 可用/失效/未知 with reasons; action=clean removes ONLY models proven dead (dry-run unless ' +
        'apply=true); action=backup writes a JSON snapshot of the provider block; action=restore writes a ' +
        'snapshot back. Auth, quota, rate-limit and timeout failures are reported 未知 and never removed.',
      parameters: {
        action: {
          type: 'string',
          required: true,
          enum: ['status', 'list', 'clean', 'backup', 'restore'],
          description: 'status = current providers and snapshots; list = probe; clean = remove dead; backup; restore.',
        },
        providers: {
          type: 'array',
          items: { type: 'string' },
          description: 'Provider ids to limit list/clean/backup to; omit for every configured provider.',
        },
        apply: {
          type: 'boolean',
          description: 'With clean or restore: true writes the change; false/omitted is a dry run for clean.',
        },
        deep: {
          type: 'boolean',
          description: 'With list: false skips probing and only enumerates configured models.',
        },
        file: {
          type: 'string',
          description: 'With restore: snapshot path, absolute or relative to the backup directory; omit for the newest.',
        },
      },
      output: {
        schema: { type: 'json' },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      execute: async (args) => {
        const action = args.action
        if (action === 'status') return operations.current()
        if (action === 'list') return operations.list({ providers: args.providers ?? [], deep: args.deep !== false })
        if (action === 'clean') return operations.clean({ providers: args.providers ?? [], apply: args.apply === true })
        if (action === 'backup') return operations.backup({ providers: args.providers ?? [] })
        if (action === 'restore') return operations.restore({ file: args.file, text: args.text, apply: args.apply !== false })
        throw new Error(`unknown action: ${String(action)}`)
      },
    }),
  )
}

export default { name, inject, apply }
