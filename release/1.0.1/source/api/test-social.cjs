'use strict';
const fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict'),path=require('node:path'),crypto=require('node:crypto')
const {create,prefix}=require('./attribution.cjs')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'axo-social-'))
const key=crypto.randomBytes(32).toString('hex')
fs.writeFileSync(path.join(tmp,'read.key'),key,{mode:0o600})
const now=Date.parse('2026-12-28T16:15:00Z')
const originalRecords=[['a'.repeat(64),{source:'post13',expires:now+100000,days:[Math.floor((now-21600000)/86400000)],active:{},played:true}]]
fs.writeFileSync(path.join(tmp,'visits.json'),JSON.stringify(originalRecords))
const api=create(tmp,()=>now)
const res=()=>({setHeader(n,v){this[n]=v},writeHead(status,headers){this.status=status;this.headers=headers;return this},end(body){this.body=body}})
function query(suffix='',token=key) {
 const out=res()
 api.serve({method:'GET',url:prefix+suffix,headers:{authorization:'Bearer '+token}},out)
 if(out.status!==200)return out.status
 assert.equal(out.headers['Cache-Control'],'private, no-store')
 return JSON.parse(out.body).rows
}
function visit(source) {
 const cookie='axo_fb='+source
 const out=res()
 api.visit({method:'GET',headers:{cookie}},out)
 if(out['Set-Cookie']){
   assert.match(out['Set-Cookie'],/Secure; HttpOnly; SameSite=Lax; Max-Age=2592000/)
   return cookie+'; '+out['Set-Cookie'].split(';')[0]
 }
}
const fb=query(), qa=query('?qa=1')
assert.equal(fb.length,44)
assert.equal(fb.find(v=>v.source==='post13').finished,1)
assert.equal(qa.length,1)
assert.equal(query('?social=1','bad'),401)
assert.equal(query('?social=1&qa=1'),400)
assert.equal(query('?social=1&extra=1'),400)
assert.equal(visit('ig02'),undefined)
assert.equal(visit(''),undefined)
assert.equal(visit('IG01'),undefined)
const src=['ig01','wa01','tt01','yt01']
for(const [n,source] of src.entries()){
 const cookie=visit(source)
 assert.ok(cookie)
 for(const status of ['active','finished']){
   api.observe({headers:{cookie}},'campaign/sessions',JSON.stringify({id:n+1,status,result:status==='finished'?'victory':null}))
 }
}
const rows=query('?social=1')
assert.deepEqual(rows.map(r=>r.source),src)
assert.ok(rows.every(r=>r.visitors===1&&r.players===1&&r.finished===1))
assert.deepEqual(query(),fb)
assert.deepEqual(query('?qa=1'),qa)
const cookie=visit('wa01')
api.observe({headers:{cookie}},'campaign-journey/bootstrap',JSON.stringify({profile:{age_band:'teen_13_17',profile_complete:false}}))
assert.deepEqual(query('?social=1'),rows)
setTimeout(()=>{
 try{
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp,'visits.json')))[0],originalRecords[0])
  const restarted=create(tmp,()=>now)
  const out=res()
  restarted.serve({method:'GET',url:prefix+'?social=1',headers:{authorization:'Bearer '+key}},out)
  assert.deepEqual(JSON.parse(out.body).rows,rows)
  console.log('PASS 44 Facebook + 1 QA unchanged; private 4-source rows; opt-in, end, teen exclusion and persisted data')
 } finally {fs.rmSync(tmp,{recursive:true})}
},900)
