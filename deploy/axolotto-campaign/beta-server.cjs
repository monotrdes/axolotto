// Serve the guest game and closed campaign to the local Cloudflare tunnel.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const dir = path.join(__dirname, 'play')
const types = {'.js':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2','.txt':'text/plain'}
const files = new Map()
for(const file of fs.readdirSync(dir,{recursive:true})){
  if(file.startsWith('access')) continue
  const type = types[path.extname(file)]
  if(type) files.set('/'+file,{type,data:fs.readFileSync(path.join(dir,file))})
}
const crypto = require('node:crypto')
const settings = Object.fromEntries(fs.readFileSync(path.join(__dirname,'probe.env'),'utf8').trim().split(/\r?\n/).map(s=>s.split('=')))
const rules = {
 GET:/^(?:campaign-auth\/owner-dashboard|campaign\/sessions\/[\w-]+(?:\/rival)?|campaign-journey\/(?:collection-v2|today|sealed-boards\/[\w-]+\/stats|seasons|physical\/eligibility))$/,
 POST:/^(?:campaign\/sessions(?:\/[\w-]+\/(?:actions|discard))?|campaign-journey\/(?:bootstrap|onboarding|(?:story-scenes|discoveries)\/[\w-]+\/seen|support|sealed-boards(?:\/[\w-]+\/(?:archive|restore))?|cards\/fuse|packs\/(?:[\w-]+\/open|buy\/base)|recover-streak|referrals|cosmetic|boards))$/,
 PATCH:/^campaign-journey\/profile$/,
 PUT:/^campaign-journey\/(?:loadout|axolotitos\/\d+\/sprite)$/
}
let verified='', expires=0
async function campaign(req,res){
 res.setHeader('Cache-Control','private, no-store')
 const fail=(code,detail)=>res.writeHead(code,{'Content-Type':'application/json'}).end(JSON.stringify({detail}))
 const route=req.url.split('?')[0].slice('/api/v1/'.length)
 const online = settings.AXO_FREE_ONLINE==='true' && (req.method==='GET' && /^online\/(?:capability|friends|rooms\/[A-Z0-9]+)$/.test(route)
   || req.method==='POST' && /^online\/(?:queue|friends\/(?:request|[\w-]+\/accept)|rooms(?:\/[A-Z0-9]+\/(?:join|actions|invite))?)$/.test(route))
 if(!online && !rules[req.method]?.test(route))return fail(404,'Ruta no disponible.')
 const authorization=req.headers.authorization
 if(!online && !authorization?.startsWith('Bearer '))return fail(401,'Inicia sesión para continuar.')
 if(req.headers.origin && req.headers.origin!=='https://play.axolot.to')return fail(403,'Origen no permitido.')
 try{
  const digest=value=>crypto.createHash('sha256').update(value).digest('hex')
  const fingerprint=authorization && digest(authorization)
  if(authorization && (verified!==fingerprint||Date.now()>=expires)){
   const auth=await fetch('https://tgunltbvbhfwkyujxcyj.supabase.co/auth/v1/user',{headers:{authorization,apikey:settings.AXO_PUBLIC_KEY},redirect:'error',signal:AbortSignal.timeout(7000)})
   if(!auth.ok)return fail(401,'Vuelve a iniciar sesión.')
   const user=await auth.json()
   if(!user.email_confirmed_at||digest(user.email.toLowerCase())!==settings.AXO_TEST_HASH)return fail(403,'Prueba cerrada para el equipo de Tridyland.')
   verified=fingerprint;expires=Date.now()+30000
  }
  let body
  if(req.method!=='GET'){
   const chunks=[];let size=0
   for await(const chunk of req){size+=chunk.length;if(size>65536)return fail(413,'Solicitud demasiado grande.');chunks.push(chunk)}
   body=Buffer.concat(chunks)
  }
  const response=await fetch('http://172.31.247.6:8000'+req.url,{method:req.method,headers:{...(authorization?{authorization}:{}),...(online && req.headers['x-online-guest']?{'x-online-guest':req.headers['x-online-guest']}:{}),'content-type':'application/json'},body,redirect:'error',signal:AbortSignal.timeout(16000)})
  if(response.status>=500)return fail(502,'No se pudo guardar. Vuelve a intentar.')
  const data=await response.text()
  res.writeHead(response.status,{'Content-Type':'application/json','X-Content-Type-Options':'nosniff'}).end(data)
 }catch{return fail(503,'Servidor temporalmente no disponible.')}
}
http.createServer((req,res)=>{
  const host=req.headers.host
  if(host==='play.axolot.to' && req.url.startsWith('/api/v1/'))return campaign(req,res)
  if(!['GET','HEAD'].includes(req.method))return res.writeHead(405).end()
  if(host==='www.axolot.to')return res.writeHead(302,{Location:'https://axolot.to/'}).end()
  if(host==='juega.axolot.to')return res.writeHead(302,{Location:'https://play.axolot.to/'}).end()
  if(host!=='play.axolot.to')return res.writeHead(404).end()
  let key
  try {key=decodeURIComponent(req.url.split('?')[0])} catch {return res.writeHead(400).end()}
  if(['/play/campaign','/play/campaign/','/play/campaign/online','/play/campaign/online/','/play/admin/beta','/play/admin/beta/','/privacy','/terms'].includes(key))key='/campaign.html'
  const file=files.get(key==='/'?'/index.html':key)
  if(!file)return res.writeHead(404).end()
  res.writeHead(200,{'Content-Type':file.type,'Cache-Control':key==='/campaign.html'?'private, no-store':'public, max-age=0, must-revalidate','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; img-src 'self' data:; connect-src 'self' https://tgunltbvbhfwkyujxcyj.supabase.co; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"})
  res.end(file.data)
}).listen(3000,'127.0.0.1')


