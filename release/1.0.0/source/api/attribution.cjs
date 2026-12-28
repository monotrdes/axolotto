'use strict'
// Single-process observer for the PM2 guest proxy. Never receives auth tokens or account identifiers.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto')
const prefix = '/api/v1/axolotto-attribution'
const host = 'https://play.axolot.to'
const TTL = 30 * 86400
const day = ms => Math.floor((ms - 6 * 3600_000) / 86400_000) // CDMX, UTC−6 since 2022
const sources = new Set(['ep000v0', ...Array.from({length:14},(_,i)=>'ep'+String(i+1).padStart(3,'0')+'v'+([8,11,12,13].includes(i+1)?3:4))])
for(let n=1;n<=14;n++)sources.add('st'+String(n).padStart(3,'0')+'h1')
for(let n=1;n<=16;n++)sources.add('post'+String(n).padStart(2,'0'))
// Partner sources are reported separately and never added to Perno's Facebook totals.
const social = new Set(['ig01','wa01','tt01','yt01'])
function allowed(source) {return sources.has(source) || social.has(source)}
function report(records, now, qa, partners=false) {
 const rows = new Map()
 for(const source of partners ? social : sources) if ((source==='ep000v0')===qa) rows.set(source,{source,visitors:0,players:0,finished:0,returned:0,d1:0,d1Eligible:0,d7:0,d7Eligible:0,revenueCentavos:0})
 for(const r of records) {
  const row = rows.get(r.source)
  if(!row || r.expires<=now || r.excluded) continue
  row.visitors++
  if(r.played) row.players++
  if(!r.days.length) continue
  row.finished++
  if(r.days.length>1) row.returned++
  for(const n of [1,7]) {
   const target = r.days[0]+n
   if(day(now)<=target) continue // only count fully observed days
   row['d'+n+'Eligible']++
   if(r.days.includes(target)) row['d'+n]++
  }
 }
 return {updatedAt:new Date(now).toISOString(), rows:[...rows.values()], days:30, unit:'browser', revenueEnabled:false}
}
function create(dir,clock=Date.now) {
 const key = fs.readFileSync(path.join(dir,'read.key'),'utf8').trim()
 if(!/^[0-9a-f]{64}$/.test(key)) throw Error('Invalid report configuration')
 const data = path.join(dir,'visits.json')
 const records = new Map(fs.existsSync(data)?JSON.parse(fs.readFileSync(data,'utf8')):[])
 const changed = () => {
  if(timer) return
  timer=setTimeout(()=>{
   timer=null
   try {
    fs.writeFileSync(data+'.next',JSON.stringify([...records]),{mode:0o600})
    fs.renameSync(data+'.next',data)
   } catch { console.warn('Atribución sin persistencia'); changed() }
  },500)
 }
 let timer
 function purge() {
  for(const [id,r] of records) if(clock()>=r.expires) {records.delete(id);changed()}
 }
 purge()
 setInterval(purge,3600000).unref()
 function cookie(req,name) {
  return (req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)
 }
 function setId(res,id) {
  res.setHeader('Set-Cookie','axo_fid='+id+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(id?TTL:0))
 }
 function digest(id) {return crypto.createHash('sha256').update(id).digest('hex')}
 function forget(req,res) {
  const id=cookie(req,'axo_fid')
  if(id){ if(records.delete(digest(id)))changed();setId(res,'') }
 }
 function read(req) {
  const source=cookie(req,'axo_fb'),id=cookie(req,'axo_fid')
  if(!allowed(source)||!id) return
  const r=records.get(digest(id))
  if(r && r.expires>clock() && r.source===source) return r
 }
 function visit(req,res) {
  if(req.method!=='GET' || req.headers['sec-fetch-dest'] && req.headers['sec-fetch-dest']!=='document' ||
      /prefetch|prerender/i.test((req.headers.purpose||'')+(req.headers['sec-purpose']||'')))return false
  const source=cookie(req,'axo_fb')
  if(!allowed(source)){ forget(req,res);return false }
  let r=read(req)
  if(!r && records.size<50000){
   const id=crypto.randomBytes(24).toString('hex')
   setId(res,id)
   r={source,expires:clock()+TTL*1000,days:[],active:{}}
   records.set(digest(id),r); changed()
  }
  return !!r && !r.excluded
 }
 function mark(r,kind,k,finished) {
  if(!r || r.excluded) return
  const code = digest(kind+':'+k).slice(0,24)
  if(!finished) {
   if(r.active[kind]?.id===code) return
   r.played=true
   r.active[kind]={id:code,at:clock()}
   changed(); return
  }
  const start=r.active[kind]
  if(start?.id!==code || start.done || clock()-start.at>6*3600000 ||
     (kind==='guest' && clock()-start.at<5000)) return
  start.done=true
  const d=day(clock())
  if(!r.days.includes(d)) r.days.push(d)
  changed()
 }
 function observe(req,route,raw) {
  try {
   const r=read(req)
   if(!r || r.excluded) return
   if(route==='campaign-journey/bootstrap' || route==='campaign-journey/profile'){
    const x=JSON.parse(raw)
    if(x.profile?.age_band==='teen_13_17'||x.age_band==='teen_13_17'||
       (!r.fresh && (x.campaign?.highest_completed_level>0 || (route.endsWith('bootstrap')&&x.profile?.profile_complete===true)))) {
      r.excluded=true; r.active={}; r.days=[]; changed()
    } else if(!r.fresh && x.profile?.profile_complete===false){r.fresh=true;changed()}
   } else if(/^campaign\/sessions(?:\/[\w-]+(?:\/actions)?)?$/.test(route)) {
    const x=JSON.parse(raw)
    if(!x.id || x.can_control===false) return
    if(x.status==='active') mark(r,'campaign',x.id,false)
    if(x.status==='finished' && ['victory','defeat'].includes(x.result))mark(r,'campaign',x.id,true)
   } else if(/^online\/(rooms|queue)/.test(route)) {
    const x=JSON.parse(raw)
    if(!x.code || !x.round || !x.boards?.length) return
    const round=x.code+':'+x.round
    if(['playing','claiming'].includes(x.status))mark(r,'online',round,false)
    if(x.status==='finished')mark(r,'online',round,true)
   }
  } catch {} // never affect the actual game
 }
 function serve(req,res) {
  try {
   if(req.method==='GET' && [prefix,prefix+'?qa=1',prefix+'?social=1'].includes(req.url)){
    const sent=Buffer.from(req.headers.authorization||''),expected=Buffer.from('Bearer '+key)
    if(sent.length!==expected.length || !crypto.timingSafeEqual(sent,expected))return res.writeHead(401).end()
    return res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'private, no-store'}).end(JSON.stringify(report(records.values(),clock(),req.url.endsWith('?qa=1'),req.url.endsWith('?social=1'))))
   }
   if(req.method!=='POST'||req.headers['transfer-encoding']||Number(req.headers['content-length']||0)!==0)
    return res.writeHead(400).end()
   if(req.url===prefix+'/forget' && ['https://axolot.to',host].includes(req.headers.origin)){
    if(!cookie(req,'axo_fb'))forget(req,res)
    return res.writeHead(204).end()
   }
   if(req.headers.origin!==host)return res.writeHead(403).end()
   const r=read(req)
   if(req.url===prefix+'/start' && r && !r.excluded && (!r.active.guest||r.active.guest.done||clock()-r.active.guest.at>3000))
    mark(r,'guest',crypto.randomUUID(),false)
   else if(req.url===prefix+'/finish'&&r?.active.guest) {
    const start=r.active.guest
    if(!start.done && clock()-start.at>=5000 && clock()-start.at<6*3600000) {
     start.done=true
     if(!r.days.includes(day(clock()))) r.days.push(day(clock()))
     changed()
    }
   }
   return res.writeHead(204).end()
  } catch {return res.writeHead(503).end()}
 }
 return {visit,observe,serve}
}
module.exports={create,report,prefix}
