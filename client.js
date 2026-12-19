/**
 * @local/model-tools — Client half.
 *
 * Registers one sidebar panel icon and the matching `main` panel. The panel
 * carries the four one-click actions; every action is a POST to the Host's
 * `/dsh-model-tools/rpc/<method>` route, registered by this package's Host half.
 */
window.__ModuleLoader__.load({
  id: '@local/model-tools-v2',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const PANEL = 'model-tools-v2'

    /**
     * `styles` is a factory-scope builtin. It is only injected when the module
     * declares it, so this read is guarded and a missing one degrades to plain
     * unstyled DOM rather than throwing.
     */
    const styleApi = typeof styles !== 'undefined' ? styles : undefined

    /**
     * Put the panel's CSS into the document. Prefer the injected `styles`
     * builtin when present; otherwise create the <style> element directly —
     * static bundles have no `styles` builtin, which is why earlier attempts
     * rendered the panel as plain unstyled DOM.
     */
    function installStyle() {
      if (styleApi && typeof styleApi.insert === 'function') {
        try { return styleApi.insert(CSS) } catch { /* fall through to DOM */ }
      }
      if (typeof document === 'undefined' || !document.head) return undefined
      const existing = document.getElementById('mt-model-tools-style')
      if (existing) return () => {}
      const tag = document.createElement('style')
      tag.id = 'mt-model-tools-style'
      tag.textContent = CSS
      document.head.appendChild(tag)
      return () => { if (tag.parentNode) tag.parentNode.removeChild(tag) }
    }

    const CSS = `
.mt-root { height: 100%; overflow-y: auto; box-sizing: border-box; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); }
.mt-page { max-width: 920px; margin: 0 auto; padding: 28px 32px 64px; display: flex; flex-direction: column; gap: 22px; }

.mt-head { display: flex; flex-direction: column; gap: 6px; }
.mt-title { font-size: 20px; font-weight: 650; margin: 0; line-height: 1.3; letter-spacing: -0.01em; }
.mt-sub { font-size: 13px; color: var(--dsw-alias-label-secondary); line-height: 1.55; max-width: 62ch; }

.mt-actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; }
.mt-btn { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; padding: 15px 17px; border-radius: 12px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); cursor: pointer; font: inherit; text-align: left; line-height: 1.4; transition: border-color .16s ease, background .16s ease, transform .16s ease; }
.mt-btn:hover:not(:disabled) { border-color: var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); }
.mt-btn:active:not(:disabled) { transform: translateY(1px); }
.mt-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.mt-btn:disabled { opacity: .5; cursor: default; }
.mt-btn[data-tone="primary"] { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, transparent); }
.mt-btn-num { font-size: 11px; font-weight: 650; letter-spacing: .08em; color: var(--dsw-alias-brand-primary); }
.mt-btn[data-tone="primary"] .mt-btn-label { color: var(--dsw-alias-brand-primary); }
.mt-btn-label { font-size: 14px; font-weight: 600; }
.mt-btn-hint { font-size: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.5; }

.mt-status { display: flex; align-items: flex-start; gap: 9px; padding: 11px 14px; border-radius: 10px; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.mt-dot { width: 8px; height: 8px; border-radius: 50%; margin-top: 6px; background: var(--dsw-alias-state-idle-primary); flex: none; }
.mt-dot[data-tone="run"] { background: var(--dsw-alias-brand-primary); }
.mt-dot[data-tone="ok"] { background: var(--dsw-alias-state-success-primary); }
.mt-dot[data-tone="err"] { background: var(--dsw-alias-state-error-primary); }
.mt-dot[data-tone="warn"] { background: var(--dsw-alias-state-warn-primary); }
.mt-status[data-tone="err"] { color: var(--dsw-alias-state-error-primary); }
.mt-status[data-tone="ok"] { color: var(--dsw-alias-label-primary); }

.mt-card { border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; background: var(--dsw-alias-bg-layer-1); padding: 16px 18px; display: flex; flex-direction: column; gap: 12px; }
.mt-card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.mt-card-title { font-size: 14px; font-weight: 650; }
.mt-counts { font-size: 12px; color: var(--dsw-alias-label-secondary); display: flex; gap: 10px; flex-wrap: wrap; }
.mt-chips { display: flex; gap: 6px; flex-wrap: wrap; }
.mt-chip { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.mt-chip[data-tone="ok"] { color: var(--dsw-alias-state-success-primary); }
.mt-chip[data-tone="err"] { color: var(--dsw-alias-state-error-primary); }
.mt-chip[data-tone="warn"] { color: var(--dsw-alias-state-warn-primary); }

.mt-list { display: flex; flex-direction: column; gap: 4px; max-height: 340px; overflow-y: auto; margin: 0 -6px; padding: 0 6px; }
.mt-row { display: grid; grid-template-columns: 46px minmax(0, 1fr); gap: 12px; align-items: start; padding: 7px 10px; border-radius: 8px; font-size: 12.5px; }
.mt-row:nth-child(odd) { background: var(--dsw-alias-bg-layer-2); }
.mt-tag { font-size: 11px; font-weight: 650; padding: 1px 0; letter-spacing: .02em; }
.mt-tag[data-status="可用"] { color: var(--dsw-alias-state-success-primary); }
.mt-tag[data-status="失效"] { color: var(--dsw-alias-state-error-primary); }
.mt-tag[data-status="未知"] { color: var(--dsw-alias-state-warn-primary); }
.mt-model { font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace; font-size: 12px; color: var(--dsw-alias-label-primary); word-break: break-all; line-height: 1.45; }
.mt-reason { color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.5; margin-top: 3px; word-break: break-word; }
.mt-empty { font-size: 12.5px; color: var(--dsw-alias-label-secondary); line-height: 1.6; padding: 4px 0; }

.mt-kv { display: grid; grid-template-columns: 88px minmax(0, 1fr); gap: 8px 16px; font-size: 12.5px; margin: 0; }
.mt-kv dt { color: var(--dsw-alias-label-secondary); }
.mt-kv dd { margin: 0; word-break: break-all; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.45; }

.mt-btn-inline { display: inline-flex; align-items: center; gap: 6px; margin-top: 8px; padding: 5px 12px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; cursor: pointer; transition: border-color .16s ease, background .16s ease; }
.mt-btn-inline:hover:not(:disabled) { border-color: var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); }
.mt-btn-inline:disabled { opacity: .5; cursor: default; }
.mt-foot { font-size: 11.5px; color: var(--dsw-alias-label-secondary); line-height: 1.65; padding-top: 2px; border-top: 1px solid var(--dsw-alias-border-l1); }
.mt-progress { gap: 10px; }
.mt-bar { height: 10px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
.mt-bar-fill { height: 100%; border-radius: 999px; background: var(--dsw-alias-brand-primary); transition: width .25s ease; }
`

    function unwrap(value) {
      let current = value
      for (let i = 0; i < 4; i += 1) {
        if (current && typeof current === 'object' && current.ok !== undefined && ('value' in current || 'error' in current)) {
          if (current.ok === false) throw new Error(typeof current.error === 'string' ? current.error : JSON.stringify(current.error))
          current = current.value
          continue
        }
        break
      }
      return current
    }

    const RPC_BASE = '/dsh-model-tools/rpc/'
    const CLIENT_HEADER = 'x-dsh-model-tools'

    /**
     * Call the Host half through its registered route. Every method is a POST
     * of `{ args }`; the reply is `{ ok, value }` or `{ ok: false, error }`.
     */
    async function call(method, args) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 600000)
      let response
      try {
        response = await fetch(`${RPC_BASE}${method}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', [CLIENT_HEADER]: '1' },
          body: JSON.stringify({ args: args === undefined ? {} : args }),
          signal: controller.signal,
        })
      } catch (error) {
        if (controller.signal.aborted) throw new Error('请求超时：宿主 600 秒没有响应')
        throw new Error(`无法连接到插件宿主：${error?.message ?? error}`)
      } finally {
        clearTimeout(timer)
      }
      const body = await response.json().catch(() => undefined)
      if (!body) throw new Error(`宿主返回 ${response.status}`)
      return unwrap(body)
    }

    function Icon(props) {
      const size = typeof props?.size === 'number' ? props.size : 18
      return h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', 'aria-hidden': true, style: { display: 'block' } },
        h('path', { d: 'M4 7h16M4 12h10M4 17h7', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
        h('circle', { cx: 18.5, cy: 12, r: 1.6, fill: 'currentColor' }),
        h('circle', { cx: 15.5, cy: 17, r: 1.6, fill: 'currentColor' }))
    }

    function Tag(props) {
      return h('span', { className: 'mt-tag', 'data-status': props.status }, props.status)
    }

    function ModelRow(props) {
      const model = props.model
      return h('div', { className: 'mt-row' },
        h(Tag, { status: model.status }),
        h('div', null,
          h('div', { className: 'mt-model' }, model.id),
          model.reason ? h('div', { className: 'mt-reason' }, model.reason) : null))
    }

    function ProviderCard(props) {
      const provider = props.provider
      return h('section', { className: 'mt-card' },
        h('div', { className: 'mt-card-head' },
          h('span', { className: 'mt-card-title' }, `${provider.displayName || provider.provider}（${provider.provider}）`),
          h('span', { className: 'mt-chips' },
            h('span', { className: 'mt-chip' }, `共 ${provider.total}`),
            h('span', { className: 'mt-chip', 'data-tone': provider.live > 0 ? 'ok' : undefined }, `可用 ${provider.live}`),
            h('span', { className: 'mt-chip', 'data-tone': provider.dead > 0 ? 'err' : undefined }, `失效 ${provider.dead}`),
            h('span', { className: 'mt-chip', 'data-tone': provider.unknown > 0 ? 'warn' : undefined }, `未知 ${provider.unknown}`))),
        provider.catalogError ? h('div', { className: 'mt-empty' }, `目录读取失败：${provider.catalogError}`) : null,
        provider.models.length === 0
          ? h('div', { className: 'mt-empty' }, '这个渠道没有配置模型。')
          : h('div', { className: 'mt-list' }, provider.models.map((model) => h(ModelRow, { key: model.id, model })))
      )
    }

    function Panel() {
      const [busy, setBusy] = React.useState('')
      const [status, setStatus] = React.useState({ tone: 'idle', text: '就绪' })
      const [report, setReport] = React.useState(null)
      const [backups, setBackups] = React.useState([])
      const [current, setCurrent] = React.useState(null)
      const [progress, setProgress] = React.useState(null)
      const progressTimer = React.useRef(null)

      React.useEffect(() => () => {
        if (progressTimer.current) clearInterval(progressTimer.current)
      }, [])

      const refresh = React.useCallback(async (quiet) => {
        if (!quiet) setStatus({ tone: 'run', text: '读取当前配置…' })
        try {
          const snapshot = await call('status')
          setCurrent(snapshot)
          setBackups(Array.isArray(snapshot?.backups) ? snapshot.backups : [])
          if (!quiet) setStatus({ tone: 'idle', text: '就绪' })
        } catch (error) {
          setStatus({ tone: 'err', text: `读取失败：${error?.message ?? error}` })
        }
      }, [])

      React.useEffect(() => { refresh(true) }, [refresh])

      const run = async (key, label, task) => {
        setBusy(key)
        setStatus({ tone: 'run', text: `${label}…` })
        try {
          const value = await task()
          return value
        } catch (error) {
          setStatus({ tone: 'err', text: `${label}失败：${error?.message ?? error}` })
          return undefined
        } finally {
          setBusy('')
        }
      }

      const onList = () => run('list', '正在逐个探测模型（渠道多时会跑一会儿）', async () => {
        setProgress(null)
        // Poll the Host's live progress while the probe pass is running; the
        // `list` call itself only answers once every model has a verdict.
        const poll = setInterval(async () => {
          try {
            const live = await call('progress')
            if (live) setProgress(live)
          } catch { /* keep polling: a transient miss must not stop the bar */ }
        }, 400)
        progressTimer.current = poll
        try {
          const value = await call('list', {})
          setReport(value)
          const live = (value?.providers ?? []).reduce((sum, item) => sum + item.live, 0)
          const dead = (value?.providers ?? []).reduce((sum, item) => sum + item.dead, 0)
          const unknown = (value?.providers ?? []).reduce((sum, item) => sum + item.unknown, 0)
          setStatus({ tone: dead > 0 ? 'warn' : 'ok', text: `探测完成：可用 ${live}、失效 ${dead}、未知 ${unknown}` })
          return value
        } finally {
          clearInterval(poll)
          progressTimer.current = null
          setProgress(null)
        }
      }).then((value) => (value === undefined ? undefined : value))

      const onClean = () => {
        const deadRows = []
        for (const provider of report?.providers ?? []) {
          for (const model of provider.models ?? []) if (model.status === '失效') deadRows.push(`${provider.provider} / ${model.id}`)
        }
        const message = deadRows.length > 0
          ? `将删除以下 ${deadRows.length} 个确认失效的模型：\n\n${deadRows.join('\n')}\n\n继续吗？`
          : '还没有探测结果。会先探测一遍，只删除确认失效的模型。继续吗？'
        if (!window.confirm(message)) return
        run('clean', '正在删除失效模型', async () => {
          // Reuse the verdicts from button ① so the Host does not probe all 90+
          // models again just to find the same dead ones.
          const targets = []
          for (const provider of report?.providers ?? []) {
            const ids = (provider.models ?? []).filter((model) => model.status === '失效').map((model) => model.id)
            if (ids.length > 0) targets.push({ provider: provider.provider, ids })
          }
          const args = targets.length > 0 ? { apply: true, targets } : { apply: true }
          const value = await call('clean', args)
          const removed = (value?.removed ?? []).reduce((sum, item) => sum + (item.ids?.length ?? 0), 0)
          setStatus({
            tone: removed > 0 ? 'ok' : 'idle',
            text: removed > 0 ? `已删除 ${removed} 个失效模型，配置已写回` : '没有确认失效的模型，配置未改动',
          })
          return refresh(true)
        })
      }

      /** Save text to a file through the browser, offering the given name. */
      const saveTextFile = (text, filename) => {
        try {
          const blob = new Blob([text], { type: 'application/json' })
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a')
          a.href = url
          a.download = filename
          a.style.display = 'none'
          document.body.appendChild(a)
          a.click()
          document.body.removeChild(a)
          setTimeout(() => URL.revokeObjectURL(url), 30000)
          return true
        } catch {
          return false
        }
      }

      const onBackup = () => run('backup', '正在备份配置', async () => {
        const value = await call('backup', {})
        setBackups(Array.isArray(value?.backups) ? value.backups : [])
        const name = String(value?.file ?? '').split(/[\\/]/).pop() || 'model-config.json'
        const saved = saveTextFile(value?.text ?? '', name)
        setStatus({
          tone: saved ? 'ok' : 'warn',
          text: saved ? `已生成备份并弹出保存框：${name}` : `已备份到 ${value?.file ?? ''}（当前环境不支持保存框）`,
        })
        return value
      })

      /** Open the OS file chooser and hand back the chosen file's text. */
      const pickTextFile = () => new Promise((resolve) => {
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = '.json,application/json'
        input.style.display = 'none'
        let settled = false
        const finish = (value) => {
          if (settled) return
          settled = true
          if (input.parentNode) input.parentNode.removeChild(input)
          resolve(value)
        }
        input.onchange = async () => {
          const file = input.files?.[0]
          if (!file) return finish(null)
          try {
            finish({ name: file.name, text: await file.text() })
          } catch {
            finish(null)
          }
        }
        document.body.appendChild(input)
        input.click()
      })

      const onRestore = () => run('restore', '正在恢复配置', async () => {
        const picked = await pickTextFile()
        if (!picked) {
          setStatus({ tone: 'idle', text: '没有选择文件，恢复动作已取消' })
          return undefined
        }
        const value = await call('restore', { text: picked.text, apply: true })
        setStatus({ tone: 'ok', text: `已用 ${picked.name} 恢复 ${value?.modelCount ?? 0} 个模型 / ${(value?.restoredProviders ?? []).length} 个渠道` })
        return refresh(true)
      })

      const buttons = [
        { key: 'list', num: '01', label: '查询可用模型', hint: '逐个探测配置里的模型，标出可用 / 失效 / 未知', onClick: onList, tone: 'primary' },
        { key: 'clean', num: '02', label: '删除失效配置', hint: '只删确认失效的模型，认证、限流、超时一律不动', onClick: onClean },
        { key: 'backup', num: '03', label: '备份模型配置', hint: '生成快照并弹出保存框，由你选存放位置', onClick: onBackup },
        { key: 'restore', num: '04', label: '恢复模型配置', hint: '弹出打开文件框，选一份快照文件恢复', onClick: onRestore },
      ]

      const totalModels = (current?.providers ?? []).reduce((sum, item) => sum + item.total, 0)

      const configCard = current
        ? h('section', { className: 'mt-card' },
          h('div', { className: 'mt-card-head' },
            h('span', { className: 'mt-card-title' }, '当前配置'),
            h('span', { className: 'mt-chips' },
              h('span', { className: 'mt-chip' }, `${(current.providers ?? []).length} 个渠道`),
              h('span', { className: 'mt-chip' }, `${totalModels} 个模型`))),
          h('dl', { className: 'mt-kv' },
            h('dt', null, '配置行'), h('dd', null, `${current.entryId ?? '-'}　${current.packageName ?? ''}`),
            h('dt', null, '备份目录'), h('dd', null, current.backupDir ?? '-')),
          h('div', { className: 'mt-list' }, (current.providers ?? []).map((item) => h('div', { key: item.provider, className: 'mt-row' },
            h('span', { className: 'mt-tag', 'data-status': '可用' }, item.provider),
            h('div', null,
              h('div', { className: 'mt-model' }, item.displayName),
              h('div', { className: 'mt-reason' }, `${item.total} 个模型${item.baseURL ? `　${item.baseURL}` : ''}`))))))
        : h('section', { className: 'mt-card' },
          h('div', { className: 'mt-card-head' }, h('span', { className: 'mt-card-title' }, '当前配置')),
          h('div', { className: 'mt-empty' }, '正在读取当前配置…'))

      const snapshotCard = h('section', { className: 'mt-card' },
        h('div', { className: 'mt-card-head' },
          h('span', { className: 'mt-card-title' }, '配置快照'),
          h('span', { className: 'mt-chips' }, h('span', { className: 'mt-chip' }, `${backups.length} 份`))),
        backups.length === 0
          ? h('div', { className: 'mt-empty' }, '还没有快照。点「备份模型配置」生成一份，之后就能用它恢复。')
          : h('div', { className: 'mt-list' }, backups.map((item, index) => h('div', { key: item.file, className: 'mt-row' },
            h('span', { className: 'mt-tag', 'data-status': index === 0 ? '可用' : '未知' }, index === 0 ? '最新' : '历史'),
            h('div', null,
              h('div', { className: 'mt-model' }, item.file),
              h('div', { className: 'mt-reason' }, `${item.createdAt || '未知时间'}　${item.providers} 渠道 / ${item.models} 模型`),
              h('button', {
                type: 'button',
                className: 'mt-btn-inline',
                disabled: busy !== '',
                onClick: () => run('restore', '正在用这一份快照恢复', async () => {
                  const value = await call('restore', { file: item.path, apply: true })
                  setStatus({ tone: 'ok', text: `已用 ${item.file} 恢复 ${value?.modelCount ?? 0} 个模型 / ${(value?.restoredProviders ?? []).length} 个渠道` })
                  return refresh(true)
                }),
              }, '用这一份恢复'))))))

      return h('div', { className: 'mt-root' },
        h('div', { className: 'mt-page' },
          h('div', { className: 'mt-head' },
            h('h1', { className: 'mt-title' }, '模型配置工具'),
            h('p', { className: 'mt-sub' }, '查询、清理、备份、恢复，四件事都在这一页。删除和恢复都会先过配置编辑器校验，再写回 profile。')),
          h('div', { className: 'mt-actions' }, buttons.map((button) => h('button', {
            key: button.key,
            type: 'button',
            className: 'mt-btn',
            'data-tone': button.tone,
            disabled: busy !== '',
            onClick: button.onClick,
          },
          h('span', { className: 'mt-btn-num' }, button.num),
          h('span', { className: 'mt-btn-label' }, button.label),
          h('span', { className: 'mt-btn-hint' }, button.hint)))),
          h('div', { className: 'mt-status', 'data-tone': busy ? 'run' : status.tone },
            h('span', { className: 'mt-dot', 'data-tone': busy ? 'run' : status.tone }),
            h('span', null, status.text)),
          progress ? h('section', { className: 'mt-card mt-progress' },
            h('div', { className: 'mt-card-head' },
              h('span', { className: 'mt-card-title' }, `正在探测 ${progress.provider ?? ''}`),
              h('span', { className: 'mt-chips' },
                h('span', { className: 'mt-chip' }, `${progress.done} / ${progress.total}`),
                h('span', { className: 'mt-chip', 'data-tone': 'ok' }, `可用 ${progress.live}`),
                h('span', { className: 'mt-chip', 'data-tone': progress.dead > 0 ? 'err' : undefined }, `失效 ${progress.dead}`),
                h('span', { className: 'mt-chip', 'data-tone': progress.unknown > 0 ? 'warn' : undefined }, `未知 ${progress.unknown}`))),
            h('div', { className: 'mt-bar' },
              h('div', { className: 'mt-bar-fill', style: { width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%` } })),
            progress.currentModel
              ? h('div', { className: 'mt-reason' }, `最近：${progress.currentModel}`)
              : null)
            : null,
          report
            ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
              (report.providers ?? []).map((provider) => h(ProviderCard, { key: provider.provider, provider })))
            : configCard,
          snapshotCard,
          h('div', { className: 'mt-foot' }, '认证失败、限流、超时的模型只会标成「未知」，永远不会被删除。'))
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        // `styles` is a builtin of the dynamic runner only; a static bundle's
        // factory never receives it. Insert one <style> element ourselves so the
        // panel is styled regardless of which loader mounted this module.
        const disposeStyle = installStyle()
        if (disposeStyle) ctx.effect(() => disposeStyle)
        // `sidebar.panellist` and `main` are real slots; register straight into them.
        // `sidebar.panel.icon` is a factory, so it must not be treated as an inject target.
        ctx.effect(() => ctx.slots.register(
          { name: 'sidebar.panellist', id: PANEL, order: 20, label: '模型配置工具' },
          Icon,
        ))
        ctx.effect(() => ctx.slots.register({ name: 'main', key: PANEL }, Panel))
      },
    }
  },
})
// rev bump: 224014232
