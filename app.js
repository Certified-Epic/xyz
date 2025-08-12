// app.js - Polished interactive logic with SVG path pulses, camera control, hologram, labels, and admin editor
const ASSETS = {
  coreImage: "https://files.catbox.moe/b0zug5.png",
  projectorImage: "https://files.catbox.moe/i76wxr.png",
  lockedOverlay: "https://files.catbox.moe/2tciqz.png",
  hoverSound: "https://files.catbox.moe/kftxci.mp3",
  bgMusic: "https://files.catbox.moe/ej4uff.mp3"
};

const CONFIG = {
  coreCount: 5,
  progressionPerCore: 4, // 4 junctions each -> plus core makes 5 per cluster = 25 total
  orbitRadius: 260,
  coreSize: 92,
  progressionRadius: 120,
  adminPassword: "letmein123" // change locally if you want
};

let achievements = [];
let saved = null;

// load achievements from file, then override with localStorage if present
fetch('achievements.json').then(r=>r.json()).then(data => {
  achievements = data;
  const local = localStorage.getItem('achievements');
  if(local){ try{ const parsed=JSON.parse(local); achievements = parsed; saved = true; }catch{} }
  init();
}).catch(err => {
  console.error("Failed to load achievements.json", err);
  // fallback generate 25 default achievements
  achievements = generateDefault();
  init();
});

function generateDefault(){
  const arr=[];
  for(let c=0;c<CONFIG.coreCount;c++){
    for(let p=0;p<CONFIG.progressionPerCore+1;p++){ // +1 to include core as node 0
      const id = 'c'+c+'n'+p;
      arr.push({ id: id, cluster:c, order:p, title:'Ach '+(c+1)+'-'+(p+1), short:'Short '+(c+1)+'-'+(p+1), icon:ASSETS.projectorImage, state: (c===0 && p===0) ? 'available' : (p===0? 'available':'locked') });
    }
  }
  return arr;
}

function init(){
  bindUI();
  createOrbitsAndPlanets();
  setupAudio();
  window.addEventListener('resize', () => { document.getElementById('orbits').innerHTML=''; document.getElementById('planets').innerHTML=''; createOrbitsAndPlanets(); });
}

function setupAudio(){
  const bg = document.getElementById('bg-music');
  bg.src = ASSETS.bgMusic;
  function playOnFirst(){ bg.play().catch(()=>{}); window.removeEventListener('click', playOnFirst); }
  window.addEventListener('click', playOnFirst);
}

function bindUI(){
  document.getElementById('zoom-close').addEventListener('click', ()=>closeZoom());
  document.getElementById('holo-close').addEventListener('click', ()=>closeHolo());
  document.getElementById('holo-complete').addEventListener('click', ()=>completeFromHolo());
  document.getElementById('holo-download').addEventListener('click', ()=>downloadJSON());
  document.getElementById('admin-btn').addEventListener('click', ()=>openAdmin());
  document.getElementById('admin-login-btn').addEventListener('click', ()=>adminUnlock());
  document.getElementById('admin-save').addEventListener('click', ()=>adminSave());
  document.getElementById('admin-download').addEventListener('click', ()=>downloadJSON());
  document.getElementById('admin-close').addEventListener('click', ()=>closeAdmin());
}

// camera helper - pans and zooms to center on x,y with scale (1 = normal)
function cameraTransform(x,y,scale=1,lock=true){
  const cam = document.getElementById('camera');
  const cx = window.innerWidth/2;
  const cy = window.innerHeight/2;
  const tx = cx - x*scale;
  const ty = cy - y*scale;
  cam.style.transform = 'translate(' + tx + 'px, ' + ty + 'px) scale(' + scale + ')';
  if(!lock){
    // slight bounce back after a while
    setTimeout(function(){ cam.style.transform = 'translate(0px,0px) scale(1)'; }, 1200);
  }
}

// convert world coordinate to centered coordinate
function worldCenter(){ return { x: window.innerWidth/2, y: window.innerHeight/2 }; }

let zoomedCluster = null;

