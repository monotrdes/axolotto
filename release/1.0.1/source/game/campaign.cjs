'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto'), assert=require('node:assert/strict');
const read=(dir,n)=>fs.readFileSync(path.join(dir,n),'utf8');
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const base=__dirname;
const out=path.resolve(__dirname,'../../build/play');
fs.mkdirSync(out,{recursive:true});
function source(n,hash){
 const s=read(base,n);
 assert.equal(sha(s),hash);return s
}
const old='journey-b5eab18561d6.js',style='journey-c52479754b2c.css';
const html=source('campaign.html','814a860377638119c9c69fa738dc95ea620568294c82ad4a303d08b6f858fbbb');
let js=require('./patch-login.cjs')(source(old,'b5eab18561d6797d5c684b36d789c360293c905bd86107c58c6ce9ed900f4f1d'));
function replace(from,to){assert.equal(js.split(from).length,2,from);js=js.replace(from,()=>to)}
function embeddedBrowser(){
 return /FBAN|FBAV|FB_IAB|FBIOS|Instagram|TikTok|BytedanceWebview|Line\/|;\s*wv\)/i.test(navigator.userAgent)
}
// Never copy OAuth state, tokens or query strings from the current address.
function externalAccess(h,invitation){
 const ref=invitation.invitationCode()
 let url=new URL('/play/campaign','https://play.axolot.to')
 if(ref && /^[0-9a-f]{16}$/.test(ref))url.searchParams.set('ref',ref)
 else if(invitation.invitationEntry())url.searchParams.set('invita','1')
 try{
  const source=document.cookie.match(/(?:^|;\s*)axo_fb=([^;]+)/)?.[1]
  if(!ref && /^(?:post(?:0[1-9]|1[0-6])|st0(?:0[1-9]|1[0-4])h1|ep0(?:0[1-79]|10|14)v4|ep0(?:08|1[123])v3|(?:ig|wa|tt|yt)01)$/.test(source)){
   url=new URL('https://axolot.to/')
   url.searchParams.set(/^(?:ig|tt|yt|wa)/.test(source)?'src':'fb',source)
  }
 }catch{}
 const copy=async e=>{
  const status=e.currentTarget.nextElementSibling
  try {await navigator.clipboard.writeText(url.href);status.textContent='Enlace copiado. Pégalo en Chrome o Safari.'}
  catch{status.textContent='Copia este enlace y ábrelo en tu navegador. '+url.href}
 }
 return h('div',{className:'external-entry'},h('strong',null,'Para entrar con Google'),h('p',null,'En el menú ⋯ elige «Abrir en el navegador» o copia el enlace y pégalo en Chrome o Safari.'),h('button',{className:'primary',type:'button',onClick:copy},'Copiar enlace para jugar'),h('span',{role:'status'}))
}
replace('c.google&&(0,pt.jsx)("button",{className:"primary beta-join-button"', 'c.google&&('+embeddedBrowser.toString()+')()?('+externalAccess.toString()+')(Tr.createElement,AxoCampaignInvitation):c.google&&(0,pt.jsx)("button",{className:"primary beta-join-button"')
replace('AxoCampaignInvitation.invitationEntry()?"Amigo del cenote"', 'AxoCampaignInvitation.invitationEntry()?(AxoCampaignInvitation.invitationCode()?"Amigo del cenote":"Tu sobre de Facebook")')
replace('Entra y llega al mapa para abrir tu sobre gratis mientras haya disponibles.', 'Entra con Google y completa el tutorial. En el mapa podrás abrir un sobre gratis si aún quedan.')
replace('"Continúa tu campaña"', '"Juega la campaña"')
replace('W=l.profile.onboarding_step;function Be','W=l.profile.onboarding_step,og=l.og||l.profile.og;function Be')
const badge='og?.badge==="OG"&&(0,k.jsx)("span",{className:"launch-og",title:"Jugaste antes del lanzamiento",children:"OG"})';
replace('"aria-label":"Perfil y ajustes",children:[(0,k.jsxs)("span",{className:"profile-display-name"', '"aria-label":"Perfil y ajustes",children:['+badge+',(0,k.jsxs)("span",{className:"profile-display-name"')
replace('children:[obsidian&&(0,k.jsxs)("span",{style:{fontSize:13','children:['+badge+',obsidian&&(0,k.jsxs)("span",{style:{fontSize:13')
replace('className:"profile-links beta-personal",children:[','className:"profile-links beta-personal",children:[og?.badge==="OG"&&(0,k.jsxs)("div",{className:"og-info",children:[(0,k.jsx)("strong",{children:"De la primera generación"}),(0,k.jsx)("p",{children:"Gracias por jugar antes del lanzamiento. Tu insignia OG es permanente."}),W==="complete"&&og.sealed&&og.pack_id&&(0,k.jsx)("button",{type:"button",disabled:x||!!l.active_session_id,onClick:()=>{S("");f("Sobrecitos");d(og.pack_id);m("Colección")},children:"Ver mi Sobre OG"})]}),')
replace('children:(l.starter?.guest_board?', 'children:og?.badge==="OG"&&og.sealed?"¡Gracias por volver! Reiniciamos la aventura para todos. Tu insignia OG y un sobre extra de 5 cartas te esperan. Toca el Webito y luego busca el Sobre OG en Colección.":(l.starter?.guest_board?')
js=require('./shop.cjs')(js);
replace('I.startsWith("auto_mark")?" Puedes ganar hasta dos estrellas.":""','I.startsWith("auto_mark")&&!/dos estrellas|2 estrellas/i.test(Ll[I]?.description||"")?" Máximo dos estrellas.":""')
js+=require('./names.cjs')()
js=require('./brand.cjs')(js)
const css=[source(style,'c52479754b2ca4788ec2c982040e5d460912793569a4e9e669fd5924a792778e'),...['fix.css','launch.css','extra.css','brand.css','google.css'].map(n=>fs.existsSync(path.join(__dirname,n))?read(__dirname,n):'')].join('\n');
let next=html,files=[];
for(const [previous,data,type] of [[old,js,'js'],[style,css,'css']]){
 const file='journey-'+sha(data).slice(0,12)+'.'+type;
 assert.equal(next.split(previous).length,2);
 next=next.replace(previous,file);
 fs.writeFileSync(path.join(out,file),data);files.push(file);
}
fs.writeFileSync(path.join(out,'campaign.html'),next)
fs.copyFileSync(path.resolve(__dirname,'../../play/privacy.html'),path.join(out,'privacy.html'))
fs.writeFileSync(path.join(out,'SHA256SUMS'),[...files,'campaign.html','privacy.html'].map(n=>sha(read(out,n))+'  '+n).join('\n')+'\n');
console.log(files,sha(next));