import {createClient} from "@supabase/supabase-js"
const client=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{flowType:"pkce",detectSessionInUrl:false}})
const root=document.getElementById("root")
root.innerHTML='<main class="gg"><header><a href="/">Axolotto</a>Prueba de acceso</header><section class="gg-intro"><div class="gg-mascot"></div><small>Solo equipo de Tridyland</small><h1>Acceso de prueba</h1><p role="status">Comprobando sesión…</p><form hidden><label>Correo del equipo<br><input type="email" required autocomplete="email" style="font-size:16px;padding:12px;width:100%;margin:10px 0"></label><button>Enviar enlace</button></form><button hidden id="logout" style="display:none">Cerrar sesión</button><aside>Supabase verifica el correo y conserva la sesión en este navegador. La campaña todavía está cerrada.</aside><br><a href="/">Volver al juego de invitado</a></section></main>'
const msg=root.querySelector("p"),form=root.querySelector("form"),logout=root.querySelector("#logout")
const url=new URL(location.href)
async function init(){
const code=url.searchParams.get("code")
if(code||url.search||url.hash) history.replaceState({},'',url.pathname)
if(code){
const {error}=await client.auth.exchangeCodeForSession(code)
if(error)throw error
}
if(url.searchParams.has("error")||url.hash.includes("error="))throw Error()
const {data}=await client.auth.getSession()
if(data.session){
const {data:user,error}=await client.auth.getUser()
if(error||!user.user?.email_confirmed_at)throw Error()
msg.textContent="Correo confirmado. Comprobando el servidor de campaña…"
logout.hidden=false
logout.style.display="block"
try {
const result=await fetch("/api/v1/access-test",{headers:{Authorization:"Bearer "+data.session.access_token},cache:"no-store",signal:AbortSignal.timeout(20000)})
msg.textContent=result.status===204?"Cuenta verificada. El servidor de campaña reconoció tu sesión.":"Sesión activa. El servidor de campaña respondió "+result.status+"."
} catch {msg.textContent="Sesión activa. No se pudo contactar al servidor de campaña."}
}else{
msg.textContent="Abre el enlace en este mismo navegador."
form.hidden=false
}
}
logout.onclick=async()=>{const {error}=await client.auth.signOut({scope:"local"});if(!error)location.reload();else msg.textContent="No se pudo cerrar la sesión."}
form.onsubmit=async e=>{
e.preventDefault()
const button=form.querySelector("button")
const email=form.querySelector('input').value.trim().toLowerCase()
const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(email))),x=>x.toString(16).padStart(2,'0')).join('')
if(digest!==process.env.TEST_EMAIL_HASH){msg.textContent='Esta prueba es solo para la cuenta invitada.';return}
button.disabled=true
const {error}=await client.auth.signInWithOtp({email:form.querySelector("input").value.trim(),options:{emailRedirectTo:location.origin+"/play/campaign"}})
msg.textContent=error?"No se pudo enviar el enlace. "+error.message:"Revisa tu correo y abre el enlace en este navegador."
setTimeout(()=>button.disabled=false,60000)
}
init().catch(()=>{msg.textContent="Enlace vencido o abierto en otro navegador. Solicita uno nuevo aquí.";form.hidden=false})
