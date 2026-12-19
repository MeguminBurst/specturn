import { sample } from './demo.ts'
import { compare, label, markdown, type Change } from './core.ts'
import { $, save, esc as e } from './ui.ts'
let docs: any[] = [...sample],
  names = ['Soundwave', 'Soundwave'],
  result = compare(...([docs[0], docs[1]] as const)),
  active = 'all',
  selected = 0,
  side = 0
const search = $<HTMLInputElement>('query'),
  file = $<HTMLInputElement>('file')
const badge = (c: Change) => `<span class="flag ${c.rank}">${label[c.rank]}</span>`
function render() {
  const changes = result.changes,
    count = (r: string) => changes.filter((c) => r === 'all' || c.rank === r).length
  $('summary').innerHTML =
    `共检查 <b>${result.total}</b> 个接口，发现 <b>${changes.length}</b> 项变化　<span class="flag ${count('break') ? 'break' : 'info'}">${count('break') ? '建议阻止合并' : count('review') ? '建议复核' : '未检出阻断'}</span>`
  for (const [i, id] of ['left', 'right'].entries())
    $(id).innerHTML =
      `<small>${i ? 'CANDIDATE' : 'BASELINE'}　 ↥</small><b>${e(names[i])} · ${e(docs[i].info?.version ?? '?')}</b>`
  $('chips').innerHTML = Object.entries({ all: '全部', ...label })
    .map(([r, l]) => `<button aria-pressed="${active === r}" data-r="${r}">${l}　${count(r)}</button>`)
    .join('')
  $('chips')
    .querySelectorAll('button')
    .forEach(
      (b) =>
        (b.onclick = () => {
          active = b.dataset.r!
          selected = -1
          render()
        }),
    )
  const rows = changes
    .map((c, i) => ({ c, i }))
    .filter(
      ({ c }) =>
        (active === 'all' || active === c.rank) &&
        [c.api, c.field, c.what].join(' ').toLowerCase().includes(search.value.toLowerCase().trim()),
    )
  if (!rows.some((r) => r.i === selected)) selected = rows[0]?.i ?? -1
  $('list').innerHTML =
    rows
      .map(
        ({ c, i }) =>
          `<button aria-current="${i === selected}" data-i="${i}"><div>${badge(c)}<strong>${e(c.what)}</strong></div><code>${e(c.api)}</code><span class="field">${e(c.field)}</span></button>`,
      )
      .join('') || '<p>没有匹配的变化</p>'
  $('list')
    .querySelectorAll('button')
    .forEach(
      (b) =>
        (b.onclick = () => {
          selected = Number(b.dataset.i)
          render()
          $('list')
            .querySelector<HTMLButtonElement>('[aria-current=true]')
            ?.focus({ preventScroll: true })
          if (innerWidth < 790) $('detail').scrollIntoView({ behavior: 'smooth' })
        }),
    )
  const c = changes[selected]
  if (!c) {
    $('detail').innerHTML = '<p>当前筛选下没有变更项。</p>'
    return
  }
  const snippet = (value: unknown, i: number) =>
    `<div class="snippet"><small>${i ? '＋　CANDIDATE' : '−　BASELINE'}</small><pre>${e(JSON.stringify(value, null, 2) ?? '未声明')}</pre></div>`
  $('detail').innerHTML =
    `<div class="topic">${badge(c)}<small>CHANGE　${String(selected + 1).padStart(2, '0')} / ${changes.length}</small></div>
 <h2>${e(c.what)}</h2><code>${e(c.api)}</code><div class="crumb">↳　${e(c.field)}</div>
 <div class="diff">${snippet(c.before, 0) + snippet(c.after, 1)}</div>
 <div class="advice"><b>处理建议</b><p>${e(c.why)}</p></div>
 <div class="nav"><button id="prev" ${selected === rows[0].i ? 'disabled' : ''}>← 上一项</button><button id="next" ${selected === rows.at(-1)?.i ? 'disabled' : ''}>下一项 →</button></div>`
  for (const [i, k] of ['prev', 'next'].entries())
    $(k).onclick = () => {
      selected = rows[rows.findIndex((r) => r.i === selected) + i * 2 - 1].i
      render()
      $('list').querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' })
    }
}
function update(data: any[], files: string[]) {
  result = compare(data[0], data[1])
  docs = data
  names = files
  selected = 0
  active = 'all'
  search.value = ''
  $('error').textContent = ''
  $('list').scrollTop = 0
  render()
}
async function read(f: File, i: number) {
  try {
    if (f.size > 8000000) throw Error('单个文件上限 8 MB')
    const data = JSON.parse(await f.text())
    update(docs.with(i, data), names.with(i, f.name))
  } catch (err) {
    $('error').textContent = '载入失败，保留原比较结果。' + String((err as Error).message)
  }
}
for (const [i, k] of ['left', 'right'].entries()) {
  $(k).onclick = () => {
    side = i
    file.click()
  }
  $(k).ondragover = (ev) => ev.preventDefault()
  $(k).ondrop = (ev) => {
    ev.preventDefault()
    const f = ev.dataTransfer?.files[0]
    if (f) void read(f, i)
  }
}
file.onchange = () => {
  if (file.files?.[0]) void read(file.files[0], side)
  file.value = ''
}
$('reset').onclick = () => update([...sample], ['Soundwave', 'Soundwave'])
$('swap').onclick = () => update([...docs].reverse(), [...names].reverse())
$('json').onclick = () => save('spec-turn.json', JSON.stringify(result, null, 2), 'application/json')
$('md').onclick = () => save('spec-turn.md', markdown(result))
search.oninput = render
render()
