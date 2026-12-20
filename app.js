const KEY='zubaan1',DAYS=[0,1,3,7,14],day=()=>Math.floor(Date.now()/864e5);
let words=[],S=JSON.parse(localStorage.getItem(KEY)||'{"cards":{},"xp":0,"streak":0,"last":0}'),shown=false,cur=null;
const save=()=>localStorage.setItem(KEY,JSON.stringify(S));
const $=s=>document.querySelector(s),view=$('#view');
const due=()=>words.filter(w=>(S.cards[w.id]?.due??0)<=day());
function grade(ok){
  const c=S.cards[cur.id]||{box:0};c.box=ok?Math.min(c.box+1,4):0;c.due=day()+(ok?DAYS[c.box]||1:0);S.cards[cur.id]=c;
  if(ok)S.xp+=10;
  if(S.last!==day()){S.streak=S.last===day()-1?S.streak+1:1;S.last=day()}
  save();shown=false;cur=null;go('practice');
}
const T={
learn(){view.innerHTML=`<div class="card"><h2>Welcome!</h2><p>${words.length} words loaded. ${due().length} due for review.</p><p>Lessons and sentence breakdowns come next.</p></div><button class="btn" onclick="go('practice')">Practice now</button>`},
practice(){
  cur=cur||due()[0];
  if(!cur){view.innerHTML='<div class="card"><h2>All caught up 🎉</h2><p>Come back later for more reviews.</p></div>';return}
  view.innerHTML=`<div class="card"><div class="ur">${cur.ur}</div><div class="tr">${cur.urTr}</div>${shown?`<hr><h3>${cur.en}</h3><div class="pa">Punjabi: <span dir="rtl">${cur.pa}</span> (${cur.paTr})</div>`:''}</div>`+
  (shown?`<div class="row"><button class="btn red" onclick="grade(0)">Again</button><button class="btn" onclick="grade(1)">Got it</button></div>`:`<button class="btn grey" onclick="shown=true;go('practice')">Show answer</button>`)},
words(){view.innerHTML=words.map(w=>`<div class="card w"><div><b>${w.en}</b><div class="tr">${w.urTr} · <span class="pa">${w.paTr}</span></div></div><div class="ur" dir="rtl">${w.ur}</div></div>`).join('')},
profile(){view.innerHTML=`<div class="card"><h2>${S.xp} XP · ${S.streak}-day streak</h2><p>Progress is saved on this device. Back it up now and then.</p></div>
<button class="btn" onclick="exp()">Export backup</button><label class="btn grey" style="text-align:center">Import backup<input type="file" hidden accept=".json" onchange="imp(this.files[0])"></label>`}
};
function go(t){document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.t===t));$('#stats').textContent=`🔥${S.streak}  ⭐${S.xp}`;T[t]()}
function exp(){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(S)]));a.download='zubaan-backup.json';a.click()}
async function imp(f){try{const d=JSON.parse(await f.text());if(!d.cards)throw 0;S={cards:d.cards,xp:+d.xp||0,streak:+d.streak||0,last:+d.last||0};save();go('profile')}catch{alert('Not a valid backup file')}}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>go(b.dataset.t));
fetch('data/words.json').then(r=>r.json()).then(w=>{words=w;go('learn')});
navigator.storage?.persist?.();
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
