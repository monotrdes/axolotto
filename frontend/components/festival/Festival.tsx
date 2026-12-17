"use client";
import PrintedCard from "./PrintedCard";
import { useEffect, useRef, useState } from "react";
import { gameSoundUrl } from "../campaign/gameSound";
import { ArrowRight, Check, Play, Share2, Volume2, RefreshCw } from "lucide-react";

const cards = [
  ["axo", "El Axolotl", 1], ["pinata", "La Piñata", 5], ["trompo", "El Trompo", 7], ["molcajete", "El Molcajete", 9],
] as const;
const regions = [
  ["manantial", "El Manantial", "Nube te enseña a escuchar el primer canto. Encuentra una línea y despierta el Sello del Agua."],
  ["canales", "Los Canales", "Arma una segunda tabla y sigue a Chispa por los canales. Busca el pocito en el centro de tu tabla."],
  ["jardin-nocturno", "Jardín Nocturno", "Sigue las pistas de Candelaria entre las flores. Conserva tus marcas para completar dos figuras seguidas."],
  ["templo-lunar", "Templo Lunar", "Enfrenta al Maestro Copal. Completa la tabla y recupera el último canto del festival."],
];
const accounts = [
  ["Instagram", "https://www.instagram.com/", process.env.NEXT_PUBLIC_AXO_INSTAGRAM],
  ["TikTok", "https://www.tiktok.com/@", process.env.NEXT_PUBLIC_AXO_TIKTOK],
  ["YouTube", "https://www.youtube.com/@", process.env.NEXT_PUBLIC_AXO_YOUTUBE],
  ["Facebook", "https://www.facebook.com/", process.env.NEXT_PUBLIC_AXO_FACEBOOK],
] as const;
const open = process.env.NEXT_PUBLIC_CAMPAIGN_OPEN === "true";
const guest = process.env.NEXT_PUBLIC_GUEST_OPEN === "true";
const game = "https://play.axolot.to/";
function Round() {
  const [order,setOrder] = useState([1,0,3,2]);
  const [step,setStep] = useState(0);
  const [message,setMessage] = useState("");
  const currentCard=cards[order[step]];
  const current=currentCard?.[1];
  const audio=useRef<HTMLAudioElement | null>(null);
  useEffect(()=>()=>audio.current?.pause(),[]);
  function playVoice(src:string) {
    audio.current ??= new Audio();
    audio.current.src=src;
    void audio.current.play().catch(()=>undefined);
  }
  function speak() {
    const id=String(currentCard[2]).padStart(2,"0");
    playVoice(`/campaign-v3/pregones-mx/nombre-mujer/${id}.mp3`);
  }
  function mark(i:number) {
    if (i!==order[step]) {setMessage("Esa todavía no. Busca "+current+"."); return;}
    setStep(step+1);
    setMessage("");
  }
  return <section className="af-round" id="ronda" aria-label="Práctica">
    <div className="af-call">
      <span className="af-nube" aria-hidden="true" />
      <div aria-live="polite"><small>{step<4 ? "Nube canta · "+(step+1)+" de 4" : "Línea completa"}</small>
        <h2>{step===5?"¡Ganaste tu ronda!":step===4?"¡Canta la victoria!":current}</h2>
        <p>{message || (step<4?"Toca la carta que nombra Nube.":step===4?"Pulsa ¡Buenas! para cerrar tu fila.":"Ya sabes jugar. En la aventura te esperan 12 niveles.")}</p>
      </div>
      {step<4 && <button type="button" className="af-voice" onClick={speak} aria-label="Escuchar la carta"><Volume2/></button>}
    </div>
    <div className="af-hand">{cards.map(([art,name,number],i)=>{
      const marked=order.slice(0,step).includes(i);
      return <button key={art} aria-pressed={marked} disabled={marked} onClick={()=>mark(i)}>
        <PrintedCard number={number} name={name} image={"/festival/"+art+".webp"} />{marked&&<i><Check/></i>}
      </button>;
    })}</div>
    <div className="af-actions">
      {step<4 && <p>Completa la fila y pulsa <strong>¡Buenas!</strong></p>}
      {step===4 && <button className="af-btn" onClick={()=>{
        playVoice(gameSoundUrl("buenas-maria"));
        setStep(5);
      }}>¡Buenas!</button>}
      {step===5 && <><button className="af-btn" onClick={()=>{
        setOrder([...order.slice(1),order[0]]);setStep(0);
      }}><RefreshCw size={18}/>Otra ronda</button>{(open||guest)&&<a className="af-text" href={game}>{open?"Jugar campaña":"Jugar como invitado"} →</a>}</>}
    </div>
  </section>;
}
export default function Festival(){
  const [region,setRegion]=useState(0);
  const [share,setShare]=useState("");
  async function invite(){
    const url="https://axolot.to/";
    try {
      if(navigator.share) await navigator.share({title:"Axolotto",text:"¿Cantas ¡Buenas! conmigo?",url});
      else {await navigator.clipboard.writeText(url);setShare("Enlace copiado");}
    } catch(e){if((e as Error).name!=="AbortError")setShare(url);}
  }
  return <main className="af" id="inicio">
    <header><a href="#inicio" className="af-brand">Axolotto</a>
      <nav><a href="#ronda">Cómo jugar</a><a href="#viaje">El viaje</a><a href="#dudas">Preguntas</a></nav>
      <button className="af-share" onClick={invite}><Share2 size={17}/><span aria-live="polite">{share||"Compartir"}</span></button>
    </header>
    <section className="af-hero">
      <div className="af-scenery"><div className="af-axolotl"/><div className="af-star">✦</div></div>
      <div className="af-intro">
        <small>✦ &nbsp; Una aventura mexicana &nbsp; ✦</small>
        <h1>La lotería<br/><em>cobra vida.</em></h1>
        <p>El Festival Lunar se quedó en silencio. Marca las cartas y canta ¡Buenas! junto a tu Axolotito para devolverle la música.</p>
        <a className="af-btn" href="#ronda"><Play fill="currentColor" size={19}/>Probar una ronda</a>
        <div className="af-caption">Gratis · Sin registro · En tu navegador</div>
        {(open||guest)&&<a className="af-game" href={game}>{open?"Entrar a la campaña":"Jugar una partida de invitado"} <ArrowRight size={18}/></a>}
      </div>
    </section>
    <Round/>
    <section id="viaje" className="af-trip">
      <div className="af-poster" style={{backgroundImage:"url(/campaign-v3/region-"+regions[region][0]+".webp)"}}/>
      <div><small>54 cartas · 6 guardianes · 4 regiones</small>
        <h2>El Festival Lunar</h2>
        {regions.map(([,name,detail],i)=><div key={name} className="af-region">
          <button aria-expanded={i===region} onClick={()=>setRegion(i)}><b>0{i+1}</b>{name}<ArrowRight size={20}/></button>
          {i===region&&<p>{detail}</p>}</div>)}
        {open?<a className="af-btn" href={game}>Ir al juego <ArrowRight/></a>:<p className="af-soon">Campaña en preparación. La práctica ya está disponible aquí.</p>}
      </div>
    </section>
    <section className="af-faq" id="dudas"><h2>Preguntas frecuentes</h2>
      <details><summary>¿Cómo se gana?</summary>En la práctica, marca las cuatro cartas en el orden que canta Nube y pulsa ¡Buenas! En la campaña debes completar la figura en una sola tabla antes que el rival.</details>
      <details><summary>¿Se guarda mi partida?</summary>La práctica funciona sin cuenta y no guarda progreso. La campaña requiere internet y una cuenta para conservar tus avances.</details>
      <details><summary>¿Hay que pagar?</summary>Jugar es gratis. Las cartas y las monedas de la aventura solo sirven dentro del juego. No hay apuestas ni premios en dinero.</details>
    </section>
    <footer><a className="af-brand" href="#inicio">Axolotto</a>
      {accounts.map(([name,base,id])=>id&&/^[a-zA-Z0-9_.-]+$/.test(id)&&<a key={name} href={base+id} rel="noopener noreferrer" target="_blank">{name}</a>)}
      <a href="/privacy">Privacidad</a><a href="/terms">Condiciones</a>
    </footer>
  </main>;
}
