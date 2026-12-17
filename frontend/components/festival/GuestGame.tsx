"use client";
import PrintedCard from "./PrintedCard";
import React, { useEffect, useState } from "react";
import { playPregon, stopPregon } from "../campaign/pregones";
import CardVoiceSelect from "../campaign/CardVoiceSelect";
import { cardArtwork } from "../../lib/cardArtwork";
import { playButtonSound, playGameSound, playRivalReaction } from "../campaign/gameSound";
import { matchMusic, useDuelMusic } from "../campaign/useDuelMusic";

const names = [
  "El Axolotl", "El Diablito", "La Jefa", "El Godín", "La Piñata", "La Tlanchana",
  "El Trompo", "La Botella", "El Molcajete", "El Chilaquil", "El Aguacate", "El Luchador",
  "El Sombrero", "La Catrina", "La Milpa", "La Bandera", "El Acordeón", "La Chancla",
  "El Firulais", "El Michi", "El Chacmool", "La Monarca", "La Luna", "El Colibrí",
  "La Caguama", "El Café", "El Corazón", "El Pozole", "El Chamoy", "El Aguachile",
  "La Matraca", "El Mariachi", "La Araña", "El Alebrije", "La Estrella", "El Pan",
  "El Tlacuache", "El Taco", "El Nopal", "El Alacrán", "La Rosa", "La Calavera",
  "La Campana", "El Cantarito", "El Cacomixtle", "El Sol", "El Penacho", "La Chalupa",
  "El Vocho", "La Vaquita", "La Cobija", "La Maceta", "El Elote", "La Botarga",
];
const image = (n:number) => cardArtwork(n+1);
function shuffle(source:number[]) {
  const items = source.slice();
  for(let i=items.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [items[i],items[j]]=[items[j],items[i]];
  }
  return items;
}
const four=[0,1,2,3];
const lines=[...four.map(i=>four.map(j=>4*i+j)),...four.map(i=>four.map(j=>4*j+i)),[0,5,10,15],[3,6,9,12]];
function best(board:number[], marks:number[]) {
  return Math.max(...lines.map(line=>line.filter(i=>marks.includes(board[i])).length));
}

