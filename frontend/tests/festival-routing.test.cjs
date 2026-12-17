const {test}=require('node:test');
const assert=require('node:assert/strict');
const {NextRequest}=require('next/server');
const ts=require('typescript');
const code=ts.transpileModule(require('node:fs').readFileSync(require.resolve('../proxy.ts'),'utf8'),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
}).outputText;
const api={};
new Function("exports","require",code)(api,require);
function redirect(host,path){
  return api.proxy(new NextRequest("https://"+host+path,{headers:{host}})).headers.get('location');
}
test("Portada y URL canónica de campaña",()=>{
  assert.equal(redirect("axolot.to","/"),null);
  for(const [host,path] of [["juego.axolot.to","/"],["play.axolot.to","/"],["play.axolot.to","/campaign"],["axolot.to","/play/campaign"]]){
    assert.equal(redirect(host,path+"?ref=ABC&source=qr"),"https://play.axolot.to/play/campaign?ref=ABC&source=qr");
  }
});
test("El retorno de OAuth y la API no duplican /play",()=>{
  for(const path of ["/play/campaign?code=abc","/play/campaign/recover","/privacy","/terms","/api/v1/campaign/sessions","/festival/axo.webp"]){
    assert.equal(redirect("play.axolot.to",path),null);
  }
});
