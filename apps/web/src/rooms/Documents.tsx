import {useMemo,useState,type ReactNode} from 'react'
import type {Translate} from '../dashboard/Projects'
import {PagePreview} from './PagePreview'
import './documents.css'

type Leaf={path:string;index:number}
export function Tree({paths,leaf}:{paths:string[];leaf:(name:string,index:number)=>ReactNode}){
  function branch(rows:Leaf[],prefix:string):ReactNode{
    const dirs=new Map<string,Leaf[]>()
    const files:Leaf[]=[]
    for(const row of rows){
      const slash=row.path.indexOf('/')
      if(slash<0){files.push(row);continue}
      const dir=row.path.slice(0,slash)
      if(!dirs.has(dir))dirs.set(dir,[])
      dirs.get(dir)!.push({...row,path:row.path.slice(slash+1)})
    }
    return <>
      {[...dirs.keys()].sort().map(dir=><details open key={prefix+dir+'/'} className="doc-dir">
        <summary><bdi dir="ltr">{dir}/</bdi></summary>
        {branch(dirs.get(dir)!,prefix+dir+'/')}
      </details>)}
      {files.sort((a,b)=>a.path.localeCompare(b.path)).map(({path,index})=>
        <div className="doc-leaf" key={prefix+path}>{leaf(path,index)}</div>)}
    </>
  }
  return <div className="doc-tree">{branch(paths.map((path,index)=>({path,index})),'')}</div>
}

function inline(text:string){
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((part,i)=>i%2?
    part.startsWith('*')?<strong key={i}>{part.slice(2,-2)}</strong>:<code key={i}>{part.slice(1,-1)}</code>:part)
}

function markdown(text:string){
  const rows=text.replace(/\r/g,'').split('\n')
  const out:ReactNode[]=[]
  const cells=(line:string)=>line.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim())
  for(let i=0;i<rows.length;i++){
    const line=rows[i]
    if(!line.trim())continue
    if(line.startsWith('```')){
      const start=++i
      while(i<rows.length&&!rows[i].startsWith('```'))i++
      out.push(<pre dir="ltr" key={start-1}>{rows.slice(start,i).join('\n')}</pre>)
    }else if(line.includes('|')&&rows[i+1]?.includes('|')&&cells(rows[i+1]).every(c=>/^:?-{3,}:?$/.test(c))){
      const body:string[][]=[]
      const key=i++
      while(rows[i+1]?.includes('|'))body.push(cells(rows[++i]))
      out.push(<div key={key} className="doc-table"><table><thead><tr>{cells(line).map((c,k)=><th key={k}>{inline(c)}</th>)}</tr></thead>
        <tbody>{body.map((row,n)=><tr key={n}>{row.map((c,k)=><td key={k}>{inline(c)}</td>)}</tr>)}</tbody></table></div>)
    }else if(/^#{1,6}\s/.test(line)){
      const Title=line.startsWith('# ')?'h2':line.startsWith('## ')?'h3':'h4'
      out.push(<Title key={i}>{inline(line.replace(/^#+\s+/,''))}</Title>)
    }else if(/^[-*+]\s/.test(line)||/^\d+\.\s/.test(line)){
      const List=/^\d/.test(line)?'ol':'ul'
      const match=List==='ol'?/^\d+\.\s/:/^[-*+]\s/
      const entries=[line]
      while(match.test(rows[i+1]??''))entries.push(rows[++i])
      out.push(<List key={i}>{entries.map((s,k)=><li key={k}>{inline(s.replace(match,''))}</li>)}</List>)
    }else out.push(<p key={i}>{inline(line)}</p>)
  }
  return out
}

// Parse in an inert template. Rebuild a static subset without links, scripts,
// event handlers, embedded documents, form submissions or network resources.
function html(text:string){
  const nonce=document.querySelector<HTMLMetaElement>('meta[name="preview-style"]')?.content??''
  const template=document.implementation.createHTMLDocument('').createElement('template')
  // Chrome checks style attributes at parse time, even on inert templates.
  // Keep their content as data until the sandbox's nonce stylesheet is built.
  const attr='data-preview-'+crypto.randomUUID()
  template.innerHTML=text.replace(/([\t\n\f\r /])style(?=[\t\n\f\r ]*=)/gi,(_,space)=>space+attr)
  const restore=(s:string)=>s.replaceAll(attr,'style')
  const allowed=new Set('div section main aside article header footer nav h1 h2 h3 h4 h5 h6 span b i em strong small p br hr ul ol li table caption thead tbody tfoot tr th td pre code blockquote button label a figure figcaption details summary time mark progress'.split(' '))
  const styles=['body{font:16px/1.55 system-ui;padding:16px;overflow-wrap:anywhere}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:6px}']
  const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  let n=0
  function render(node:Node,depth:number):string{
    if(depth>48||++n>12000)return ''
    if(node.nodeType===3)return escape(restore(node.textContent??''))
    if(node.nodeType!==1)return ''
    const el=node as Element
    const tag=el.localName
    if(tag==='style'){styles.push(restore(el.textContent??''));return ''}
    if(!allowed.has(tag))return ''
    const index=n
    const style=el.getAttribute(attr)
    if(style)styles.push('[data-preview="'+index+'"]{'+restore(style)+'}')
    const attrs=['class','id','dir','colspan','rowspan','value','max'].filter(a=>el.hasAttribute(a)).map(a=>' '+a+'="'+escape(el.getAttribute(a)!)+'"').join('')
    return '<'+tag+attrs+' data-preview="'+index+'">'+Array.from(el.childNodes,x=>render(x,depth+1)).join('')+'</'+tag+'>'
  }
  const body=Array.from(template.content.childNodes,x=>render(x,0)).join('')
  return '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'nonce-'+nonce+'\'; base-uri \'none\'; form-action \'none\'"><style nonce="'+nonce+'">'+styles.join('\n').replaceAll('<','\\3c ')+'</style><body dir="auto">'+body+'</body>'
}

// `live` runs the page in isolation. Without it, only a static copy is shown.
export function DocumentView({name,text,t,live}:{name:string;text:string;t:Translate;live?:()=>Promise<string>}){
  const [source,set]=useState(false)
  const md=/\.(mdx?|markdown)$/i.test(name)
  const page=/\.html?$/i.test(name)
  const rich=(md||page)&&text.length<=120000
  const view=useMemo(()=>!rich||source||page&&live?null:page?html(text):markdown(text),[text,page,rich,source,!live])
  return <div className="doc-panel">
    <div className="doc-tools"><bdi dir="ltr">{name.split('/').at(-1)}</bdi>
      {rich&&<button type="button" data-testid="doc-mode" onClick={()=>set(!source)}>{source?t('معاينة','Preview'):t('عرض المصدر','View source')}</button>}
    </div>
    {page&&rich&&!source&&!live&&<small>{t('معاينة ثابتة بدون سكربتات أو موارد خارجية','Static preview without scripts or external resources')}</small>}
    <div data-testid="worker-file" className="doc-body" dir="auto">
      {!rich||source?<pre dir="auto">{text}</pre>:page&&live?<PagePreview name={name} load={live} t={t}/>:page?<iframe data-testid="doc-html" title={name} sandbox="" referrerPolicy="no-referrer" srcDoc={String(view)}/>:view}
    </div>
  </div>
}
