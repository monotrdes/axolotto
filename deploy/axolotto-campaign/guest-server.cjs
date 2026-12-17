// Serve only the packaged guest game to the local Cloudflare tunnel.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const dir = path.join(__dirname, 'play')
const types = {'.js':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.mp3':'audio/mpeg','.woff2':'font/woff2','.txt':'text/plain'}
const files = new Map()
for(const file of fs.readdirSync(dir,{recursive:true})){
  const type = types[path.extname(file)]
  if(type) files.set('/'+file,{type,data:fs.readFileSync(path.join(dir,file))})
}
http.createServer((req,res)=>{
  const host=req.headers.host
  if(!['GET','HEAD'].includes(req.method))return res.writeHead(405).end()
  if(host==='www.axolot.to')return res.writeHead(302,{Location:'https://axolot.to/'}).end()
  if(host==='juega.axolot.to')return res.writeHead(302,{Location:'https://play.axolot.to/'}).end()
  if(host!=='play.axolot.to')return res.writeHead(404).end()
  let key
  try {key=decodeURIComponent(req.url.split('?')[0])} catch {return res.writeHead(400).end()}
  if(key==='/play/campaign')key='/access.html'
  const file=files.get(key==='/'?'/index.html':key)
  if(!file)return res.writeHead(404).end()
  res.writeHead(200,{'Content-Type':file.type,'Cache-Control':key==='/access.html'?'private, no-store':'public, max-age=0, must-revalidate','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; connect-src 'self' https://tgunltbvbhfwkyujxcyj.supabase.co; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"})
  res.end(file.data)
}).listen(3000,'127.0.0.1')

