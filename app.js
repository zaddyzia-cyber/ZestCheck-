
const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const roi = document.getElementById('roi');
const rgbEl = document.getElementById('rgb');
const swatch = document.getElementById('swatch');
const scoreEl = document.getElementById('score');
const statusEl = document.getElementById('status');
const chemistrySel = document.getElementById('chemistry');
const mappingSel = document.getElementById('mapping');
const samplesDiv = document.getElementById('samples');

let stream = null;
let samples = JSON.parse(localStorage.getItem('samps') || '[]');

function saveSamples(){ localStorage.setItem('samps', JSON.stringify(samples)); renderSamples(); }
function renderSamples(){
  if(samples.length===0){ samplesDiv.textContent='No samples saved'; return; }
  let html = '<table style="width:100%;border-collapse:collapse">';
  html += '<tr><th>#</th><th>Time</th><th>R</th><th>G</th><th>B</th><th>H</th><th>Label</th></tr>';
  samples.forEach((s,i)=> html += `<tr><td>${i+1}</td><td>${new Date(s.t).toLocaleString()}</td><td>${s.R}</td><td>${s.G}</td><td>${s.B}</td><td>${s.H}</td><td>${s.label}</td></tr>`);
  html += '</table>';
  samplesDiv.innerHTML = html;
}
renderSamples();

document.getElementById('start').onclick = async ()=>{
  try{
    stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}, audio:false});
    video.srcObject = stream; await video.play();
    loop();
  }catch(e){ alert('Camera blocked or not available: '+e); }
};
document.getElementById('stop').onclick = ()=>{ if(stream){ stream.getTracks().forEach(t=>t.stop()); video.srcObject=null; stream=null; } };

function mean(arr){ return arr.reduce((a,b)=>a+b,0)/arr.length; }
function rgbToHsv(r,g,b){
  r/=255; g/=255; b/=255;
  const max = Math.max(r,g,b), min = Math.min(r,g,b);
  const d = max-min;
  let h=0;
  if(d!==0){
    if(max===r) h = ((g-b)/d)%6;
    else if(max===g) h = (b-r)/d + 2;
    else h = (r-g)/d + 4;
  }
  h = Math.round((h*60+360)%360);
  const s = max===0?0: d/max;
  return {h, s: Math.round(s*100), v: Math.round(max*100)};
}

// Chemistry mapping functions
function anthocyaninScore(h, mapping='standard'){
  // Standard: red (h~0) => Fresh (low score), blue/green (h~180-260) => Spoiled (high score)
  // Map 0..260 -> 0..100 with clamp; then if mapping='inverse' invert score.
  const maxH = 260;
  const s = Math.round(Math.max(0, Math.min(100, (h/maxH)*100)));
  return mapping==='inverse' ? 100 - s : s;
}
function curcuminScore(h, sParam, mapping='standard'){
  // Curcumin: baseline yellow at ~60 => Fresh (low score). As it drifts away (towards red 0 or orange) score increases.
  const dev = Math.min(180, Math.abs(((h+360)%360) - 60));
  const raw = Math.round((dev/180)*100);
  return mapping==='inverse' ? 100 - raw : raw;
}

function computeScoreForCurrent(h, sVal){
  const chem = chemistrySel.value;
  const mapping = mappingSel.value;
  if(chem==='anthocyanin') return anthocyaninScore(h, mapping);
  if(chem==='curcumin') return curcuminScore(h, sVal, mapping);
  const raw = Math.round((h%360)/3.6);
  return mapping==='inverse' ? 100-raw : raw;
}

function statusFromScore(score, freshMax=40, moderateMax=70){
  if(score <= freshMax) return {label:'Fresh', cls:'ok'};
  if(score <= moderateMax) return {label:'Moderately Fresh', cls:'warn'};
  return {label:'Spoiled', cls:'bad'};
}

function loop(){
  if(!stream) return;
  const w = video.videoWidth || 640;
  const h = video.videoHeight || 480;
  canvas.width = w; canvas.height = h;
  ctx.drawImage(video, 0, 0, w, h);
  const size = Number(document.getElementById('roi').value) || 220;
  const x = Math.max(0, (w - size)/2);
  const y = Math.max(0, (h - size)/2);
  const img = ctx.getImageData(x, y, Math.min(size,w), Math.min(size,h)).data;
  const Rs=[], Gs=[], Bs=[];
  for(let i=0;i<img.length;i+=4){ Rs.push(img[i]); Gs.push(img[i+1]); Bs.push(img[i+2]); }
  const R = Math.round(mean(Rs)), G = Math.round(mean(Gs)), B = Math.round(mean(Bs));
  const hsv = rgbToHsv(R,G,B);
  const score = computeScoreForCurrent(hsv.h, hsv.s);
  const st = statusFromScore(score);
  rgbEl.textContent = `R ${R} · G ${G} · B ${B}`;
  swatch.style.background = `rgb(${R},${G},${B})`;
  scoreEl.textContent = score;
  statusEl.textContent = st.label;
  statusEl.className = 'pill ' + st.cls;
  requestAnimationFrame(loop);
}

// Save sample
document.getElementById('save').onclick = ()=>{
  const text = rgbEl.textContent;
  const parts = text.match(/R (\d+) · G (\d+) · B (\d+)/);
  if(!parts) return alert('No reading yet');
  const R = Number(parts[1]), G = Number(parts[2]), B = Number(parts[3]);
  const hsv = rgbToHsv(R,G,B);
  const s = { t: new Date().toISOString(), R, G, B, H: hsv.h, label: 'Unknown' };
  samples.push(s); saveSamples(); alert('Sample saved');
};
document.getElementById('export').onclick = ()=>{
  const header = ['timestamp','R','G','B','H','label'];
  const rows = [header.join(',')].concat(samples.map(r=> [r.t,r.R,r.G,r.B,r.H,r.label].join(',')));
  const blob = new Blob([rows.join('\n')], {type:'text/csv'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'samples.csv'; a.click();
};
document.getElementById('clear').onclick = ()=>{ if(confirm('Clear all samples?')){ samples=[]; saveSamples(); } };

// Helpers used in save/export
function rgbToHsv(r,g,b){
  r/=255; g/=255; b/=255;
  const max = Math.max(r,g,b), min = Math.min(r,g,b);
  const d = max-min; let h=0;
  if(d!==0){ if(max===r) h = ((g-b)/d)%6; else if(max===g) h = (b-r)/d + 2; else h = (r-g)/d + 4; }
  h = Math.round((h*60+360)%360); const s = max===0?0: d/max; return {h, s: Math.round(s*100), v: Math.round(max*100)};
}
