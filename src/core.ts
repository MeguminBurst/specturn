type Obj = Record<string, any>
type Rank = 'break' | 'review' | 'info'
export type Change = {
  rank: Rank
  api: string
  field: string
  what: string
  why: string
  before: unknown
  after: unknown
}
export function validate(input: unknown): Obj {
  const o = input as Obj
  if (
    !/^3\.[01]\./.test(o?.openapi) ||
    !o.paths ||
    typeof o.paths !== 'object' ||
    Array.isArray(o.paths)
  )
    throw Error('请选择包含 paths 的 OpenAPI 3.0 或 3.1 JSON 文件')
  return o
}
const methods = ['get', 'put', 'post', 'delete', 'patch', 'head', 'options', 'trace']
const keys = (a: Obj = {}, b: Obj = {}) =>
  Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).sort()
const prop = (obj: Obj | undefined, k: string) => (obj && Object.hasOwn(obj, k) ? obj[k] : undefined)
function resolve(root: Obj, v: Obj | undefined) {
  const visited = new Set<string>()
  while (v?.$ref) {
    const key: string = v.$ref
    if (!key.startsWith('#/') || visited.has(key) || visited.size >= 64) return undefined
    visited.add(key)
    v = key
      .substring(2)
      .split('/')
      .reduce<Obj | undefined>(
        (o, s) => prop(o, decodeURIComponent(s).replaceAll('~1', '/').replaceAll('~0', '~')),
        root,
      )
  }
  return v
}
const types = (o: Obj): string[] =>
  o.type == null ? [] : [...new Set([...[o.type].flat(), ...(o.nullable ? ['null'] : [])])].sort()
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const sub = (x: unknown[], y: unknown[]) => x.every((z) => y.some((q) => same(q, z)))
export function compare(first: unknown, second: unknown) {
  const a = validate(first),
    b = validate(second),
    changes: Change[] = []
  let api = 'GLOBAL',
    budget = 30000
  function add(rank: Rank, field: string, what: string, why: string, before?: unknown, after?: unknown) {
    if (changes.length >= 5000) throw Error('差异过多，请拆分接口文件')
    changes.push({ rank, field, api, what, why, before, after })
  }
  const manual = (field: string, x: unknown, y: unknown) =>
    add('review', field, '需要人工确认', '请核对实际服务行为与客户端的解析方式。', x, y)
  function pair(x: Obj, y: Obj, f: string): [Obj, Obj] | undefined {
    const p = resolve(a, x),
      q = resolve(b, y)
    if (
      !p ||
      !q ||
      [x, y].some(
        (z) => z?.$ref && Object.keys(z).some((k) => !['$ref', 'description', 'summary'].includes(k)),
      )
    ) {
      add(
        'review',
        f,
        '无法完整展开引用',
        '检查外部引用、引用循环、并列约束或布尔 schema。工具只读取当前文件。',
        x,
        y,
      )
      return
    }
    return [p, q]
  }
  function schema(x: Obj, y: Obj, f: string, input: boolean, stack: [Obj, Obj][] = []) {
    if (--budget < 0) throw Error('超过 30,000 个 schema 节点，请拆分后重试')
    const both = pair(x, y, f)
    if (!both) return
    const [u, v] = both
    if (stack.some(([p, q]) => p === u && q === v)) return
    if (stack.length > 64) {
      manual(f, x, y)
      return
    }
    const child = (xx: Obj, yy: Obj, path: string) => schema(xx, yy, path, input, [...stack, both])
    const classify = (risk: boolean, path: string, title: string, prev: unknown, next: unknown) => {
      const why = input
        ? '兼容旧客户端提交的值，或先迁移所有调用方再收紧校验。'
        : '维持原响应保证，或先让旧客户端能处理新的返回值。'
      add(
        risk ? 'break' : 'info',
        path,
        title,
        risk ? why : '当前变更方向保留了已有约定。仍可补充边界测试。',
        prev,
        next,
      )
    }
    if (
      ['oneOf', 'allOf', 'anyOf', 'not', 'if', 'prefixItems', 'contains', 'patternProperties'].some(
        (k) => u[k] !== undefined || v[k] !== undefined,
      )
    ) {
      manual(f, u, v)
      return
    }
    const old = types(u),
      now = types(v)
    const accepts = (t: string[], s: string[]) =>
      !s.length ||
      (!!t.length && t.every((k) => s.includes(k) || (k === 'integer' && s.includes('number'))))
    if (!same(old, now))
      classify(
        input ? !accepts(old, now) : !accepts(now, old),
        f,
        '值类型变更',
        old.length ? old : '任意',
        now.length ? now : '任意',
      )
    if ((u.enum || v.enum) && !(u.enum && v.enum && sub(u.enum, v.enum) && sub(v.enum, u.enum))) {
      const [src, dst] = input ? [u.enum, v.enum] : [v.enum, u.enum]
      classify(!!dst && (!src || !sub(src, dst)), f, '枚举集合变更', u.enum, v.enum)
    }
    for (const key of ['minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems']) {
      const lo = key.startsWith('min'),
        fallback = lo ? -Infinity : Infinity
      const x1 = u[key] ?? fallback,
        y1 = v[key] ?? fallback
      if (x1 !== y1)
        classify(lo === input ? x1 < y1 : x1 > y1, f + '.' + key, '边界条件变更', u[key], v[key])
    }
    for (const key of [
      'pattern',
      'exclusiveMinimum',
      'exclusiveMaximum',
      'format',
      'uniqueItems',
      'multipleOf',
      'const',
      'readOnly',
      'writeOnly',
      'additionalProperties',
      'discriminator',
    ]) {
      if (!same(u[key], v[key])) manual(f + '.' + key, u[key], v[key])
    }
    if (u.items !== undefined || v.items !== undefined) child(u.items ?? {}, v.items ?? {}, f + '[]')
    const left = u.properties ?? {},
      right = v.properties ?? {}
    for (const k of new Set<string>([
      ...keys(left, right),
      ...(u.required ?? []),
      ...(v.required ?? []),
    ])) {
      const oldReq = !!u.required?.includes(k),
        newReq = !!v.required?.includes(k),
        path = f + '.' + k
      const l = prop(left, k),
        r = prop(right, k)
      if (
        (input ? 'readOnly' : 'writeOnly') in (r || l || {}) &&
        (r || l)[input ? 'readOnly' : 'writeOnly']
      ) {
        if (!same(l, r)) manual(path, l, r)
        continue
      }
      if (oldReq !== newReq)
        classify(
          input ? newReq : oldReq,
          path,
          newReq ? '字段改为必填' : '撤销必填保证',
          oldReq ? '必填' : l ? '可选' : '未声明',
          newReq ? '必填' : r ? '可选' : '未声明',
        )
      if (l !== undefined && r !== undefined) child(l, r, path)
      else if (oldReq === newReq) {
        if (l !== undefined)
          add(
            input && v.additionalProperties !== false ? 'review' : input ? 'break' : 'review',
            path,
            '移除字段',
            '核对未知字段处理和前端是否依赖这个值。',
            l,
          )
        else if (r !== undefined)
          add(oldReq ? 'review' : 'info', path, '新增字段', '确认调用方允许扩展属性。', undefined, r)
      }
    }
  }
  function body(x: Obj, y: Obj, f: string, input: boolean) {
    const both = pair(x, y, f)
    if (!both) return
    const [p, q] = both
    if (input && !p.required && q.required)
      add('break', f, '请求体变为必填', '保留无请求体调用的默认行为。', false, true)
    for (const mime of keys(p.content, q.content)) {
      const l = prop(p.content, mime),
        r = prop(q.content, mime),
        path = f + ' ' + mime
      if (!l || !r)
        add(
          !r ? 'break' : input ? 'info' : 'review',
          path,
          !r ? '移除媒体类型' : '新增媒体类型',
          '检查 Accept 与 Content-Type 协商。',
          l,
          r,
        )
      else schema(l.schema ?? {}, r.schema ?? {}, path, input)
    }
  }
  const endpoints = new Set<string>()
  for (const path of keys(a.paths, b.paths)) {
    if (!path.startsWith('/')) continue
    api = path
    const paths = pair(prop(a.paths, path) ?? {}, prop(b.paths, path) ?? {}, path)
    if (!paths) continue
    const [p, q] = paths
    for (const m of methods) {
      const x = p[m],
        y = q[m]
      if (!x && !y) continue
      api = m.toUpperCase() + ' ' + path
      endpoints.add(api)
      if (!x || !y) {
        add(
          !y ? 'break' : 'info',
          'operation',
          !y ? '移除接口' : '新增接口',
          !y ? '先标记废弃并保留过渡期，跟踪调用量。' : '为新接口添加示例与权限测试。',
          x?.operationId ?? (x ? api : undefined),
          y?.operationId ?? (y ? api : undefined),
        )
        continue
      }
      if (!same(x.security ?? a.security, y.security ?? b.security))
        manual('security', x.security ?? a.security, y.security ?? b.security)
      function params(root: Obj, item: Obj, op: Obj) {
        const out = new Map<string, Obj>()
        for (const ref of [...(item.parameters ?? []), ...(op.parameters ?? [])]) {
          const param = resolve(root, ref)
          if (!param) {
            manual('parameter', ref, undefined)
            continue
          }
          out.set(
            param.in + '.' + (param.in === 'header' ? String(param.name).toLowerCase() : param.name),
            param,
          )
        }
        return out
      }
      const lp = params(a, p, x),
        rp = params(b, q, y)
      for (const k of new Set([...lp.keys(), ...rp.keys()])) {
        const l = lp.get(k),
          r = rp.get(k)
        if (!r) add('review', k, '移除请求参数', '核对旧请求的处理行为。', l)
        else if (!l?.required && r.required)
          add(
            'break',
            k,
            '请求参数变为必填',
            '允许参数缺省并提供默认值。',
            l ? '可选' : '未声明',
            '必填',
          )
        else if (!l || (l.required && !r.required))
          add('info', k, '允许可选参数', '保留默认行为。', l ? '必填' : '未声明', '可选')
        if (l && r) schema(l.schema ?? {}, r.schema ?? {}, k, true)
      }
      if (x.requestBody && !y.requestBody) manual('body', x.requestBody, undefined)
      else if (y.requestBody) body(x.requestBody ?? {}, y.requestBody, 'body', true)
      for (const status of keys(x.responses, y.responses)) {
        const l = prop(x.responses, status),
          r = prop(y.responses, status)
        if (!l || !r)
          add(
            !r && status.startsWith('2') ? 'break' : 'review',
            'response ' + status,
            !r ? '移除响应状态' : '新增响应状态',
            '确认调用方能处理新的状态分支。',
            l?.description,
            r?.description,
          )
        else body(l, r, 'response ' + status, false)
      }
    }
  }
  const weight = { break: 0, review: 1, info: 2 }
  return { total: endpoints.size, changes: changes.sort((x, y) => weight[x.rank] - weight[y.rank]) }
}
export const label = { break: '不兼容', review: '待确认', info: '提示' }
export function markdown(report: ReturnType<typeof compare>) {
  const esc = (s: string) => s.replace(/[|<>\r\n`]/g, ' ')
  return (
    [
      '# SpecTurn',
      '',
      report.total + ' 个接口 · ' + report.changes.length + ' 项变化',
      '',
      '| 级别 | 接口 | 位置 | 变更 | 建议 |',
      '|---|---|---|---|---|',
      ...report.changes.map((c) => [label[c.rank], c.api, c.field, c.what, c.why].map(esc).join(' | ')),
    ].join('\n') + '\n'
  )
}
