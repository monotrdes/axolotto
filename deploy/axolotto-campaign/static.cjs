const fs=require('node:fs'), path=require('node:path'), {createRequire}=require('node:module')
const root=path.resolve(__dirname,'../../frontend'), req=createRequire(root+'/package.json')
const build=require('esbuild').buildSync
const {createHash}=require('node:crypto')
const play=process.argv[2]==='play', name=play?'GuestGame':'Festival'
const dest=path.resolve(process.argv[3])
const out=(file,data)=>{fs.mkdirSync(path.dirname(dest+'/'+file),{recursive:true});fs.writeFileSync(dest+'/'+file,data)}
const read=file=>fs.readFileSync(root+'/'+file,'utf8')
const copy=file=>out(file,fs.readFileSync(root+'/public/'+file))
for(const f of fs.readdirSync(root+'/public/festival'))if(/\.(woff2|webp|jpg|txt)$/.test(f))copy('festival/'+f)
for(const region of ['manantial','canales','jardin-nocturno','templo-lunar'])copy('campaign-v3/region-'+region+'.webp')
copy('campaign-v3/nube-expressions.webp')
if(play)for(let number=1;number<=54;number++){
  const id=String(number).padStart(2,'0')
  copy('cartas-edicion6/'+id+'.webp')
  copy('campaign-v3/pregones-mx/'+id+'.mp3')
  for(const mode of ['nombre-mujer','nombre-hombre','pregon-hombre']){
    copy('campaign-v3/pregones-mx/'+mode+'/'+id+'.mp3')
  }
}
if(play)for(const id of ['11','33'])copy('cartas-edicion6/'+id+'-corregida.webp')
if(play)for(const file of fs.readdirSync(root+'/public/campaign-v3/game-sound')){
  if(file.endsWith('.mp3'))copy('campaign-v3/game-sound/'+file)
}
out('icon.svg',read('app/icon.svg'))
for(const file of fs.readdirSync(root+'/public/brand'))copy('brand/'+file)
const bundle=(contents,server=false)=>build({stdin:{contents:'import App from "./components/festival/'+name+'";'+contents,resolveDir:root,loader:'tsx'},jsx:'automatic',platform:server?'node':'browser',packages:server?'external':'bundle',bundle:true,write:false,minify:!server,define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_GUEST_OPEN':JSON.stringify(process.env.GUEST_OPEN||'false'),'process.env':'{}'}}).outputFiles[0].text
const markup=play?'':new Function('require',bundle('const result=require("react-dom/server").renderToString(<App/>);',true)+';return result')(req)
const js=bundle('import {createRoot,hydrateRoot} from "react-dom/client";const el=document.getElementById("root");'+(play?'createRoot(el).render(<App/>)':'hydrateRoot(el,<App/>)'))
const css='@font-face{font-family:Inter;src:url(/festival/inter.woff2) format("woff2");font-weight:100 900;font-display:swap}*{box-sizing:border-box;margin:0;padding:0}body{background:#fff7e5;color:#103f39;font:16px/1.55 Inter,sans-serif}button,a{color:inherit;font:inherit;background:none;border:none;text-decoration:none}article{max-width:660px;padding:8vh 24px;margin:auto}article p{margin:24px 0}article a{text-decoration:underline}'+read('components/festival/'+(play?'guest':'festival')+'.css')
const digest=value=>createHash('sha256').update(value).digest('hex').slice(0,12)
const scriptName='app-'+digest(js)+'.js'
const styleName='style-'+digest(css)+'.css'
out(scriptName,js)
out(styleName,css)
const url='https://'+(play?'play.':'')+'axolot.to/'
const page=(title,body,slug='')=>`<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="canonical" href="${url+slug}"><link rel="icon" href="/brand/favicon-carta01.svg"><meta name="theme-color" content="#DF005D"><link rel="stylesheet" href="/${styleName}"><link rel="stylesheet" href="/brand/identity-carta01.css"><link rel="stylesheet" href="/brand/cartas-carta01-v2.css"><meta name="description" content="Marca las cartas de lotería mexicana y canta ¡Buenas! Juega gratis sin registro."><meta property="og:title" content="${title}"><meta property="og:type" content="website"><meta property="og:url" content="${url+slug}"><meta property="og:image" content="https://axolot.to/brand/axolotto-social-carta01.jpg"><meta name="twitter:card" content="summary_large_image"></head><body>${body}</body></html>`
out('index.html',page(play?'Axolotto · Partida de invitado':'Axolotto · Una aventura de lotería mexicana','<div id="root">'+markup+'</div><noscript>Activa JavaScript para jugar.</noscript><script src="/'+scriptName+'" defer></script>'))
if(!play){
for(const id of ['01','05','07','09'])copy('campaign-v3/pregones-mx/nombre-mujer/'+id+'.mp3')
copy('campaign-v3/game-sound/buenas-maria.mp3')
for(const [slug,title,text] of [
['privacy','Privacidad de la demo','La práctica y las partidas de invitado funcionan sin registro. Las marcas de la partida se mantienen en la memoria de la página y se pierden al recargar. No solicitamos correo ni instalamos herramientas de publicidad. Cloudflare y el servidor reciben datos técnicos como la dirección IP y la ruta solicitada para entregar el sitio. Al usar la voz, el sitio reproduce archivos de audio preparados para el juego. Tú eliges si compartes el enlace y con quién.'],
['terms','Condiciones de la demo','Axolotto es un juego gratuito. La práctica y el modo invitado son para entretenimiento. Los rivales son simulados. No hay apuestas, compras ni premios de valor económico. No se conserva el progreso de estas partidas. La campaña con cuenta aún está en desarrollo.']
])out(slug+'.html',page(title,'<article><h1>'+title+'</h1><p>'+text+'</p><a href="/">Volver a Axolotto</a></article>',slug))
for(const f of ['robots.txt','sitemap.xml'])out(f,read('.next/server/app/'+f+'.body'))
out('_headers','/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  Content-Security-Policy: default-src \'self\'; style-src \'self\' \'unsafe-inline\'; frame-ancestors \'none\'; object-src \'none\'; base-uri \'none\'\n')
}

