import { readFileSync } from 'node:fs'
import { compare, markdown } from './core.ts'
const args = process.argv.slice(2)
if (args.includes('--help'))
  console.log('node dist/specturn.mjs BASE.json NEXT.json [--json] [--check | --strict]')
else
  try {
    const [left, right, ...flags] = args
    if (!right || flags.some((f) => !['--json', '--check', '--strict'].includes(f)))
      throw Error('参数错误，使用 --help 查看用法')
    const parse = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
    const report = compare(parse(left), parse(right))
    console.log(flags.includes('--json') ? JSON.stringify(report, null, 2) : markdown(report))
    if (
      (flags.includes('--strict') && report.changes.some((c) => c.rank !== 'info')) ||
      (flags.includes('--check') && report.changes.some((c) => c.rank === 'break'))
    )
      process.exitCode = 2
  } catch (error) {
    console.error((error as Error).message)
    process.exitCode = 1
  }
