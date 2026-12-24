import {createServer} from 'node:http'
import {kindOf} from './page-preview.mjs'

// A site that the owner brings can hold pictures. The preview of a delivery keeps to text files.
const images={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',ico:'image/x-icon'}

// Serves only these files, to this computer, with the same limits as the preview that the owner opens.
// files: [{path,content}]
export async function serveFiles(files){
  const byName=new Map(files.map(f=>[f.path,f.content]))
  let origin=''
  const server=createServer((req,res)=>{
    let name=''
    try{name=decodeURIComponent(new URL(req.url,'http://x').pathname).slice(1)}catch{/* Answered as missing. */}
    if(name===''||name.endsWith('/'))name+='index.html'
    const type=kindOf(name)??images[name.split('.').at(-1).toLowerCase()]
    if(req.headers.host!==origin.slice(7)||!type||!byName.has(name)){res.statusCode=404;return res.end()}
    res.writeHead(200,{'Content-Type':type.startsWith('image/')?type:type+'; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':
      "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; media-src data: blob:; base-uri 'none'; form-action 'none'"})
    res.end(byName.get(name))
  })
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
  origin='http://127.0.0.1:'+server.address().port
  return {origin,byName,close(){server.closeAllConnections();server.close()}}
}
