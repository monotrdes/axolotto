const {create,prefix}=require('./attribution.cjs')
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
let now=Date.parse('2026-12-28T18:00:00Z')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'axo-consent-'))
const key='f'.repeat(64)
fs.writeFileSync(path.join(dir,'read.key'),key)
const api=create(dir,()=>now)
function mock(cookie,method='GET',url=prefix){
 const req={method,url,headers:{cookie,origin:'https://play.axolot.to'}}
 const res={setHeader(k,v){this[k]=v},writeHead(status){this.status=status;return this},end(body){this.body=body}}
 return {req,res}
}
function visit(src) {
 const {req,res}=mock('axo_fb='+src)
 api.visit(req,res)
 return res['Set-Cookie']?.split(';')[0]
}
function query(qa=false,token=key) {
 const {req,res}=mock('','GET',prefix+(qa?'?qa=1':''))
 req.headers.authorization='Bearer '+token
 api.serve(req,res)
 if(token!==key)return res.status
 return JSON.parse(res.body).rows
}
const first='axo_fb=ep001v4; '+visit('ep001v4')
const guest='axo_fb=ep000v0; '+visit('ep000v0')
assert.equal(visit('invalid'),undefined)
assert.equal(visit('ep002v3'),undefined)
assert.equal(query(false,'bad'),401)
assert.equal(query().length,44)
assert.equal(visit('st000h1'),undefined)
assert.equal(visit('st015h1'),undefined)
assert.equal(visit('st001h2'),undefined)
for(let i=1;i<=14;i++)assert.ok(visit('st'+String(i).padStart(3,'0')+'h1'))
assert.ok(query().slice(14,28).every(row=>row.visitors===1))
for(const invalid of ['post00','post17','post1','Post01']) assert.equal(visit(invalid),undefined)
for(let i=1;i<=16;i++)assert.ok(visit('post'+String(i).padStart(2,'0')))
assert.ok(query().slice(28).every(row=>row.visitors===1))
function observe(cookie,route,x){api.observe(mock(cookie).req,route,JSON.stringify(x))}
const session=(id,status)=>observe(first,'campaign/sessions',{id,status,result:status==='finished'?'victory':null})
const profile=profile_complete=>observe(first,'campaign-journey/bootstrap',{profile:{profile_complete}})
function post(cookie,action,origin='https://play.axolot.to'){
 const {req,res}=mock(cookie,'POST',prefix+'/'+action)
 req.headers.origin=origin
 api.serve(req,res)
 return res.status
}
profile(false);profile(true)
session(1,'active');session(1,'finished')
post(guest,'start');post(guest,'finish')
assert.equal(query(true)[0].finished,0)
now+=6000;post(guest,'finish')
assert.equal(query(true)[0].finished,1)
assert.equal(query()[0].finished,1)
now+=86400000
session(1,'finished')
assert.equal(query()[0].returned,0)
session(2,'active');session(2,'finished')
assert.equal(query()[0].returned,1)
assert.equal(query()[0].d1Eligible,0)
now+=6*86400000
observe(first,'online/rooms/B',{code:'B',round:1,status:'playing',boards:[]})
for(const status of ['playing','finished'])observe(first,'online/rooms/B',{code:'B',round:1,status,boards:[{}]})
now+=86400000
assert.equal(query()[0].d1,1);assert.equal(query()[0].d7,1)
const existing='axo_fb=ep002v4; '+visit('ep002v4')
observe(existing,'campaign-journey/bootstrap',{profile:{profile_complete:true}})
assert.equal(query()[1].visitors,0)
assert.equal(post(first.split('; ')[1],'forget','https://axolot.to'),204)
assert.equal(query()[0].visitors,0)
now+=31*86400000
assert.equal(query(true)[0].visitors,0)
console.log('PASS consent, QA separation, auth, campaign, guest, online, D1, D7, expiration and withdrawal')
setTimeout(()=>fs.rmSync(dir,{recursive:true}),700)
