// The one reading of a shell command for the kit's hooks (hooks/private-scan.mjs, hooks/squash-on-base.mjs): its
// words with quotes and escapes resolved, its simple commands, and the folder each one runs in (cd, git -C). A quoting
// rule fixed here holds for every hook. Not a shell: no expansion, no globbing; a word with a variable or a command
// substitution stays as written (`$(…)` inside double quotes stays one word). Pure, no dependencies.
import path from 'node:path'

/** Splits a shell command into words and separators ({ sep }: && || ; | & newline, and unquoted ( and ) of a subshell
 *  or a command substitution); quotes and escapes resolved. */
export function words(cmd) {
  const out = []
  let cur = null
  let i = 0
  const push = () => {
    if (cur !== null) out.push(cur)
    cur = null
  }
  while (i < cmd.length) {
    const c = cmd[i]
    if (c === "'") {
      const j = cmd.indexOf("'", i + 1)
      cur = (cur ?? '') + cmd.slice(i + 1, j < 0 ? cmd.length : j)
      i = j < 0 ? cmd.length : j + 1
    } else if (c === '"') {
      let j = i + 1
      let s = ''
      let depth = 0
      while (j < cmd.length && (cmd[j] !== '"' || depth > 0)) {
        if (cmd[j] === '\\' && j + 1 < cmd.length && '"\\$`'.includes(cmd[j + 1])) {
          s += cmd[j + 1]
          j += 2
          continue
        }
        if (cmd[j] === '$' && cmd[j + 1] === '(') depth++
        else if (cmd[j] === ')' && depth > 0) depth--
        s += cmd[j++]
      }
      cur = (cur ?? '') + s
      i = j + 1
    } else if (c === '\\' && i + 1 < cmd.length) {
      cur = (cur ?? '') + cmd[i + 1]
      i += 2
    } else if (/[\s]/.test(c)) {
      push()
      if (c === '\n') out.push({ sep: '\n' })
      i++
    } else if ('&|;()'.includes(c)) {
      push()
      const two = cmd.slice(i, i + 2)
      out.push({ sep: two === '&&' || two === '||' ? two : c })
      i += two === '&&' || two === '||' ? 2 : 1
    } else {
      cur = (cur ?? '') + c
      i++
    }
  }
  push()
  return out
}

/** The command's simple commands, each as its words (empty ones dropped). */
export function segments(cmd) {
  const out = [[]]
  for (const w of words(cmd)) typeof w === 'string' ? out.at(-1).push(w) : out.push([])
  return out.filter((s) => s.length)
}

const home = (p) => p.replace(/^~(?=\/|$)/, process.env.HOME || '~')

/** Each simple command with the folder it runs in: { argv, dir }. Leading FOO=1 assignments are dropped from argv;
 *  `cd <dir>` moves the folder of the commands after it (a cd to a variable, or a bare cd, keeps it). */
export function commands(cmd, cwd = process.cwd()) {
  let dir = cwd
  const out = []
  for (const seg of segments(cmd)) {
    let argv = seg
    while (argv.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(argv[0])) argv = argv.slice(1) // FOO=1 git …
    if (!argv.length) continue
    if (argv[0] === 'cd' && argv[1] && !/[$`]/.test(argv[1])) dir = path.resolve(dir, home(argv[1]))
    out.push({ argv, dir })
  }
  return out
}

/** A git command's subcommand: { sub, args, dir } with git's own options (-C <dir>, -c k=v, --flags) taken off and
 *  -C resolved against the command's folder; null for any other command. */
export function gitCall({ argv, dir }) {
  if (argv[0] !== 'git') return null
  let i = 1
  let at = dir
  while (i < argv.length && argv[i].startsWith('-')) {
    if (argv[i] === '-C' && argv[i + 1]) at = path.resolve(at, home(argv[++i]))
    else if (argv[i] === '-c') i++
    i++
  }
  return { sub: argv[i], args: argv.slice(i + 1), dir: at }
}
