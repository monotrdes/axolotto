'use strict';
const fs=require('node:fs'), path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=__dirname;
const read=file=>fs.readFileSync(path.join(root,file));
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const manifest=JSON.parse(read('manifest.json'));
for(const [f,digest] of Object.entries(manifest.files))assert.equal(hash(read(f)),digest,f)
let html=read('source/landing/index.html').toString();
for(const ext of ['js','css']){
 const data=read('source/landing/home.'+ext);
 const filename='home-'+hash(data).slice(0,12)+'.'+ext;
 assert.deepEqual(data,read('landing/'+filename));
 html=html.replace('/home.'+ext,'/'+filename);
}
assert.equal(html,read('landing/index.html').toString());
require('./source/game/campaign.cjs');
for(const entry of read('build/play/SHA256SUMS').toString().trim().split('\n')){
 const [digest,f]=entry.split('  ');
 assert.equal(hash(read('play/'+f)),digest,f)
}
for(const [dir,f] of [['play','index.html'],['play','campaign.html'],['landing','index.html']]){
 const doc=read(dir+'/'+f).toString();
 for(const match of doc.matchAll(/(?:src|href)="(\/[^"?#]*)/g)){
  if(match[1].includes('.'))assert(fs.existsSync(path.join(root,dir,match[1])),match[1])
 }
}
console.log('Axolotto',manifest.version,Object.keys(manifest.files).length,'verified files. Landing and campaign match.');
