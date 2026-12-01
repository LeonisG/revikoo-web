/* Enfócalo atlas. Real IGN boundaries; population values from the original index. */
(() => {
  'use strict';
  const base='/enfocalo/design/maps/', ns='http://www.w3.org/2000/svg';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt=new Intl.NumberFormat('es-ES'), cache=new Map(), gliders=new WeakMap();
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const selected=()=>[...new Set((new URLSearchParams(location.search).get('c')||'').split(',').filter(c=>/^\d{5}$/.test(c)))].slice(0,5);
  let codes=selected(),overview,index,scheduled=0,started=false,explorer,comparison,lastProvince='';
  async function json(file){
    if(!cache.has(file)) cache.set(file,fetch(base+file).then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).catch(e=>{cache.delete(file);throw e}));
    return cache.get(file);
  }
  const nameOf=p=>index?.provinces[p]||p;
  const svgEl=(tag,attrs={})=>{const el=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))el.setAttribute(k,v);return el};
  function schedule(){if(!scheduled)scheduled=requestAnimationFrame(()=>{scheduled=0;decorate()})}
  function decorate(){
    document.querySelectorAll('.segmented,.mn-tabs,.cmp-view,.cmp-metricnav,.ui-segmented,.cx-topics,.apoyar-grid,[role=tablist]').forEach(group=>{
      const buttons=[...group.querySelectorAll(':scope > button,:scope > a,:scope > li > button,:scope > li > a')];
      const active=buttons.find(e=>e.matches('[aria-pressed=true],[aria-selected=true],[aria-current=page]'));
      if(buttons.length<2||!active)return;
      let glider=gliders.get(group);
      if(!glider){glider=document.createElement('span');glider.className='selection-glider';glider.setAttribute('aria-hidden','true');group.append(glider);group.classList.add('has-glider');gliders.set(group,glider);new ResizeObserver(schedule).observe(group)}
      const rect=active.getBoundingClientRect(),outer=group.getBoundingClientRect();
      if(rect.width){glider.style.width=rect.width+'px';glider.style.height=rect.height+'px';glider.style.transform=`translate(${rect.left-outer.left-group.clientLeft+group.scrollLeft}px,${rect.top-outer.top-group.clientTop+group.scrollTop}px)`}
    });
    if(!overview||!index)return;
    const grid=document.querySelector('.mn-terr .terr-grid');
    if(grid){
      if(!explorer||!explorer.el.isConnected){explorer=new Detail(false);explorer.el.hidden=true;grid.append(explorer.el);lastProvince=''}
      const nodes=[...grid.querySelectorAll('.map-prov')],active=nodes.find(e=>e.getAttribute('aria-pressed')==='true');
      const p=active?overview.provinces.filter(p=>index.provinces[p.prov])[nodes.indexOf(active)]?.prov:'';
      if(p!==lastProvince){lastProvince=p;grid.closest('.mn-terr').classList.toggle('with-detail',!!p);explorer.el.hidden=!p;if(p)explorer.show(p,active);else explorer.cancel()}
    }
    const app=document.querySelector('.compare-app');
    if(app&&(!comparison||!comparison.el.isConnected))createComparison(app);
  }
  function fly(source,target){
    if(reduced||!source||!source.isConnected||!source.getBBox)return;
    const from=source.getBoundingClientRect(),to=target.getBoundingClientRect(),box=source.getBBox();
    if(!from.width||!to.width||!box.width)return;
    const ghost=svgEl('svg',{viewBox:`${box.x} ${box.y} ${box.width} ${box.height}`,'aria-hidden':'true'});
    ghost.classList.add('atlas-ghost');ghost.style.cssText=`left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px;transform-origin:top left`;
    const paths=source.tagName.toLowerCase()==='path'?[source]:[...source.querySelectorAll('path')];
    paths.forEach(p=>{const clone=p.cloneNode();clone.removeAttribute('class');clone.removeAttribute('role');clone.removeAttribute('tabindex');clone.setAttribute('fill','#536477');clone.setAttribute('stroke','none');ghost.append(clone)});
    document.body.append(ghost);
    const scale=Math.min((to.width*.8)/from.width,(to.height*.8)/from.height),x=to.left+(to.width-from.width*scale)/2-from.left,y=to.top+(to.height-from.height*scale)/2-from.top;
    const anim=ghost.animate([{transform:'translate(0,0) scale(1)',opacity:.95},{transform:`translate(${x}px,${y}px) scale(${scale})`,opacity:.7,offset:.72},{transform:`translate(${x}px,${y}px) scale(${scale})`,opacity:0}],{duration:720,easing:'cubic-bezier(.2,.8,.2,1)'});
    anim.finished.finally(()=>ghost.remove());
  }
  function directional(paths,current,key,centers){
    const dir={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[key];if(!dir)return;
    const at=centers[current];let best=current,score=Infinity;
    centers.forEach((p,i)=>{const dx=p[0]-at[0],dy=p[1]-at[1],forward=dx*dir[0]+dy*dir[1];if(forward<=0)return;const s=Math.hypot(dx,dy)+Math.abs(dx*dir[1]-dy*dir[0])*2;if(s<score){score=s;best=i}});
    paths.forEach((p,i)=>p.setAttribute('tabindex',i===best?'0':'-1'));paths[best]?.focus();
  }
  class Detail{
    constructor(compare){
      this.compare=compare;this.token=0;this.p='';this.items=[];this.current=null;this.zoom=1;
      this.el=document.createElement('section');this.el.className='atlas-detail';this.el.setAttribute('aria-label',compare?'Seleccionar municipios en el mapa':'Mapa municipal de la provincia');
      this.el.innerHTML=`<div class="atlas-detail-head"><div><h3></h3><p>Población · 2025</p></div><button class="atlas-back" type="button">${compare?'Vaciar selección':'Cerrar detalle'}</button></div><div class="atlas-map-stage"></div><div class="atlas-legend" title="Tramos: menos de 1.000; 1.000–9.999; 10.000–49.999; 50.000–249.999; 250.000 o más habitantes"><span>&lt; 1.000</span><span class="atlas-ramp" aria-hidden="true"></span><span>≥ 250.000 hab.</span></div><div class="atlas-readout"></div><p class="atlas-status" role="status" aria-live="polite"></p><p class="atlas-source">Población: INE · 2025. Límites: <a href="https://www.ign.es/wfs-inspire/unidades-administrativas" target="_blank" rel="noopener">IGN</a> · obra derivada · <a href="https://creativecommons.org/licenses/by/4.0/deed.es" target="_blank" rel="noopener">CC BY 4.0</a>. Sin dato: blanco.</p>`;
      this.stage=this.el.querySelector('.atlas-map-stage');this.readout=this.el.querySelector('.atlas-readout');this.status=this.el.querySelector('.atlas-status');
      this.el.querySelector('.atlas-back').addEventListener('click',()=>{
        if(compare){document.dispatchEvent(new CustomEvent('enfocalo:clear-comparison'));return}
        const button=document.querySelector('.terr-actions .btn-link');button?.click();
      });
    }
    cancel(){this.token++;this.p=''}
    async show(p,source){
      const token=++this.token;this.p=p;this.current=null;this.status.textContent='';this.el.querySelector('h3').textContent=nameOf(p);this.stage.innerHTML='<p class="atlas-loading" role="status">Cargando el mapa municipal…</p>';this.readout.textContent='';
      try{
        const data=await json(p+'.json');if(token!==this.token)return;
        this.items=data.municipalities;this.stage.replaceChildren();this.zoom=1;this.box=[0,0,600,440];
        const svg=svgEl('svg',{viewBox:data.viewBox,role:'group','aria-label':`Municipios de ${nameOf(p)}. ${this.compare?'Pulsa para añadir o quitar.':'Pulsa para consultar.'}`,'data-arriving':'true'});
        this.svg=svg;const colors=['#e6ebf0','#b4c0ce','#8495a9','#566b83','#293b51'];
        const largest=this.items.reduce((a,b)=>(a.pop??0)>(b.pop??0)?a:b,this.items[0]);
        this.paths=this.items.map(item=>{
          const value=item.pop,shade=value==null?'#fff':colors[value<1000?0:value<10000?1:value<50000?2:value<250000?3:4];
          const path=svgEl('path',{d:item.d,fill:shade,'fill-rule':'evenodd',class:'atlas-municipality','data-code':item.id,role:'button',tabindex:item.id===largest.id?'0':'-1','aria-label':`${item.name}, ${value==null?'sin dato de población':fmt.format(value)+' habitantes'}`,'aria-pressed':'false'});
          const title=svgEl('title');title.textContent=`${item.name} · ${value==null?'Sin dato':fmt.format(value)+' hab.'}`;path.append(title);
          path.addEventListener('pointerenter',()=>this.preview(item));path.addEventListener('focus',()=>{this.preview(item);this.ensureVisible(item)});
          path.addEventListener('click',()=>{if(this.dragged)return;this.activate(item);this.paths.forEach(p=>p.setAttribute('tabindex',p===path?'0':'-1'))});
          path.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();this.activate(item)}else if(e.key.startsWith('Arrow')){e.preventDefault();directional(this.paths,this.items.indexOf(item),e.key,this.items.map(m=>m.c))}});
          svg.append(path);return path;
        });
        this.stage.append(svg);this.addZoom();this.preview(largest);this.sync();fly(source,svg);
      }catch(e){if(token!==this.token)return;this.stage.innerHTML='<p class="atlas-loading">No se ha podido cargar el mapa. El buscador y el listado siguen disponibles.</p>';const retry=document.createElement('button');retry.type='button';retry.textContent='Reintentar';retry.className='btn secondary';retry.addEventListener('click',()=>this.show(p,source));this.stage.append(retry)}
    }
    preview(item){
      this.current=item;
      this.readout.innerHTML=`<div><strong>${esc(item.name)}</strong><span>${item.pop==null?'Sin dato de población':fmt.format(item.pop)+' habitantes · 2025'}</span></div>`;
      const action=document.createElement(this.compare?'button':'a');action.textContent=this.compare?(codes.includes(item.id)?'Quitar':'Añadir'):'Ver ficha';
      if(this.compare){action.type='button';action.addEventListener('click',()=>this.activate(item))}else action.href='/enfocalo/municipio/?c='+item.id;
      this.readout.append(action);
    }
    activate(item){
      if(this.compare){
        if(!codes.includes(item.id)&&codes.length>=5){this.status.textContent='Puedes comparar hasta cinco municipios. Quita uno para añadir otro.';return}
        document.dispatchEvent(new CustomEvent('enfocalo:toggle-municipality',{detail:{code:item.id,name:item.name}}));
      }else{this.paths.forEach(p=>p.setAttribute('aria-pressed',String(p.dataset.code===item.id)))}
      this.preview(item);
    }
    sync(){
      if(!this.compare)return;
      this.paths?.forEach(p=>p.setAttribute('aria-pressed',String(codes.includes(p.dataset.code))));
      if(this.current)this.preview(this.current);
      this.status.textContent=`${codes.length} de 5 municipios seleccionados. Pulsa de nuevo para quitar.`;
      this.el.querySelector('.atlas-back').disabled=codes.length===0;
    }
    applyBox(){this.svg.setAttribute('viewBox',this.box.join(' '));this.svg.classList.toggle('is-zoomed',this.zoom>1)}
    ensureVisible(item){if(this.zoom===1)return;const [x,y,w,h]=this.box;if(item.c[0]<x||item.c[0]>x+w||item.c[1]<y||item.c[1]>y+h){this.box=[Math.max(0,Math.min(600-w,item.c[0]-w/2)),Math.max(0,Math.min(440-h,item.c[1]-h/2)),w,h];this.applyBox()}}
    addZoom(){
      const actions=document.createElement('div');actions.className='atlas-actions';
      [['+','Ampliar mapa',1.6],['−','Reducir mapa',1/1.6],['Restablecer','Restablecer mapa',0]].forEach(([text,label,factor])=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.setAttribute('aria-label',label);b.addEventListener('click',()=>{this.zoom=factor?Math.min(6.5,Math.max(1,this.zoom*factor)):1;const w=600/this.zoom,h=440/this.zoom,cx=this.box[0]+this.box[2]/2,cy=this.box[1]+this.box[3]/2;this.box=[Math.max(0,Math.min(600-w,cx-w/2)),Math.max(0,Math.min(440-h,cy-h/2)),w,h];this.applyBox()});actions.append(b)});this.stage.append(actions);
      let drag;
      this.svg.addEventListener('pointerdown',e=>{this.dragged=false;if(this.zoom<=1)return;drag={x:e.clientX,y:e.clientY,box:[...this.box]}});
      this.svg.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>5){this.dragged=true;this.svg.setPointerCapture(e.pointerId)}if(!this.dragged)return;const r=this.svg.getBoundingClientRect(),scale=Math.min(r.width/drag.box[2],r.height/drag.box[3]);this.box=[Math.max(0,Math.min(600-drag.box[2],drag.box[0]-dx/scale)),Math.max(0,Math.min(440-drag.box[3],drag.box[1]-dy/scale)),drag.box[2],drag.box[3]];this.applyBox()});
      const end=()=>{drag=null};this.svg.addEventListener('pointerup',end);this.svg.addEventListener('pointercancel',end);this.svg.addEventListener('lostpointercapture',end);
    }
  }
  function createComparison(app){
    const el=document.createElement('details');el.className='atlas-compare';el.open=true;
    el.innerHTML='<summary>Seleccionar en el mapa <span class="atlas-selected-count"></span></summary><div class="atlas-compare-layout"><div class="atlas-country"><label for="atlas-province">Provincia</label><select id="atlas-province"></select><p class="atlas-compare-note">Elige una provincia y pulsa sus municipios para añadirlos o quitarlos de la comparación. De dos a cinco municipios.</p></div></div>';
    const pick=app.querySelector('.cmp-pick');if(!pick)return;
    pick.after(el);const detail=new Detail(true),layout=el.querySelector('.atlas-compare-layout'),country=el.querySelector('.atlas-country'),select=el.querySelector('select');layout.append(detail.el);
    const provincePicker=document.createElement('div');provincePicker.className='atlas-province-picker';provincePicker.append(country.querySelector('label'),select);pick.append(provincePicker);pick.classList.add('atlas-pick');
    comparison={el,detail,select};
    const provinces=overview.provinces.filter(p=>index.provinces[p.prov]);
    [...provinces].sort((a,b)=>nameOf(a.prov).localeCompare(nameOf(b.prov),'es')).forEach(p=>{const option=document.createElement('option');option.value=p.prov;option.textContent=nameOf(p.prov);select.append(option)});
    const svg=svgEl('svg',{viewBox:overview.viewBox,role:'group','aria-label':'Provincias para comparar municipios'});country.insertBefore(svg,country.querySelector('.atlas-compare-note'));
    const box=overview.canaryBox;svg.append(svgEl('rect',{x:box.x,y:box.y,width:box.w,height:box.h,rx:14,fill:'none',stroke:'#b4c0ce'}));
    const paths=provinces.map((p,i)=>{const path=svgEl('path',{d:p.d,role:'button',tabindex:p.prov==='28'?'0':'-1','aria-label':nameOf(p.prov),'aria-pressed':'false','data-province':p.prov});path.addEventListener('click',()=>choose(p.prov,path));path.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(p.prov,path)}else if(e.key.startsWith('Arrow')){e.preventDefault();directional(paths,i,e.key,provinces.map(p=>p.c))}});svg.append(path);return path});
    function choose(p,source){select.value=p;paths.forEach(path=>{const yes=path.dataset.province===p;path.setAttribute('aria-pressed',String(yes));path.setAttribute('tabindex',yes?'0':'-1')});detail.show(p,source)}
    select.addEventListener('change',()=>choose(select.value,paths.find(p=>p.dataset.province===select.value)));
    const firstProvince=codes[0]?.slice(0,2);choose(index.provinces[firstProvince]?firstProvince:'28');syncComparison(codes);
  }
  function syncComparison(next){codes=next;comparison?.detail.sync();if(comparison)comparison.el.querySelector('.atlas-selected-count').textContent=`${codes.length} / 5 seleccionados`}
  document.addEventListener('enfocalo:comparison',e=>syncComparison(e.detail.codes));
  window.addEventListener('popstate',()=>{syncComparison(selected());schedule()});
  async function start(){if(started)return;started=true;new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-pressed','aria-selected','aria-current']});window.addEventListener('resize',schedule);schedule();
    if(!/\/enfocalo\/(municipio|comparar)\//.test(location.pathname))return;
    try{[overview,index]=await Promise.all([json('provinces.json'),fetch('/enfocalo/data/municipios_index.json').then(r=>{if(!r.ok)throw Error(r.status);return r.json()})]);schedule()}catch(e){/* Original search and listing remain fully functional. */}
  }
  document.addEventListener('enfocalo:ready',start);if(window.__enfocaloReady)start();
})();
