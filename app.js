const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, '0');
const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseDate = key => { const [y,m,d] = key.split('-').map(Number); return new Date(y,m-1,d,12); };
const today = new Date();
let shifts = JSON.parse(localStorage.getItem('waiter-shifts-v1') || '[]');
let schedule = JSON.parse(localStorage.getItem('waiter-schedule-v1') || '{}');
let scheduleMonth = new Date(today.getFullYear(), today.getMonth(), 1);
let calendarMonth = new Date(today.getFullYear(), today.getMonth(), 1);
let selectedDate = dateKey(today);
let editingId = null;

$('shiftDate').value = dateKey(today);
$('startTime').value = '11:00';
$('endTime').value = '23:00';

const duration = (start,end) => {
  const [sh,sm] = start.split(':').map(Number), [eh,em] = end.split(':').map(Number);
  let mins = eh*60+em-(sh*60+sm); if (mins <= 0) mins += 1440; return mins;
};
const fmtTime = mins => `${Math.floor(mins/60)} ч ${String(mins%60).padStart(2,'0')} мин`;
const fmtDate = key => parseDate(key).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
const monthLabel = d => d.toLocaleDateString('ru-RU',{month:'long',year:'numeric'});
const monthKey = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}`;
const saveAll = () => {
  localStorage.setItem('waiter-shifts-v1', JSON.stringify(shifts));
  localStorage.setItem('waiter-schedule-v1', JSON.stringify(schedule));
  $('status').textContent = 'Сохранено ✓';
};
const getShift = key => shifts.find(s => s.date === key);
const isPlanned = key => schedule[key] === true;
const setPlanned = (key, value) => { if (value) schedule[key] = true; else delete schedule[key]; };

function preview() {
  const mins = duration($('startTime').value || '11:00', $('endTime').value || '23:00');
  $('preview').innerHTML = `Продолжительность: <b>${fmtTime(mins)}</b>`;
}
function monthGrid(container, month, mode) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay()+6)%7;
  const count = new Date(month.getFullYear(), month.getMonth()+1, 0).getDate();
  let html = '';
  for (let i=0;i<offset;i++) html += '<div class="day blank"></div>';
  for (let day=1;day<=count;day++) {
    const key = `${month.getFullYear()}-${pad(month.getMonth()+1)}-${pad(day)}`;
    const shift = getShift(key), planned = isPlanned(key), missed = schedule[`${key}__missed`] === true;
    const cls = ['day'];
    if (key === dateKey(today)) cls.push('today');
    if (mode === 'schedule') cls.push(planned ? 'planned-day' : 'off-day');
    else if (shift) cls.push('done-day');
    else if (missed) cls.push('missed-day');
    else if (planned) cls.push('planned-day');
    if (key === selectedDate && mode === 'calendar') cls.push('selected');
    const marker = mode === 'calendar' && (shift || planned || missed) ? `<i class="day-mark ${shift?'done':missed?'missed':'planned'}"></i>` : '';
    html += `<button type="button" class="${cls.join(' ')}" data-day="${key}" data-mode="${mode}"><span>${day}</span>${marker}</button>`;
  }
  container.innerHTML = html;
  container.querySelectorAll('[data-day]').forEach(btn => btn.addEventListener('click', () => {
    const key = btn.dataset.day;
    if (mode === 'schedule') {
      setPlanned(key, !isPlanned(key));
      if (!isPlanned(key)) delete schedule[`${key}__missed`];
      saveAll(); renderAll();
    } else {
      selectedDate = key; renderCalendar(); showSelectedDay();
      if (isPlanned(key) && !getShift(key) && !schedule[`${key}__missed`]) openFormForDate(key);
    }
  }));
}
function renderSchedule() {
  $('scheduleMonthLabel').textContent = monthLabel(scheduleMonth);
  monthGrid($('scheduleCalendar'), scheduleMonth, 'schedule');
}
function renderCalendar() {
  $('calendarMonthLabel').textContent = monthLabel(calendarMonth);
  monthGrid($('workCalendar'), calendarMonth, 'calendar');
}
function showSelectedDay() {
  const shift = getShift(selectedDate), planned = isPlanned(selectedDate), missed = schedule[`${selectedDate}__missed`] === true;
  let html = `<b>${fmtDate(selectedDate)}</b>`;
  if (shift) html += `<p>Отработана · ${shift.start}–${shift.end} · ${fmtTime(shift.mins)}<br>Личные чаевые: ${Number(shift.personal||0).toFixed(2)} · Фактически получил: ${Number(shift.actual||0).toFixed(2)}</p><button class="secondary" id="editSelected">Редактировать смену</button>`;
  else if (missed) html += '<p class="red-text">Запланированная смена не состоялась.</p>';
  else if (planned) html += '<p class="yellow-text">Рабочий день по графику. Смена ещё не закрыта.</p><button class="secondary" id="addSelected">Заполнить смену</button>';
  else html += '<p>Выходной или день без запланированной смены.</p><button class="secondary" id="addSelected">Добавить смену на эту дату</button>';
  $('selectedDay').innerHTML = html;
  $('editSelected')?.addEventListener('click', () => openFormForDate(selectedDate, true));
  $('addSelected')?.addEventListener('click', () => openFormForDate(selectedDate));
}
function resetForm() {
  editingId = null;
  $('formTitle').textContent = 'Смена';
  $('saveShiftBtn').textContent = '＋ Сохранить смену';
  $('cancelEdit').classList.add('hidden');
  $('shiftDate').value = dateKey(today);
  $('startTime').value = '11:00'; $('endTime').value = '23:00';
  $('personalTips').value = ''; $('actualTips').value = ''; $('note').value = '';
  updateQuick(); preview();
}
function openFormForDate(key, edit=false) {
  const s = getShift(key);
  if (edit && s) {
    editingId = s.id; $('formTitle').textContent = 'Редактирование смены';
    $('saveShiftBtn').textContent = 'Сохранить изменения'; $('cancelEdit').classList.remove('hidden');
    $('shiftDate').value = s.date; $('startTime').value = s.start; $('endTime').value = s.end;
    $('personalTips').value = s.personal ?? ''; $('actualTips').value = s.actual ?? ''; $('note').value = s.note || '';
  } else {
    editingId = null; $('formTitle').textContent = 'Новая смена';
    $('saveShiftBtn').textContent = '＋ Сохранить смену'; $('cancelEdit').classList.add('hidden');
    $('shiftDate').value = key; $('startTime').value = '11:00'; $('endTime').value = '23:00';
    $('personalTips').value = ''; $('actualTips').value = ''; $('note').value = '';
  }
  updateQuick(); preview(); $('shiftPanel').scrollIntoView({behavior:'smooth',block:'start'});
}
function updateQuick() {
  [['startQuick','startTime'],['endQuick','endTime']].forEach(([wrapId,inputId]) => {
    const val = $(inputId).value;
    $(wrapId).querySelectorAll('[data-time]').forEach(b => b.classList.toggle('active', b.dataset.time === val));
  });
}
function renderList() {
  const list = $('shiftList');
  if (!shifts.length) { list.innerHTML = '<div class="empty">Пока смен нет. Добавь первую выше 👆</div>'; return; }
  list.innerHTML = shifts.slice().sort((a,b)=>b.date.localeCompare(a.date)||((b.created||0)-(a.created||0))).map(s => `
    <article class="shift-card">
      <div class="shift-head"><div><div class="shift-date">${fmtDate(s.date)}</div><div class="shift-time">${s.start} – ${s.end} · ${fmtTime(s.mins)}</div></div><span class="done-tag">Отработана</span></div>
      <div class="shift-stats"><div><span>Личные чаевые</span><b>${Number(s.personal||0).toFixed(2)}</b></div><div><span>Фактически получил</span><b>${Number(s.actual||0).toFixed(2)}</b></div><div><span>Время</span><b>${fmtTime(s.mins)}</b></div></div>
      ${s.note?`<div class="shift-note">${escapeHtml(s.note)}</div>`:''}
      <div class="card-actions"><button class="secondary" data-edit="${s.id}">Изменить</button><button class="delete" data-delete="${s.id}">Удалить</button></div>
    </article>`).join('');
  list.querySelectorAll('[data-edit]').forEach(b=>b.addEventListener('click',()=>openFormForDate(shifts.find(s=>s.id===b.dataset.edit).date,true)));
  list.querySelectorAll('[data-delete]').forEach(b=>b.addEventListener('click',()=>{if(confirm('Удалить эту смену?')){shifts=shifts.filter(s=>s.id!==b.dataset.delete);saveAll();renderAll();}}));
}
function escapeHtml(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function renderAll(){renderSchedule();renderCalendar();showSelectedDay();renderList();}
$('shiftForm').addEventListener('submit',e=>{
  e.preventDefault();
  const date=$('shiftDate').value, start=$('startTime').value, end=$('endTime').value;
  const mins=duration(start,end);
  const item={id:editingId||((crypto.randomUUID&&crypto.randomUUID())||String(Date.now())),date,start,end,mins,personal:Number($('personalTips').value||0),actual:Number($('actualTips').value||0),note:$('note').value.trim(),created:Date.now()};
  if(editingId) shifts=shifts.map(s=>s.id===editingId?item:s); else shifts.push(item);
  delete schedule[`${date}__missed`];
  saveAll(); selectedDate=date; calendarMonth=new Date(parseDate(date).getFullYear(),parseDate(date).getMonth(),1);
  resetForm(); renderAll();
});
$('cancelEdit').addEventListener('click',resetForm);
$('markMissed').addEventListener('click',()=>{
  const key=dateKey(today);
  if(getShift(key)){alert('На сегодня уже есть сохранённая смена.');return;}
  schedule[`${key}__missed`]=true; saveAll(); $('plannedPrompt').classList.add('hidden'); selectedDate=key; renderAll();
});
$('startTime').addEventListener('input',()=>{updateQuick();preview();});
$('endTime').addEventListener('input',()=>{updateQuick();preview();});
[['startQuick','startTime'],['endQuick','endTime']].forEach(([wrapId,inputId])=>{
  $(wrapId).querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{
    if(b.hasAttribute('data-time')) $(inputId).value=b.dataset.time;
    else $(inputId).focus();
    updateQuick();preview();
  }));
});
$('schedulePrev').addEventListener('click',()=>{scheduleMonth.setMonth(scheduleMonth.getMonth()-1);renderSchedule();});
$('scheduleNext').addEventListener('click',()=>{scheduleMonth.setMonth(scheduleMonth.getMonth()+1);renderSchedule();});
$('calendarPrev').addEventListener('click',()=>{calendarMonth.setMonth(calendarMonth.getMonth()-1);renderCalendar();});
$('calendarNext').addEventListener('click',()=>{calendarMonth.setMonth(calendarMonth.getMonth()+1);renderCalendar();});
$('exportBtn').addEventListener('click',()=>{
  const rows=[['Дата','Начало','Окончание','Минуты','Личные чаевые','Фактически получил','Заметка'],...shifts.map(s=>[s.date,s.start,s.end,s.mins,s.personal,s.actual,s.note])];
  const csv='\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='moi-smeny.csv';a.click();URL.revokeObjectURL(a.href);
});
if('serviceWorker' in navigator) window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));

if(isPlanned(dateKey(today)) && !getShift(dateKey(today)) && !schedule[`${dateKey(today)}__missed`]) {
  $('plannedPrompt').classList.remove('hidden');
  openFormForDate(dateKey(today));
} else {
  $('plannedPrompt').classList.add('hidden');
}
renderAll(); preview(); updateQuick();
