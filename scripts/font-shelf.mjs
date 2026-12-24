// Rebuilds office/fonts from installed @fontsource packages: node scripts/font-shelf.mjs path/to/node_modules
// Each family becomes one CSS file with the font inside it, so a delivered page needs no internet.
import {copyFileSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {path} from './common.mjs'
import {shelf} from '../apps/api/src/fonts.mjs'

const from=process.argv[2]
if(!from)throw Error('Usage: node scripts/font-shelf.mjs path/to/node_modules')
const range={latin:'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  arabic:'U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC'}
mkdirSync(path('office/fonts/licenses'),{recursive:true})
for(const {file,family,scripts,weights} of shelf){
  const variable=weights.includes('-'),home=join(from,variable?'@fontsource-variable':'@fontsource',file)
  const css=['/* '+family+', SIL Open Font License 1.1 */']
  for(const weight of variable?[weights]:weights.split(','))for(const script of scripts){
    const data=readFileSync(join(home,'files',[file,script,variable?'wght':weight,'normal.woff2'].join('-'))).toString('base64')
    css.push('@font-face{font-family:"'+family+'";font-style:normal;font-display:swap;font-weight:'+weight.replace('-',' ')+';src:url(data:font/woff2;base64,'+data+') format("woff2");unicode-range:'+range[script]+'}')
  }
  writeFileSync(path('office/fonts/'+file+'.css'),css.join('\n')+'\n')
  if(existsSync(join(home,'LICENSE')))copyFileSync(join(home,'LICENSE'),path('office/fonts/licenses/'+file+'.txt'))
}
console.log(shelf.length+' font files')
