const fs=require('node:fs'),path=require('node:path'),esbuild=require('esbuild')
const root=path.resolve(__dirname,'../../frontend')
const env=require('node:util').parseEnv(fs.readFileSync(root+'/.env.production.local','utf8'))
const dir=path.resolve(process.argv[2])
const write=(file,data)=>fs.writeFileSync(path.join(dir,file),data)
const define={'process.env.NEXT_PUBLIC_CAMPAIGN_CLOSED':'"true"','process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_API_URL':'"/api/v1"','process.env':'{}'}
for(const key of ['NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY']){
 if(!env[key])throw Error(key)
 define['process.env.'+key]=JSON.stringify(env[key])
}
const entry=`
import {createRoot} from 'react-dom/client'
import {CampaignAuthProvider} from './components/campaign/CampaignAuthProvider'
import CampaignApp from './components/campaign/CampaignApp'
import FamilyTable from './components/campaign/FamilyTable'
import CampaignAdmin from './components/campaign/CampaignAdmin'
import Terms from './app/terms/page'
import Privacy from './app/privacy/page'
const route=location.pathname
const online = route === '/play/campaign/online' || route === '/play/campaign/online/'
const dashboard = route === '/play/admin/beta' || route === '/play/admin/beta/'
createRoot(document.getElementById('root')).render(route==='/terms'?<Terms/>:route==='/privacy'?<Privacy/>:<CampaignAuthProvider>{dashboard?<CampaignAdmin/>:online?<FamilyTable/>:<CampaignApp/>}</CampaignAuthProvider>)
`
const css='@font-face{font-family:Inter;src:url(/festival/inter.woff2);font-weight:100 900}*{box-sizing:border-box}body{margin:0;background:#fff7df;color:#183d3b;font:16px/1.45 Inter,sans-serif;--font-geist-sans:Inter}button,input,select,textarea{font:inherit}button{cursor:pointer}a{color:inherit}img,svg{max-width:100%}'+['campaign','campaign-v3','campaign-match','board-workshop','campaign-collection','campaign-pack-reveal','family-table'].map(n=>fs.readFileSync(root+'/components/campaign/'+n+'.css','utf8')).join('\n')
async function main(){
 for(let number=1;number<=54;number++){
  const filename=String(number).padStart(2,'0')+'.webp'
  if(!fs.existsSync(path.join(root,'public','cartas-edicion6',filename))) throw Error('Falta la carta '+filename)
 }
 const result=await esbuild.build({stdin:{contents:entry,resolveDir:root,loader:'tsx'},bundle:true,loader:{'.css':'empty'},write:false,jsx:'automatic',define,minify:true,tsconfig:root+'/tsconfig.json',plugins:[{name:'static-images',setup(b){b.onResolve({filter:/^next\/image$/},()=>({path:'image',namespace:'static'}));b.onLoad({filter:/.*/,namespace:'static'},()=>({loader:'jsx',contents:'export default function Image({unoptimized,...props}){return <img {...props}/> }',resolveDir:root}))}}]})
 const js=result.outputFiles[0].contents
 const name='journey-'+require('crypto').createHash('sha256').update(js).update(css).digest('hex').slice(0,12)
 write(name+'.js',js);write(name+'.css',css)
 write('campaign.html',`<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>Axolotto · El Festival Lunar</title><link rel="icon" href="/brand/favicon-carta01.svg"><link rel="stylesheet" href="/${name}.css"><link rel="stylesheet" href="/brand/identity-carta01.css"><link rel="stylesheet" href="/brand/coleccion-lunar.css?v=foil-loop"></head><body><div id="root">Preparando tu aventura…</div><script defer src="/${name}.js"></script></body></html>`)
 for(const folder of ['campaign-v3','campaign-v3/map-sprites','cartas-edicion6']){
  fs.mkdirSync(dir+'/'+folder,{recursive:true})
  for(const file of fs.readdirSync(root+'/public/'+folder))if(file.endsWith('.webp'))fs.copyFileSync(root+'/public/'+folder+'/'+file,dir+'/'+folder+'/'+file)
 }
 fs.cpSync(root+'/public/campaign-v3/pregones-mx',dir+'/campaign-v3/pregones-mx',{recursive:true})
 fs.cpSync(root+'/public/campaign-v3/game-sound',dir+'/campaign-v3/game-sound',{recursive:true})
 console.log(name)
}
main().catch(e=>{console.error(e.message);process.exitCode=1})

