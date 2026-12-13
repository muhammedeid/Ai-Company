import { statSync } from 'node:fs'
import { delimiter, join, isAbsolute } from 'node:path'
import { homedir } from 'node:os'
const home = homedir()
const dirs = (process.env.PATH || '').split(delimiter).filter(isAbsolute)
dirs.push(join(home,'.local','bin'), join(home,'.opencode','bin'), join(home,'.antigravity','antigravity-cli','bin'))
if (process.env.APPDATA) dirs.push(join(process.env.APPDATA,'npm'))
if (process.env.LOCALAPPDATA) dirs.push(join(process.env.LOCALAPPDATA,'Programs','Antigravity'))
console.log('Local file check only. No provider calls, account reads or billing probes.')
for (const tool of ['node','git','claude','opencode','agy','Antigravity']) {
  const suffixes = process.platform === 'win32' ? ['.exe','.cmd','.bat'] : ['']
  let restricted = false
  const found = dirs.some(dir => suffixes.some(ext => {
    try { return statSync(join(dir,tool+ext)).isFile() }
    catch (error) {
      if (['EPERM','EACCES'].includes(error.code)) restricted = true
      return false
    }
  }))
  console.log(tool + ' | ' + (found ? 'file detected' : restricted ? 'restricted path, not verified' : 'not found in known paths'))
}
console.log('Instinct model, account limits, CLI access and connectivity: not verified.')
