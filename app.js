const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2,'0');
const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseDate = key => { const [y,m,d]=key.split('-').map(Number); return new Date(y,m-1,d,12); };
const monthKey = key => key.slice(0,7);
const monthLabel = key => parseDate(key+'-01').toLocaleDateString('ru-RU',{month:'long',year:'numeric'});
const fmtDate = key => parseDate(key).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
const todayKey = dateKey(new Date());
const safeParse = (key, fallback) => { try { const v=JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; } };
let shifts = safeParse('waiter-shifts-v1', []);
let schedule = safeParse('waiter-schedule-v1', {});
if (!Array.isArray(shifts)) shifts=[];
if (!schedule || typeof schedule!=='object' || Array.isArray(schedule)) schedule={};
const APP_VERSION='4.0.0', BUILD_NUMBER='400', ARCHIVE_SCHEMA=3;
const makeId = () => (globalThis.crypto?.randomUUID?.() || `ws-${Date.now()}-${Math.random().toString(36).slice(2,10)}`);
const validDateKey = v => { if(typeof v!=='string'||!/^\\d{4}-\\d{2}-\\d{2}$/.test(v))return false; const [y,m,d]=v.split('-').map(Number); const x=new Date(y,m-1,d); return x.getFullYear()===y&&x.getMonth()===m-1&&x.getDate()===d; };
const validTime = v => typeof v==='string' && /^(?:[01]\\d|2[0-3]):[0-5]\\d$/.test(v);
const legacyFingerprint = s => [s.date,s.start,s.end,Number(s.personal||0),Number(s.actual||0),String(s.note||'').trim()].join('|');
function normalizeShift(s, assignId=true){
 if(!s || typeof s!=='object' || Array.isArray(s)) throw Error('В архиве найдена некорректная запись смены.');
 if(!validDateKey(s.date) || !validTime(s.start) || !validTime(s.end)) throw Error('У смены неверная дата или время.');
 const personal=Number(s.personal??0), actual=Number(s.actual??0);
 if(!Number.isFinite(personal)||personal<0||!Number.isFinite(actual)||actual<0) throw Error('Чаевые должны быть неотрицательными числами.');
 if(s.note!=null && typeof s.note!=='string') throw Error('Некорректная заметка в смене.');
 const id=(typeof s.id==='string'||typeof s.id==='number') && String(s.id).trim()?String(s.id):null;
 return {id:id||(assignId?makeId():null),date:s.date,start:s.start,end:s.end,mins:minsBetween(s.start,s.end),personal,actual,note:String(s.note||''),created:Number.isFinite(Number(s.created))?Number(s.created):Date.now()};
}
function normalizeSchedule(value){
 if(!value || typeof value!=='object' || Array.isArray(value)) throw Error('Некорректный календарь графика.');
 const out={};
 for(const [key,val] of Object.entries(value)){
  const date=key.endsWith('__missed')?key.slice(0,-8):key;
  if(!validDateKey(date) || typeof val!=='boolean') throw Error('В архиве найдена некорректная отметка графика.');
  if(val) out[key]=true;
 }
 return out;
}
shifts=shifts.filter(s=>s&&typeof s==='object').map(s=>{try{return normalizeShift(s,true)}catch{return null}}).filter(Boolean);
schedule=(()=>{try{return normalizeSchedule(schedule)}catch{return {}}})();
if(shifts.length) { localStorage.setItem('waiter-shifts-v1',JSON.stringify(shifts)); localStorage.setItem('waiter-schedule-v1',JSON.stringify(schedule)); }
let calendarMonth = todayKey.slice(0,7), scheduleMonth = todayKey.slice(0,7), selectedDate=todayKey, editingId=null;
let activeTab='home', homeMonth=todayKey.slice(0,7), statMonth=todayKey.slice(0,7), compareA='', compareB='';
const money = n => `${Math.round(Number(n)||0).toLocaleString('ru-RU')} ₽`;
const minsBetween = (a,b) => {const [h1,m1]=a.split(':').map(Number),[h2,m2]=b.split(':').map(Number);let n=h2*60+m2-(h1*60+m1);if(n<=0)n+=1440;return n;};
const durationText = n => `${Math.floor(n/60)} ч ${String(n%60).padStart(2,'0')} мин`;
const shiftMins = s => Number(s.mins)||minsBetween(s.start,s.end);
const getShift = key => shifts.find(s=>s.date===key);
const planned = key => schedule[key]===true;
const missed = key => schedule[key+'__missed']===true;
const saveAll = () => {
 try{
  localStorage.setItem('waiter-shifts-v1',JSON.stringify(shifts));
  localStorage.setItem('waiter-schedule-v1',JSON.stringify(schedule));
  $('saveStatus').textContent='Сохранено';
  return true;
 }catch(err){
  $('saveStatus').textContent='Ошибка сохранения';
  console.error('Waiter Shift storage error',err);
  alert('Не удалось сохранить данные в браузере. Проверь свободное место и настройки хранения сайта.');
  return false;
 }
};
const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function monthStats(key){
 const arr=shifts.filter(s=>monthKey(s.date)===key);
 return {personal:arr.reduce((a,s)=>a+Number(s.personal||0),0),actual:arr.reduce((a,s)=>a+Number(s.actual||0),0),hours:arr.reduce((a,s)=>a+shiftMins(s),0)/60,count:arr.length};
}
function renderHome(){
 const st=monthStats(homeMonth), diff=st.actual-st.personal;
 $('monthName').textContent=monthLabel(homeMonth);
 $('difference').textContent=(diff>0?'+':diff<0?'−':'')+money(Math.abs(diff));
 $('difference').className='difference '+(diff>0?'positive':diff<0?'negative':'neutral');
 $('differenceMood').textContent=diff>0?'😊 Фактические чаевые выше личных':diff<0?'😔 Фактические чаевые ниже личных':'😐 Личные и фактические чаевые совпадают';
 $('personalMonth').textContent=money(st.personal);$('actualMonth').textContent=money(st.actual);$('hoursMonth').textContent=`${st.hours.toFixed(1).replace('.',',')} ч`;
 $('toggleDetails').textContent=$('monthDetails').classList.contains('hidden')?'Показать суммы и часы ↓':'Скрыть суммы и часы ↑';
 renderCalendar();renderSelected();renderHistory();
}
function renderCalendar(){
 const [y,m]=calendarMonth.split('-').map(Number), first=new Date(y,m-1,1), offset=(first.getDay()+6)%7, count=new Date(y,m,0).getDate();
 $('calendarLabel').textContent=monthLabel(calendarMonth);
 let html='';for(let i=0;i<offset;i++)html+='<span class="blank"></span>';
 for(let d=1;d<=count;d++){const key=`${y}-${pad(m)}-${pad(d)}`,s=getShift(key);let cls='cal-day';if(key===todayKey)cls+=' today';if(key===selectedDate)cls+=' selected';if(s)cls+=' completed';else if(missed(key))cls+=' missed';else if(planned(key))cls+=' planned';html+=`<button class="${cls}" data-date="${key}">${d}${s||missed(key)||planned(key)?'<i></i>':''}</button>`;}
 $('calendar').innerHTML=html;
 $('calendar').querySelectorAll('[data-date]').forEach(b=>b.onclick=()=>{selectedDate=b.dataset.date;renderCalendar();renderSelected();});
}
function renderSelected(){
 const s=getShift(selectedDate),p=planned(selectedDate),m=missed(selectedDate);let html=`<div class="selected-heading">${fmtDate(selectedDate)}</div>`;
 if(s) html+=`<p class="muted">${s.start}–${s.end} · ${durationText(shiftMins(s))}</p><div class="selected-metrics"><span>Личные <b>${money(s.personal)}</b></span><span>Фактические <b>${money(s.actual)}</b></span><span>Разница <b>${money(Number(s.actual||0)-Number(s.personal||0))}</b></span></div><button class="soft-btn" id="editSelected">Редактировать смену</button>`;
 else if(m) html+=`<p class="negative-text">Смена отмечена как пропущенная.</p><div class="actions"><button class="soft-btn" id="undoMissed">Отменить пропуск</button><button class="primary-btn" id="addSelected">Добавить смену</button></div>`;
 else if(p) html+=`<p class="planned-text">Запланированный рабочий день. Смена ещё не заполнена.</p><div class="actions"><button class="primary-btn" id="addSelected">Заполнить смену</button><button class="missed-btn" id="markSelectedMissed">Отметить пропущенной</button></div>`;
 else html+=`<p class="muted">Нет запланированной смены.</p><button class="primary-btn" id="addSelected">Добавить смену</button>`;
 $('selectedDay').innerHTML=html;
 $('editSelected')?.addEventListener('click',()=>openForm(selectedDate,true));
 $('addSelected')?.addEventListener('click',()=>openForm(selectedDate));
 $('markSelectedMissed')?.addEventListener('click',()=>{if(getShift(selectedDate))return;schedule[selectedDate+'__missed']=true;saveAll();renderHome();});
 $('undoMissed')?.addEventListener('click',()=>{delete schedule[selectedDate+'__missed'];saveAll();renderHome();});
}
function renderHistory(){
 const list=$('history');const arr=[...shifts].sort((a,b)=>b.date.localeCompare(a.date));
 if(!arr.length){list.innerHTML='<p class="empty">Смен пока нет. Добавь первую.</p>';return;}
 list.innerHTML=arr.map(s=>{const delta=Number(s.actual||0)-Number(s.personal||0);return `<article class="history-card"><div class="history-top"><div><b>${fmtDate(s.date)}</b><small>${s.start}–${s.end} · ${durationText(shiftMins(s))}</small></div><span>${money(s.actual)}<small class="history-delta ${delta>0?'positive':delta<0?'negative':'neutral'}">Разница ${delta>0?'+':delta<0?'−':''}${money(Math.abs(delta))}</small></span></div><div class="history-bottom">Личные ${money(s.personal)} · Фактические ${money(s.actual)}</div><div class="actions"><button class="soft-btn" data-edit="${esc(s.id)}">Изменить</button><button class="delete-btn" data-delete="${esc(s.id)}">Удалить</button></div></article>`}).join('');
 list.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{const s=shifts.find(x=>String(x.id)===b.dataset.edit);if(s){switchTab('home');openForm(s.date,true);}});
 list.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>{if(confirm('Удалить эту смену?')){shifts=shifts.filter(x=>String(x.id)!==b.dataset.delete);saveAll();renderHome();renderStats();}});
}
function openForm(key,edit=false){
 const s=edit?getShift(key):null;editingId=s?.id??null;
 $('shiftDate').value=s?.date||key;$('startTime').value=s?.start||'11:00';$('endTime').value=s?.end||'23:00';
 $('personalTips').value=s?.personal??'';$('actualTips').value=s?.actual??'';$('note').value=s?.note||'';
 $('formTitle').textContent=edit?'Редактировать смену':'Новая смена';$('cancelEdit').classList.toggle('hidden',!edit);
 $('shiftFormWrap').classList.remove('hidden');$('shiftFormWrap').scrollIntoView({behavior:'smooth',block:'start'});preview();syncAllQuickTimes();
}
function closeForm(){$('shiftFormWrap').classList.add('hidden');editingId=null;}
function preview(){$('durationPreview').textContent='Продолжительность: '+durationText(minsBetween($('startTime').value||'11:00',$('endTime').value||'23:00'));}
function renderSchedule(){
 const [y,m]=scheduleMonth.split('-').map(Number),first=new Date(y,m-1,1),off=(first.getDay()+6)%7,n=new Date(y,m,0).getDate();$('scheduleLabel').textContent=monthLabel(scheduleMonth);
 let h='';for(let i=0;i<off;i++)h+='<span class="blank"></span>';for(let d=1;d<=n;d++){let k=`${y}-${pad(m)}-${pad(d)}`;h+=`<button class="schedule-day ${planned(k)?'on':''}" data-schedule="${k}">${d}</button>`;}
 $('scheduleCalendar').innerHTML=h;$('scheduleCalendar').querySelectorAll('[data-schedule]').forEach(b=>b.onclick=()=>{let k=b.dataset.schedule;if(planned(k))delete schedule[k];else{schedule[k]=true;delete schedule[k+'__missed'];}saveAll();renderSchedule();renderHome();});
}
function monthRangeKeys(){
 const dated=shifts.map(s=>monthKey(s.date)).filter(Boolean).sort();
 const start=dated[0]||todayKey.slice(0,7), end=todayKey.slice(0,7);
 const [sy,sm]=start.split('-').map(Number),[ey,em]=end.split('-').map(Number);
 let cur=new Date(sy,sm-1,1),last=new Date(ey,em-1,1),out=[];
 while(cur<=last&&out.length<120){out.push(`${cur.getFullYear()}-${pad(cur.getMonth()+1)}`);cur.setMonth(cur.getMonth()+1);}
 [statMonth,compareA,compareB].filter(Boolean).forEach(k=>{if(!out.includes(k))out.push(k);});
 return out.sort();
}
function renderStats(){
 const keys=monthRangeKeys();
 $('statsMonth').textContent=monthLabel(statMonth);
 const st=monthStats(statMonth),diff=st.actual-st.personal;
 $('statPersonal').textContent=money(st.personal);$('statActual').textContent=money(st.actual);
 $('statDiff').textContent=(diff>0?'+':diff<0?'−':'')+money(Math.abs(diff));
 $('statDiff').className='stats-total '+(diff>0?'positive-text':diff<0?'negative-text':'neutral-text');
 $('statHours').textContent=st.hours.toFixed(1).replace('.',',')+' ч';$('statCount').textContent=st.count;
 const recent=keys.slice(-6),max=Math.max(1,...recent.flatMap(k=>{let x=monthStats(k);return [x.personal,x.actual]}));
 $('bars').innerHTML=recent.map(k=>{let x=monthStats(k);return `<div class="bar-group"><div class="bars"><i class="bar personal-bar" title="Личные: ${money(x.personal)}" style="height:${Math.max(3,x.personal/max*100)}%"></i><i class="bar actual-bar" title="Фактические: ${money(x.actual)}" style="height:${Math.max(3,x.actual/max*100)}%"></i></div><small>${parseDate(k+'-01').toLocaleDateString('ru-RU',{month:'short'})}</small></div>`;}).join('')||'<p class="muted">Данные появятся после первых смен.</p>';
 if(!compareA)compareA=keys.length>1?keys[keys.length-2]:statMonth;
 if(!compareB)compareB=statMonth;
 const opts=keys.map(k=>`<option value="${k}">${monthLabel(k)}</option>`).join('');
 $('compareA').innerHTML=opts;$('compareB').innerHTML=opts;
 $('compareA').value=keys.includes(compareA)?compareA:statMonth;
 $('compareB').value=keys.includes(compareB)?compareB:statMonth;
 compareA=$('compareA').value;compareB=$('compareB').value;
 $('compareALabel').textContent=monthLabel(compareA);$('compareBLabel').textContent=monthLabel(compareB);
 const a=monthStats(compareA),b=monthStats(compareB);
 $('compareRows').innerHTML=[
  ['Личные чаевые',money(a.personal),money(b.personal)],
  ['Фактические чаевые',money(a.actual),money(b.actual)],
  ['Разница чаевых',money(a.actual-a.personal),money(b.actual-b.personal)],
  ['Отработанные часы',a.hours.toFixed(1).replace('.',',')+' ч',b.hours.toFixed(1).replace('.',',')+' ч'],
  ['Количество смен',String(a.count),String(b.count)]
 ].map(([label,av,bv])=>`<div class="compare-row"><span>${label}</span><b>${av}</b><b>${bv}</b></div>`).join('');
}
function switchTab(tab){activeTab=tab;document.querySelectorAll('.tab-page').forEach(p=>p.classList.toggle('active',p.id==='page-'+tab));document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));if(tab==='stats')renderStats();if(tab==='archive')renderArchive();}
function renderArchive(){$('archiveCount').textContent=`Смен в архиве: ${shifts.length}`;$('archiveSchema').textContent=`Формат архива: ${ARCHIVE_SCHEMA}`;}
async function downloadJSON(){
 const data={app:'waiter-shift',schemaVersion:ARCHIVE_SCHEMA,appVersion:APP_VERSION,build:BUILD_NUMBER,createdAt:new Date().toISOString(),shifts:shifts.map(s=>normalizeShift(s,true)),schedule:normalizeSchedule(schedule),settings:{}};
 const filename=`waiter-shift-backup-${new Date().toISOString().replace(/[:.]/g,'-')}.json`;
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
 try{
  const file=new File([blob],filename,{type:'application/json'});
  if(navigator.share && (!navigator.canShare || navigator.canShare({files:[file]}))){
   await navigator.share({files:[file],title:'Waiter Shift: резервная копия'});
   if($('backupStatus'))$('backupStatus').textContent='Архив подготовлен. Выбери «Сохранить в Файлы» или другое место.';
   return;
  }
 }catch(err){
  if(err?.name==='AbortError')return;
  console.warn('Share sheet unavailable, using download fallback',err);
 }
 try{
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=filename;a.style.display='none';document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
  if($('backupStatus'))$('backupStatus').textContent='Файл архива подготовлен для скачивания.';
 }catch(err){
  if($('backupStatus'))$('backupStatus').textContent='Не удалось создать файл. Попробуй другой браузер.';
  alert('Браузер не смог подготовить файл архива: '+(err?.message||'ошибка'));
 }
}
function importJSON(file,mode){
 const r=new FileReader();
 r.onload=()=>{
  try{
   const d=JSON.parse(r.result);
   if(!d||typeof d!=='object'||Array.isArray(d)||d.app!=='waiter-shift')throw Error('Это не архив Waiter Shift.');
   const version=Number(d.schemaVersion||2);
   if(!Number.isInteger(version)||version<2||version>ARCHIVE_SCHEMA)throw Error('Версия архива не поддерживается.');
   if(!Array.isArray(d.shifts))throw Error('В архиве отсутствует список смен.');
   if(!d.schedule||typeof d.schedule!=='object'||Array.isArray(d.schedule))throw Error('В архиве отсутствует график.');
   if(version>=3 && (d.settings==null||typeof d.settings!=='object'||Array.isArray(d.settings)))throw Error('Некорректный раздел настроек.');
   const incoming=d.shifts.map(s=>normalizeShift(s,true));
   const seenIds=new Set();
   incoming.forEach(s=>{if(seenIds.has(String(s.id)))throw Error('В архиве повторяется ID смены.');seenIds.add(String(s.id));});
   const incomingSchedule=normalizeSchedule(d.schedule);
   const incomingSettings=version>=3?d.settings:{};
   if(mode==='replace'){
    shifts=incoming;schedule=incomingSchedule;
   }else{
    const ids=new Set(shifts.map(s=>String(s.id)));
    const fingerprints=new Set(shifts.map(legacyFingerprint));
    incoming.forEach(s=>{
     const fp=legacyFingerprint(s);
     if(!ids.has(String(s.id))&&!fingerprints.has(fp)){shifts.push(s);ids.add(String(s.id));fingerprints.add(fp);}
    });
    schedule={...schedule,...incomingSchedule};
   }
   saveAll();renderHome();renderStats();renderArchive();
   alert(mode==='replace'?'Архив восстановлен. Текущие данные заменены.':'Архив объединён. Совпадающие записи не добавлялись.');
  }catch(e){alert('Не удалось восстановить архив: '+(e?.message||'ошибка формата'));}
 };
 r.onerror=()=>alert('Не удалось прочитать выбранный файл.');
 r.readAsText(file);
}
$('shiftForm').addEventListener('submit',e=>{
 e.preventDefault();
 try{
  const date=$('shiftDate').value,start=$('startTime').value,end=$('endTime').value;
  if(!date||!start||!end){alert('Заполни дату, время прихода и ухода.');return;}
  const personal=Number($('personalTips').value||0),actual=Number($('actualTips').value||0);
  if(!Number.isFinite(personal)||personal<0||!Number.isFinite(actual)||actual<0){alert('Чаевые должны быть неотрицательными числами.');return;}
  const item={id:editingId||makeId(),date,start,end,mins:minsBetween(start,end),personal,actual,note:$('note').value.trim(),created:Date.now()};
  const previous=shifts;
  if(editingId)shifts=shifts.map(s=>String(s.id)===String(editingId)?item:s);
  else shifts=[...shifts,item];
  const oldSchedule={...schedule};delete schedule[date+'__missed'];
  if(!saveAll()){shifts=previous;schedule=oldSchedule;return;}
  selectedDate=date;calendarMonth=monthKey(date);homeMonth=monthKey(date);
  closeForm();renderHome();renderStats();renderArchive();
  if(!editingId)offerBackup();
 }catch(err){console.error('Shift save failed',err);alert('Не удалось сохранить смену: '+(err?.message||'неизвестная ошибка'));}
});
function offerBackup(){
 const offer=$('backupOffer');if(!offer)return;
 offer.classList.remove('hidden');
 offer.scrollIntoView({behavior:'smooth',block:'nearest'});
}
function syncQuickTimeSelection(target){
 const input=$(target);
 document.querySelectorAll(`[data-time-target="${target}"]`).forEach(btn=>{
  const selected=btn.dataset.time===input.value;
  btn.classList.toggle('selected-time',selected);btn.classList.toggle('is-selected',selected);
  btn.setAttribute('aria-pressed',selected?'true':'false');
 });
}
function syncAllQuickTimes(){syncQuickTimeSelection('startTime');syncQuickTimeSelection('endTime');}
$('backupOfferBtn')?.addEventListener('click',()=>downloadJSON());$('dismissBackupOffer')?.addEventListener('click',()=> $('backupOffer').classList.add('hidden'));
$('cancelEdit').onclick=closeForm;
$('startTime').oninput=()=>{preview();syncQuickTimeSelection('startTime');};
$('endTime').oninput=()=>{preview();syncQuickTimeSelection('endTime');};
document.querySelectorAll('[data-time-target]').forEach(btn=>btn.addEventListener('click',()=>{
 const input=$(btn.dataset.timeTarget);input.value=btn.dataset.time;
 input.dispatchEvent(new Event('input',{bubbles:true}));syncQuickTimeSelection(btn.dataset.timeTarget);
}));
$('calendarPrev').onclick=()=>{let d=parseDate(calendarMonth+'-01');d.setMonth(d.getMonth()-1);calendarMonth=monthKey(dateKey(d));renderCalendar();};
$('calendarNext').onclick=()=>{let d=parseDate(calendarMonth+'-01');d.setMonth(d.getMonth()+1);calendarMonth=monthKey(dateKey(d));renderCalendar();};
$('homeMonthPrev').onclick=()=>{let d=parseDate(homeMonth+'-01');d.setMonth(d.getMonth()-1);homeMonth=monthKey(dateKey(d));renderHome();};
$('homeMonthNext').onclick=()=>{let d=parseDate(homeMonth+'-01');d.setMonth(d.getMonth()+1);homeMonth=monthKey(dateKey(d));renderHome();};
$('statsPrev').onclick=()=>{let d=parseDate(statMonth+'-01');d.setMonth(d.getMonth()-1);statMonth=monthKey(dateKey(d));renderStats();};
$('statsNext').onclick=()=>{let d=parseDate(statMonth+'-01');d.setMonth(d.getMonth()+1);statMonth=monthKey(dateKey(d));renderStats();};
$('schedulePrev').onclick=()=>{let d=parseDate(scheduleMonth+'-01');d.setMonth(d.getMonth()-1);scheduleMonth=monthKey(dateKey(d));renderSchedule();};
$('scheduleNext').onclick=()=>{let d=parseDate(scheduleMonth+'-01');d.setMonth(d.getMonth()+1);scheduleMonth=monthKey(dateKey(d));renderSchedule();};
$('toggleDetails').onclick=()=>{$('monthDetails').classList.toggle('hidden');$('toggleDetails').textContent=$('monthDetails').classList.contains('hidden')?'Показать суммы и часы ↓':'Скрыть суммы и часы ↑';};
$('toggleSchedule').onclick=()=>{$('schedulePanel').classList.toggle('hidden');$('toggleSchedule').textContent=$('schedulePanel').classList.contains('hidden')?'График работы ＋':'Свернуть график работы −';};
$('exportCSV').onclick=()=>{const rows=[['Дата','Начало','Окончание','Минуты','Личные чаевые','Фактические чаевые','Заметка'],...shifts.map(s=>[s.date,s.start,s.end,shiftMins(s),s.personal,s.actual,s.note])];const csv='\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='waiter-shift.csv';a.click();};
$('backupBtn').addEventListener('click',()=>downloadJSON());$('restoreReplace').onclick=()=>$('restoreFile').click();$('restoreMerge').onclick=()=>{$('restoreMode').value='merge';$('restoreFile').click();};$('restoreReplace').addEventListener('click',()=>{$('restoreMode').value='replace';});
$('restoreFile').onchange=e=>{const f=e.target.files[0];if(f)importJSON(f,$('restoreMode').value);e.target.value='';};
$('compareA').onchange=e=>{compareA=e.target.value;renderStats();};$('compareB').onchange=e=>{compareB=e.target.value;renderStats();};
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));
if('serviceWorker'in navigator){window.addEventListener('load',async()=>{try{const reg=await navigator.serviceWorker.register('./sw.js');if(reg.waiting)$('updateBanner').classList.remove('hidden');reg.addEventListener('updatefound',()=>{const w=reg.installing;w?.addEventListener('statechange',()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)$('updateBanner').classList.remove('hidden');});});setInterval(()=>reg.update().catch(()=>{}),60*60*1000);}catch(e){console.warn('SW registration failed',e);}});navigator.serviceWorker?.addEventListener('controllerchange',()=>location.reload());}
$('applyUpdate').onclick=async()=>{const reg=await navigator.serviceWorker.getRegistration();if(reg?.waiting){reg.waiting.postMessage({type:'SKIP_WAITING'});}else{location.reload();}};
renderHome();renderSchedule();renderStats();renderArchive();preview();
