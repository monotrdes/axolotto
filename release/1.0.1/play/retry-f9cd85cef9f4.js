;(() => {
  function offerRetry(){
    const boot=document.querySelector('.campaign-loading--boot')
    if(!boot || boot.querySelector('.boot-retry'))return
    const note=document.createElement('div'), button=document.createElement('button')
    note.className='boot-retry'
    note.textContent='La carga está tardando. Revisa tu conexión o espera un poco más.'
    button.textContent='Reintentar'
    button.onclick=()=>location.reload()
    note.append(button)
    boot.append(note)
  }
  addEventListener('error', e=>{if(e.target?.src?.includes('/journey-'))offerRetry()},true)
  setTimeout(offerRetry,15000)
})()