export default function GuestGame(){
  const [match,setMatch]=useState<{board:number[];bot:number[];deck:number[]}|null>(null);
  const [turn,setTurn]=useState(1);
  const [manual,setManual]=useState(false);
  const [marks,setMarks]=useState<number[]>([]);
  const [won,setWon]=useState(false);
  const [hint,setHint]=useState("");
  const [hidden,setHidden]=useState(false);
  const [starting,setStarting]=useState(false);
  const [effects,setEffects]=useState(true);
  const rival=match?best(match.bot,match.deck.slice(0,Math.max(0,turn-2))):0;
  const mine=match?best(match.board,marks):0;
  const finished=won||rival===4;
  const ready=mine===4;
  const active=!!match&&!finished&&!ready&&!manual&&!hidden;
  useDuelMusic(match&&!finished&&effects ? matchMusic(mine>=3,rival>=3) : null);
  useEffect(()=>{
    if(match&&effects&&!finished&&rival===3)playRivalReaction("chispa",true);
  },[effects,finished,match,rival]);
  useEffect(()=>{
    if(match&&effects&&!finished&&rival<3&&turn%3===0)playRivalReaction("chispa");
  },[effects,finished,match,rival,turn]);
  useEffect(()=>{
    if(finished&&!won&&effects)playGameSound("loss");
  },[finished,won,effects]);
  useEffect(()=>{
    const sync=()=>{
      setHidden(document.hidden);
    };
    document.addEventListener("visibilitychange",sync);
    return ()=>{
      document.removeEventListener("visibilitychange",sync);
      stopPregon();
    };
  },[]);
  useEffect(()=>{
    if(hidden&&match)stopPregon();
  },[hidden,match]);
  useEffect(()=>{
    if(!match||!active||turn>=16)return;
    const timer=setTimeout(()=>{
      if(effects)playGameSound("turn");
      playPregon(match.deck[turn]+1);
      setHint("");setTurn(turn+1);
    },5000);
    return ()=>clearTimeout(timer);
  },[active,effects,match,turn]);
  function start(slow:boolean){
    if(starting)return;
    setStarting(true);
    const board=shuffle(names.map((_,i)=>i)).slice(0,16);
    const deck=shuffle(board);
    playPregon(55,undefined,()=>{
      if(effects)playGameSound("turn");
      playPregon(deck[0]+1);
      setMatch({board,bot:shuffle(board),deck});
      setTurn(1);setMarks([]);setHint("");setManual(slow);setWon(false);
      setStarting(false);
    });
  }
  const current=match?.deck[turn-1]??0;
  return <main className="gg" onClickCapture={event=>{if(effects)playButtonSound(event.target);}}>
    <header><a href="https://axolot.to/">Axolotto</a><span>Partida de invitado</span></header>
    {!match||finished?<section className="gg-intro">
      <div className="gg-mascot"/>
      <small>✦ El Manantial ✦</small>
      <h1>{won?"¡Ganaste!":finished?"¡Chispa cantó primero!":"¡A cantar lotería!"}</h1>
      <p>{finished?(won?"Completaste tu línea en "+turn+" cantos. ¿Vamos por otra?":"Tu mejor línea llegó a "+mine+" de 4. Puedes marcar cartas anteriores mientras juegas."):"Marca las cartas que canta Nube. Completa una fila, columna o diagonal y pulsa ¡Buenas! antes que Chispa, tu rival virtual."}</p>
      {finished?<button onClick={()=>{setWon(false);setMatch(null);}}>Otra partida</button>:<>
        <button disabled={starting} onClick={()=>start(false)}>Jugar en automático</button>
        <button disabled={starting} className="gg-light" onClick={()=>start(true)}>Jugar a mi ritmo</button>
        <details><summary>Opciones</summary><CardVoiceSelect disabled={starting} />{" "}
          <label><input type="checkbox" checked={effects} disabled={starting} onChange={event=>setEffects(event.target.checked)} /> Música y efectos</label>
        </details>
        <aside>En automático sale una carta cada 5 segundos. A tu ritmo, tú decides cuándo avanzar.</aside></>}
      <aside>Gratis · Sin cuenta · No se guarda el progreso</aside>
    </section>:<section className="gg-match">
      <div className="gg-call" aria-live="polite">
        <PrintedCard number={current+1} name={names[current]} image={image(current)} compact />
        <div><small>Nube canta · {turn}/16</small><h2>{names[current]}</h2></div>
        {!manual&&!ready&&<i key={turn} style={{animationPlayState:hidden?"paused":"running"}}/>}
      </div>
      <div className="gg-score"><b>Tu línea · {mine}/4</b><span>Chispa (virtual) · {rival}/4</span></div>
      <div className="gg-board">{match.board.map(n=>
        <button key={n} aria-label={names[n]} aria-pressed={marks.includes(n)} disabled={marks.includes(n)||ready}

          onClick={()=>{
            if(!match.deck.slice(0,turn).includes(n)){setHint("Aún no sale "+names[n]+".");return;}
            if(effects)playGameSound("mark");
            setMarks(prev=>[...prev,n]);setHint("");
          }}><PrintedCard number={n+1} name={names[n]} image={image(n)} />{marks.includes(n)&&<b>✓</b>}</button>
      )}</div>
      <div role="status">{ready?"¡Línea completa! Canta tu victoria.":hint||"Marca las cartas cantadas. Forma una línea de 4."}</div>
      <div className="gg-controls">
        {ready?<button data-silent-button onClick={()=>{
          playPregon(56,undefined,()=>{if(effects)playGameSound("win");});
          setWon(true);
        }}>¡Buenas!</button>:<>
        <button className="gg-light" onClick={()=>setManual(!manual)}>{manual?"Automático":"Pausar canto"}</button>
        {manual&&turn<16&&<button onClick={()=>{
          if(effects)playGameSound("turn");
          playPregon(match.deck[turn]+1);setHint("");setTurn(turn+1);
        }}>Siguiente carta</button>}</>}
      </div>
    </section>}
  </main>;
}