function createOrbitsAndPlanets(){
  const svg = document.getElementById('orbits');
  const planetsLayer = document.getElementById('planets');
  const center = worldCenter();
  const coreCount = CONFIG.coreCount;
  const angleStep = (Math.PI*2) / coreCount;
  svg.innerHTML='';
  planetsLayer.innerHTML='';

  // main central orbit ring
  const mainRing = document.createElementNS('http://www.w3.org/2000/svg','circle');
  mainRing.setAttribute('cx', center.x);
  mainRing.setAttribute('cy', center.y);
  mainRing.setAttribute('r', CONFIG.orbitRadius);
  mainRing.setAttribute('fill','none');
  mainRing.setAttribute('stroke','rgba(255,255,255,0.03)');
  mainRing.setAttribute('stroke-width','1');
  svg.appendChild(mainRing);

  for(let i=0;i<coreCount;i++){
    const angle = i * angleStep - Math.PI/2;
    const cx = center.x + Math.cos(angle) * CONFIG.orbitRadius;
    const cy = center.y + Math.sin(angle) * CONFIG.orbitRadius;
    // draw small ring around core
    const orbit = document.createElementNS('http://www.w3.org/2000/svg','circle');
    orbit.setAttribute('cx', cx);
    orbit.setAttribute('cy', cy);
    orbit.setAttribute('r', CONFIG.coreSize*1.4);
    orbit.setAttribute('fill','none');
    orbit.setAttribute('stroke','rgba(255,255,255,0.03)');
    orbit.setAttribute('stroke-width','1');
    svg.appendChild(orbit);

    // create core element (order 0)
    const coreNode = createPlanetElement(i, 0, cx, cy, true);
    planetsLayer.appendChild(coreNode);

    // create progression nodes (1..progressionPerCore)
    const per = CONFIG.progressionPerCore;
    const aStep = (Math.PI*2) / (per+1);
    for(let p=1;p<=per;p++){
      const ang = angle + (p * aStep) - 0.4;
      const px = cx + Math.cos(ang) * CONFIG.progressionRadius;
      const py = cy + Math.sin(ang) * CONFIG.progressionRadius;
      const progNode = createPlanetElement(i, p, px, py, false);
      planetsLayer.appendChild(progNode);

      // create an SVG path/branch from core to prog
      const pathId = 'path-c' + i + '-p' + p;
      const path = document.createElementNS('http://www.w3.org/2000/svg','path');
      const d = 'M ' + cx + ' ' + cy + ' C ' + (cx+(px-cx)/2) + ' ' + (cy-40) + ', ' + (px-(px-cx)/2) + ' ' + (py+40) + ', ' + px + ' ' + py;
      path.setAttribute('d', d);
      path.setAttribute('fill','none');
      path.setAttribute('stroke','rgba(255,255,255,0.05)');
      path.setAttribute('stroke-width','1.2');
      path.setAttribute('id', pathId);
      svg.appendChild(path);

      // add moving pulse (small circle) along path using animateMotion
      const pulse = document.createElementNS('http://www.w3.org/2000/svg','circle');
      pulse.setAttribute('r','3');
      pulse.setAttribute('fill','white');
      pulse.setAttribute('opacity','0.9');
      const am = document.createElementNS('http://www.w3.org/2000/svg','animateMotion');
      am.setAttribute('dur', (2 + Math.random()*1.6) + 's');
      am.setAttribute('repeatCount','indefinite');
      const mpath = document.createElementNS('http://www.w3.org/2000/svg','mpath');
      mpath.setAttributeNS('http://www.w3.org/1999/xlink','href', '#' + pathId);
      am.appendChild(mpath);
      pulse.appendChild(am);
      svg.appendChild(pulse);

      // also add a faint stroke dash animation to mimic transport
      path.style.strokeDasharray = '6 6';
      path.style.animation = 'dashAnim ' + (2.2 + (p*0.15)) + 's linear infinite';
    }
  }

  // global dash animation keyframes appended
  addDashKeyframes();
}

function addDashKeyframes(){
  if(document.getElementById('dash-anim')) return;
  const style = document.createElement('style');
  style.id = 'dash-anim';
  style.innerHTML = '@keyframes dashAnim { from { stroke-dashoffset: 0; } to { stroke-dashoffset: -24; } }';
  document.head.appendChild(style);
}

function createPlanetElement(cluster, order, x, y, isCore=false){
  const el = document.createElement('div');
  el.className = 'planet';
  el.style.left = (x - CONFIG.coreSize/2) + 'px';
  el.style.top  = (y - CONFIG.coreSize/2) + 'px';
  el.style.width = CONFIG.coreSize + 'px';
  el.style.height = CONFIG.coreSize + 'px';
  el.dataset.cluster = cluster;
  el.dataset.order = order;
  el.dataset.id = 'c' + cluster + 'n' + order;

  // distinct appearance per node (rotate/scale variations)
  const img = document.createElement('img');
  img.className = 'core-img';
  img.src = ASSETS.coreImage;
  img.alt = 'planet';
  img.style.transform = 'rotate(' + ((cluster*24 + order*18)%360) + 'deg) scale(' + (1 - order*0.04) + ')';
  el.appendChild(img);

  // label always visible
  const label = document.createElement('div');
  label.className = 'label';
  const ach = findAchievement(el.dataset.id);
  label.textContent = ach ? ach.title : ('Node ' + cluster + '-' + order);
  el.appendChild(label);

  // hover rings
  const hr = document.createElement('div');
  hr.className = 'hover-rings';
  el.appendChild(hr);

  // bind interactions
  el.addEventListener('mouseenter', ()=>{ el.classList.add('hovered'); playHoverSound(); });
  el.addEventListener('mouseleave', ()=>{ el.classList.remove('hovered'); });
  el.addEventListener('click', (e)=>{ e.stopPropagation(); openNodeDetails(el.dataset.id, x, y); });

  return el;
}

