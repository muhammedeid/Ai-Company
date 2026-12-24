import {readFileSync} from 'node:fs'
import {path} from '../../../scripts/common.mjs'

// Open-licensed fonts that a delivery may use. A page works without internet, so the Office adds the file itself.
const row=(file,family,scripts,weights,mood)=>Object.freeze({file,family,scripts:scripts.split(' '),weights,mood})
export const shelf=[
  row('alexandria','Alexandria','arabic latin','100-900','wide modern sans'),
  row('cairo','Cairo','arabic latin','200-1000','friendly neutral sans'),
  row('readex-pro','Readex Pro','arabic latin','160-700','clean soft sans'),
  row('rubik','Rubik','arabic latin','300-900','rounded sturdy sans'),
  row('ibm-plex-sans-arabic','IBM Plex Sans Arabic','arabic latin','400,700','technical precise sans'),
  row('el-messiri','El Messiri','arabic latin','400-700','elegant display with contrast'),
  row('aref-ruqaa','Aref Ruqaa','arabic latin','400,700','calligraphic display'),
  row('amiri','Amiri','arabic latin','400','classical book serif'),
  row('bricolage-grotesque','Bricolage Grotesque','latin','200-800','expressive quirky grotesque'),
  row('space-grotesk','Space Grotesk','latin','300-700','geometric technical grotesque'),
  row('instrument-sans','Instrument Sans','latin','400-700','crisp contemporary sans'),
  row('unbounded','Unbounded','latin','200-900','very wide bold display'),
  row('fraunces','Fraunces','latin','100-900','warm soft display serif'),
  row('newsreader','Newsreader','latin','200-800','editorial reading serif'),
  row('instrument-serif','Instrument Serif','latin','400','condensed elegant display serif'),
  row('jetbrains-mono','JetBrains Mono','latin','100-800','monospace')
]
export const fontList=shelf.map(f=>'fonts/'+f.file+'.css: "'+f.family+'", weights '+f.weights+', '+f.scripts.join(' and ')+', '+f.mood).join('\n')
export const isFont=name=>/^fonts\/[a-z0-9-]+\.css$/.test(name)&&shelf.some(f=>name==='fonts/'+f.file+'.css')
export const readFont=name=>readFileSync(path('office/'+name),'utf8')

// The shelf files that these pages and styles ask for.
export function wantedFonts(files){
  const names=new Set()
  for(const {path:name,content} of files)if(/\.(html?|css|[cm]?[jt]sx?|vue)$/i.test(name))
    for(const match of content.matchAll(/fonts\/[a-z0-9-]+\.css/g))if(isFont(match[0]))names.add(match[0])
  return [...names]
}
