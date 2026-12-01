/* Enfócalo — bespoke visual layer. Original content and data remain unedited. */
(() => {
  const base = '/enfocalo';
  const routes = new Set(['elecciones','municipio','comparar','dinero','prueba','fuentes','acerca','proximamente','aviso-legal','apoyar']);
  const localize = value => {
    const url = new URL(value,location.href);
    if (url.origin !== location.origin) return url;
    if (url.pathname === '/' || routes.has(url.pathname.split('/')[1])) url.pathname = base+url.pathname;
    return url;
  };
  // Full document navigation across sections keeps the exported application isolated.
  document.addEventListener('click', event => {
    const link=event.target.closest('a[href]');
    if (!link || link.target==='_blank' || link.hasAttribute('download') || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button!==0) return;
    const url=localize(link.href);
    if(url.origin!==location.origin || !url.pathname.startsWith(base+'/')) return;
    if(url.pathname===location.pathname && url.search===location.search && url.hash) return;
    event.preventDefault(); event.stopImmediatePropagation(); location.assign(url.href);
  },true);

  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame=0;
  function decorate() {
    frame=0;
    document.documentElement.dataset.section=location.pathname.replace(base,'').split('/')[1]||'inicio';
    document.querySelectorAll('a[href^="/"]').forEach(a=>{
      const current=a.getAttribute('href'); const url=localize(current);
      if(url.pathname+url.search+url.hash!==current) a.setAttribute('href',url.pathname+url.search+url.hash);
    });
    document.querySelectorAll('.brandmark').forEach(mark=>{
      if(mark.dataset.designed) return;
      mark.dataset.designed='true';
      const img=document.createElement('img'); img.src=base+'/design/symbol.svg?v=atlas2-20261201'; img.alt=''; img.className='focus-symbol'; mark.append(img);
    });
    const grid=document.querySelector('.hero-grid');
    if(grid && !grid.querySelector('.focus-atlas')) {
      const original=document.querySelector('.hv-spain');
      if(original) {
        const art=document.createElement('div'); art.className='focus-atlas'; art.setAttribute('aria-hidden','true');
        const map=original.cloneNode(true); map.removeAttribute('id');
        art.innerHTML='<div class="atlas-reticle"></div><div class="atlas-orbit orbit-one"></div><div class="atlas-orbit orbit-two"></div><div class="atlas-cross"></div>';
        art.append(map); grid.append(art);
        if(!reduced) art.addEventListener('pointermove',event=>{
          const r=art.getBoundingClientRect(); art.style.setProperty('--mx',((event.clientX-r.left)/r.width-.5)*12+'px'); art.style.setProperty('--my',((event.clientY-r.top)/r.height-.5)*12+'px');
        });
        art.addEventListener('pointerleave',()=>{art.style.setProperty('--mx','0px');art.style.setProperty('--my','0px')});
      }
    }
    const title=document.querySelector('#hero-h');
    if(title&&!title.querySelector('.title-human')) {
      const phrase='al alcance de todos';
      if(title.textContent.includes(phrase)) {
        const raw=title.textContent; title.textContent=raw.slice(0,raw.indexOf(phrase));
        const span=document.createElement('span'); span.className='title-human'; span.textContent=phrase; title.append(span);
      }
    }
  }
  const observer=new MutationObserver(()=>{if(!frame) frame=requestAnimationFrame(decorate)});
  function start(){
    requestAnimationFrame(()=>{decorate();observer.observe(document.body,{childList:true,subtree:true})});
  }
  document.addEventListener('enfocalo:ready',start);
  if(window.__enfocaloReady) start();
})();
