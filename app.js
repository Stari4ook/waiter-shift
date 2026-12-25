const $ = id => document.getElementById(id);
const today = new Date();
$('shiftDate').value = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
let shifts = JSON.parse(localStorage.getItem('waiter-shifts-v1') || '[]');
let settings = JSON.parse(localStorage.getItem('waiter-settings-v1') || '{"rate":6,"currency":"€"}');
$('hourlyRate').value = settings.rate;
$('currency').value = settings.currency;
const money = n => `${$('currency').value}${Number(n||0).toFixed(2)}`;
const duration = (start,end) => {let [sh,sm]=start.split(':').map(Number),[eh,em]=end.split(':').map(Number);let mins=eh*60+em-(sh*60+sm);if(mins<=0)mins+=1440;return mins};
const fmtTime = mins => `${Math.floor(mins/60)} ч ${String(mins%60).padStart(2,'0')} мин`;
function currentCalc(){const mins=duration($('startTime').value||'10:00',$('endTime').value||'22:00');return {mins,pay:mins/60*Number($('hourlyRate').value||0)}}
function preview(){const c=currentCalc();$('preview').innerHTML=`Продолжительность: <b>${fmtTime(c.mins)}</b><span>Зарплата за смену: <b>${money(c.pay)}</b></span>`}
function save(){localStorage.setItem('waiter-shifts-v1',JSON.stringify(shifts));localStorage.setItem('waiter-settings-v1',JSON.stringify(settings));$('status').textContent='Сохранено ✓'}
function render(){
 const totalMin=shifts.reduce((a,s)=>a+s.mins,0), wages=shifts.reduce((a,s)=>a+s.pay,0), actual=shifts.reduce((a,s)=>a+s.actual,0);
 $('totalHours').textContent=fmtTime(totalMin);$('totalWages').textContent=money(wages);$('totalActual').textContent=money(actual);
 const list=$('shiftList'); if(!shifts.length){list.innerHTML='<div class="empty">Пока смен нет. Добавь первую выше 👆</div>';return}
 list.innerHTML=shifts.slice().sort((a,b)=>b.date.localeCompare(a.date)||b.created-a.created).map(s=>`
 <article class="shift-card"><div class="shift-head"><div><div class="shift-date">${new Date(s.date+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'})}</div><div class="shift-time">${s.start} – ${s.end} · ${fmtTime(s.mins)}</div></div><div class="shift-pay">${money(s.pay)}</div></div>
 <div class="shift-stats"><div><span>Личные чаевые</span><b>${money(s.personal)}</b></div><div><span>Получил на руки</span><b>${money(s.actual)}</b></div><div><span>Зарплата</span><b>${money(s.pay)}</b></div></div>${s.note?`<div class="shift-note">${escapeHtml(s.note)}</div>`:''}<button class="delete" data-delete="${s.id}">Удалить смену</button></article>`).join('');
 list.querySelectorAll('[data-delete]').forEach(btn=>btn.addEventListener('click',()=>{if(confirm('Удалить эту смену?')){shifts=shifts.filter(s=>s.id!==btn.dataset.delete);save();render()}}));
}
function escapeHtml(v){return v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
['startTime','endTime','hourlyRate','currency'].forEach(id=>$(id).addEventListener('input',()=>{if(id==='hourlyRate'||id==='currency'){settings={rate:Number($('hourlyRate').value||0),currency:$('currency').value};save();render()}preview()}));
$('shiftForm').addEventListener('submit',e=>{e.preventDefault();const c=currentCalc();shifts.push({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),date:$('shiftDate').value,start:$('startTime').value,end:$('endTime').value,mins:c.mins,pay:c.pay,personal:Number($('personalTips').value||0),actual:Number($('actualTips').value||0),note:$('note').value.trim(),created:Date.now()});save();render();$('personalTips').value='0';$('actualTips').value='0';$('note').value='';$('shiftDate').value=new Date().toISOString().slice(0,10)});
$('exportBtn').addEventListener('click',()=>{const rows=[['Дата','Начало','Окончание','Часы','Зарплата','Личные чаевые','Фактически получил','Заметка'],...shifts.map(s=>[s.date,s.start,s.end,(s.mins/60).toFixed(2),s.pay.toFixed(2),s.personal.toFixed(2),s.actual.toFixed(2),s.note])];const csv='\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(';')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='moi-smeny.csv';a.click();URL.revokeObjectURL(a.href)});
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
preview();render();