function findAchievement(id){
  return achievements.find(a=>a.id===id) || null;
}

function openNodeDetails(id, x, y){
  const ach = findAchievement(id);
  if(!ach) return;
  // pan camera to center the node and zoom-in
  cameraTransform(x, y, 1.8, true);
  zoomedCluster = ach.cluster;
  // show hologram after slight delay
  setTimeout(function(){ showHolo(ach); }, 420);
}

function showHolo(ach){
  const holo = document.getElementById('holo');
  const title = document.getElementById('holo-title');
  const body = document.getElementById('holo-body');
  title.textContent = ach.title;
  body.innerHTML = '\
    <div style="display:flex;gap:12px;align-items:flex-start">\
      <img src="' + ach.icon + '" style="width:92px;height:92px;object-fit:contain;border-radius:8px" />\
      <div>\
        <div style="font-weight:600;margin-bottom:6px">' + ach.short + '</div>\
        <div style="font-size:13px;color:rgba(255,255,255,0.85)">' + (ach.description || 'No extended description provided.') + '</div>\
      </div>\
    </div>\
    <div style="margin-top:10px;font-size:12px;color:rgba(255,255,255,0.65)">State: ' + ach.state + '</div>\
  ';
  holo.classList.remove('hidden');
  holo.setAttribute('aria-hidden','false');
  document.getElementById('holo-complete').dataset.id = ach.id;
}

function closeHolo(){
  document.getElementById('holo').classList.add('hidden');
  document.getElementById('holo').setAttribute('aria-hidden','true');
  // camera returns slowly
  setTimeout(function(){ cameraTransform(window.innerWidth/2, window.innerHeight/2, 1, false); }, 240);
}

function completeFromHolo(){
  const id = document.getElementById('holo-complete').dataset.id;
  if(!id) return;
  markComplete(id);
  closeHolo();
  // refresh UI visuals briefly
  document.getElementById('planets').innerHTML='';
  document.getElementById('orbits').innerHTML='';
  createOrbitsAndPlanets();
}

function closeZoom(){
  document.getElementById('zoom-panel').classList.add('hidden');
  cameraTransform(window.innerWidth/2, window.innerHeight/2, 1, false);
  zoomedCluster = null;
}

// mark complete and apply junction logic
function markComplete(id){
  const item = achievements.find(a=>a.id===id);
  if(item){
    item.state = 'completed';
    // find cluster nodes
    const cluster = item.cluster;
    const nodes = achievements.filter(a=>a.cluster===cluster);
    // if all nodes in this cluster completed, unlock first node in next cluster
    if(nodes.every(function(n){ return n.state==='completed'; })){
      const nextFirst = achievements.find(function(a){ return a.cluster===cluster+1 && a.order===0; });
      if(nextFirst) nextFirst.state = 'available';
    }
    localStorage.setItem('achievements', JSON.stringify(achievements));
  }
}

function playHoverSound(){ const s = new Audio(ASSETS.hoverSound); s.volume=0.5; s.play().catch(()=>{}); }

// Admin UI functions
function openAdmin(){ document.getElementById('admin-modal').classList.remove('hidden'); document.getElementById('admin-msg').textContent=''; }
function closeAdmin(){ document.getElementById('admin-modal').classList.add('hidden'); document.getElementById('admin-editor').classList.add('hidden'); document.getElementById('admin-login').classList.remove('hidden'); }
function adminUnlock(){
  const pass = document.getElementById('admin-pass').value;
  if(pass === CONFIG.adminPassword){
    document.getElementById('admin-msg').textContent = 'Unlocked';
    document.getElementById('admin-login').classList.add('hidden');
    document.getElementById('admin-editor').classList.remove('hidden');
    document.getElementById('admin-json').value = JSON.stringify(achievements, null, 2);
  } else {
    document.getElementById('admin-msg').textContent = 'Wrong password';
  }
}
function adminSave(){
  try{
    const parsed = JSON.parse(document.getElementById('admin-json').value);
    achievements = parsed;
    localStorage.setItem('achievements', JSON.stringify(achievements));
    document.getElementById('admin-msg').textContent = 'Saved to localStorage';
    // refresh UI
    document.getElementById('planets').innerHTML='';
    document.getElementById('orbits').innerHTML='';
    createOrbitsAndPlanets();
  }catch(e){
    document.getElementById('admin-msg').textContent = 'JSON parse error';
  }
}

function downloadJSON(){
  const blob = new Blob([JSON.stringify(achievements, null, 2)], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'achievements.json'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

// simple helper to persist initial default structure if no file
(function tryPersistInit(){
  const saved = localStorage.getItem('achievements');
  if(!saved){
    // if we fetched achievements from file, we have them; if not, generated earlier
    localStorage.setItem('achievements', JSON.stringify(achievements));
  }
})();
