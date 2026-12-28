// Loaded only on the guest page after the landing's opt-in.
(() => {
 const root = '/api/v1/axolotto-attribution/'
 let playing=false
 function send(event) {
  fetch(root+event,{method:'POST',credentials:'same-origin',keepalive:true,referrerPolicy:'no-referrer'}).catch(()=>{})
 }
 function update() {
  if(document.querySelector('.gg-match .gg-board')) {
   if(!playing) send('start')
   playing=true
  } else if(playing && document.querySelector('.gg-intro button')?.textContent.trim()==='Otra partida'){
   playing=false
   send('finish')
  }
 }
 const observer=new MutationObserver(update)
 observer.observe(document.body,{subtree:true,childList:true})
 update()
})()
