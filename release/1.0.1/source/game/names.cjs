'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
// The server is authoritative. Reuse its patterns for immediate local feedback.
const file=path.resolve(__dirname,'../api/name_policy.py')
function browserPolicy(barrier,word,message){
 const fields='input[name=nickname],input[name=name][maxlength="30"],input[placeholder="Nombre o apodo"],input[aria-label="Nombre de la tabla"]'
 const strong=new RegExp(barrier), exact=new RegExp('^(?:'+word+')$')
 const digits={'0':'o','1':'i','3':'e','4':'a','5':'s','7':'t','8':'b','9':'g'}
 function invalid(value) {
  const name=value.normalize('NFC').trim()
  if(!name)return !!value
  if(!/^[A-Za-zÀ-ÖØ-öø-ÿ0-9 _’'\-]+$/.test(name)||!/[A-Za-zÀ-ÖØ-öø-ÿ]/.test(name))return true
  const clean=name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
  if(/(?:\d\D*){8}/.test(clean)||/^(?:axolotto|soporte|admin|moderador|staff|oficial|administrador|equipoaxolotto|soporteaxolotto|axolottooficial|axolottostaff|axolottoadmin)$/.test(clean.replace(/[^a-z]/g,'')))return true
  const parts=clean.match(/[a-z0-9]+/g)||[]
  for(const x of new Set([...parts,parts.join('')])) {
   for(const key of new Set([x,x.replace(/^\d+|\d+$/g,''),x.replace(/^\d+/,''),x.replace(/\d+$/,''),x.replace(/\d/g,'')])){
    const form=key.replace(/[01345789]/g,d=>digits[d]), flat=form.replace(/(.)\1+/g,'$1')
    if(strong.test(flat)||exact.test(flat)||strong.test(form)||exact.test(form))return true
   }
  }
  return false
 }
 const validate=input=>{
   const msg=invalid(input.value)?message:''
   input.setCustomValidity(msg)
   if(msg)input.setAttribute('aria-invalid','true')
   else input.removeAttribute('aria-invalid')
   return !msg
 }
 document.addEventListener('input',e=>{if(e.target.matches(fields))validate(e.target)},true)
 document.addEventListener('change',e=>{if(e.target.matches(fields))validate(e.target)},true)
 document.addEventListener('submit',e=>{
   for(const input of e.target.querySelectorAll(fields)){
    if(!input.disabled&&!validate(input)){
     e.preventDefault();e.stopImmediatePropagation();input.reportValidity();return
    }
   }
 },true)
}
module.exports=function(){
 const source=fs.readFileSync(file,'utf8')
 function val(key){const m=source.match(new RegExp('^'+key+' = r?"(.*)"$','m'));assert(m,key);return m[1]}
 const exact='(?:'+val('PREFIX')+'){0,3}(?:'+val('WORD')+')(?:'+val('SUFFIX')+'){0,3}'
 return ';\n('+browserPolicy.toString()+')('+[val('STRONG'),exact,val('MESSAGE')].map(s=>JSON.stringify(s)).join(',')+');\n'
}