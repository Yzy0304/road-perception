'use strict';
const $ = selector => document.querySelector(selector);
const all = selector => Array.from(document.querySelectorAll(selector));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const themeButton = $('#theme');
function syncThemeButton() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const label = dark ? '切换至浅色模式' : '切换至深色模式';
  themeButton.title = label;
  themeButton.setAttribute('aria-label', label);
  $('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
}
themeButton.onclick = () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  syncThemeButton();
  try { localStorage.setItem('roadscope.theme', root.dataset.theme); } catch {}
};
syncThemeButton();

function menu(open) {
  $('#nav').classList.toggle('open', open);
  $('.menu').setAttribute('aria-expanded', open);
}
$('.menu').onclick = () => menu(!$('#nav').classList.contains('open'));
document.addEventListener('click', e => { if (!e.target.closest('.menu')) menu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') menu(false); });
const links = all('nav a');
function currentSection() {
  const active = links.filter(a => $(a.hash).getBoundingClientRect().top <= innerHeight * .34).pop();
  for (const a of links) {
    if (a === active) a.setAttribute('aria-current', 'location');
    else a.removeAttribute('aria-current');
  }
}
addEventListener('scroll', currentSection, {passive:true});
currentSection();

for (const dialog of all('dialog')) {
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
}
const movie = $('#movie video');
$('#watch').onclick = () => {
  stop();
  $('#movie').showModal();
  if (movie.ended) movie.currentTime = 0;
  movie.play().catch(() => {});
};
for (const chapter of all('#chapters button')) {
  chapter.onclick = () => {
    movie.currentTime = Number(chapter.dataset.time);
    movie.play().catch(() => {});
  };
}
movie.ontimeupdate = () => {
  const chapters = all('#chapters button');
  const current = chapters.filter(ch => Number(ch.dataset.time) <= movie.currentTime).pop();
  chapters.forEach(ch => ch.setAttribute('aria-pressed', ch === current));
};
$('#movie').onclose = () => movie.pause();
$('#heat').onclick = () => $('#maps').showModal();

function group(selector, change) {
  const buttons = all(selector+' button');
  buttons.forEach((button,i) => button.onclick = () => {
    buttons.forEach(btn => btn.setAttribute('aria-pressed', btn === button));
    change(i);
  });
}

// Each pair comes from a single annotated video frame. Seek inside the
// hold interval of each source frame so both crops and IoUs stay in sync.
const scenes = [
  {file:'showcase', start:2.75,
   centers:[[191,44],[186,68],[168,93],[149,86],[133,102],[126,109],[120,111],[113,115],[143,128]],
   values:[739,771,675,700,619,592,630,684,840],
   hint:'住宅街道中央的泡沫块，在修复后的 9 帧中均被检出。'},
  {file:'showcase', start:11.75,
   centers:[[128,56],[126,110],[132,107],[137,99],[145,46],[152,98],[158,121],[164,127],[170,112]],
   values:[449,721,588,431,559,706,512,421,401],
   hint:'开阔路面的泡沫块与地面颜色相近。修复模型在这 9 帧中均命中。'},
  {file:'pallet', times:[.6,1.6,2.36,3.1,3.83,4.58,5.33,6.1,6.85,7.6,8.36,9.3],
   centers:[[80,75],[83,77],[95,79],[129,79],[129,81],[134,85],[145,85],[151,86],[164,82],[186,88],[213,87],[221,95]],
   original:[583,165,685,475,409,539,412,441,516,530,243,242],
   values:[0,0,0,0,0,0,0,0,0,0,0,38],
   hint:'托盘横跨车道。原始模型命中的 9 帧，修复后全部漏检。'}
];
const source = $('#source'), scrub = $('#scrub'), screens = all('canvas');
let scene, ready = false, frame = 0, zoom = false, timer = null;
function draw() {
  if (!ready || source.readyState < 2 || source.seeking) return;
  screens.forEach((canvas,index) => {
    const c = canvas.getContext('2d');
    const x = index ? 650 : 20;
    // Hand-marked viewing centers on 300px previews, used only for framing.
    const [cx,cy] = scene.centers[frame].map(v => Math.round(v*610/300));
    if (zoom) {
      c.drawImage(source, x+cx-122, 146+cy-70, 244, 141, 0, 0, 610, 352);
    } else {
      c.drawImage(source, x, 146, 610, 352, 0, 0, 610, 352);
      c.save();
      c.translate(cx,cy);
      c.lineWidth = 1.5;
      c.strokeStyle = 'rgba(255,255,255,.9)';
      c.shadowBlur = 3;
      c.shadowColor = '#000';
      const width = scene.original ? 55 : 32;
      for (const h of [-1,1]) for (const v of [-1,1]) {
        c.beginPath();
        c.moveTo(h*(width-9),v*21);
        c.lineTo(h*width,v*21);
        c.lineTo(h*width,v*12);
        c.stroke();
      }
      c.restore();
    }
    const iou = (index ? scene.values[frame] : scene.original?.[frame] || 0)/1000;
    all('.status')[index].innerHTML = '<span class="'+(iou>=.25?'yes':'')+'">'+
      (iou>=.25?'命中':'漏检')+'</span>IoU '+iou.toFixed(3);
  });
}
function seek(n) {
  frame = n;
  if (ready) source.currentTime = scene.times ? scene.times[n] : scene.start + n;
  scrub.value = frame;
  scrub.style.setProperty('--pct', frame / +scrub.max * 100 + '%');
  $('#position').textContent = String(frame+1).padStart(2,'0')+' / '+String(scene.values.length).padStart(2,'0');
}
source.onseeked = draw;
source.onerror = () => {
  stop();
  for (const badge of all('.status')) badge.textContent = '视频加载失败';
  $('#hint').textContent = '当前浏览器无法读取此片段，请打开原视频。';
  const a = document.createElement('a');
  a.href = 'assets/'+scene.file+'.mp4';
  a.textContent = '查看视频 ↗';
  $('#hint').append(a);
};
// A local blob also allows accurate seeking on HTTP servers without range support.
const clips = new Map();
async function chooseScene(i) {
  stop();
  source.onloadedmetadata = null;
  scene = scenes[i];
  scrub.max = scene.values.length - 1;
  $('#hint').textContent = scene.hint;
  const path = 'assets/'+scene.file+'.mp4';
  ready = false;
  seek(0);
  for (const canvas of screens) canvas.getContext('2d').clearRect(0,0,610,352);
  for (const badge of all('.status')) badge.textContent = '加载中…';
  try {
    if (!clips.has(path)) clips.set(path, fetch(path).then(res => {
      if (!res.ok) throw new Error('Video unavailable');
      return res.blob();
    }).then(blob => URL.createObjectURL(blob)));
    const url = await clips.get(path);
    if (scene !== scenes[i]) return;
    const start = () => { ready = true; seek(frame); };
    if (source.src === url && source.readyState >= 1) start();
    else {
      source.onloadedmetadata = start;
      source.src = url;
      source.load();
    }
  } catch {
    clips.delete(path);
    if (scene === scenes[i]) source.onerror();
  }
}
group('#scenes', chooseScene);
function stop() {
  clearInterval(timer);
  timer = null;
  $('#toggle use').setAttribute('href','#play');
  $('#toggle').setAttribute('aria-label','播放');
}
$('#toggle').onclick = () => {
  if (timer) return stop();
  if (frame === +scrub.max) seek(0);
  $('#toggle use').setAttribute('href','#pause');
  $('#toggle').setAttribute('aria-label','暂停');
  timer = setInterval(() => {
    if (!ready || source.seeking || source.readyState < 2) return;
    if (frame === +scrub.max) return stop();
    seek(frame+1);
  }, 1000);
};
$('#next').onclick = () => { stop(); seek((frame+1)%scene.values.length); };
$('#prev').onclick = () => { stop(); seek((frame+scene.values.length-1)%scene.values.length); };
scrub.oninput = () => { stop(); seek(+scrub.value); };
$('#zoom').onclick = () => {
  zoom = !zoom;
  $('#zoom').setAttribute('aria-pressed',zoom);
  $('#zoom').setAttribute('aria-label',zoom?'还原画面':'放大画面');
  $('#zoom span').textContent = zoom?'还原':'放大';
  draw();
};
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
chooseScene(0);

const groups = [['frozen','冻结模型','var(--baseline)'], ['rank_only','仅排序损失','var(--rank)'], ['one_sided','One-Sided Anchor','var(--green)']];
const fields = [['overall','总体障碍'],['target','泡沫障碍'],['non_target','非目标障碍'],['pallet','托盘']];
function results(split, heldout) {
  const val = (field,k) => split[field][k].mean ?? split[field][k];
  const legend = groups.map(([k,name,c])=>'<span style="--c:'+c+'"><i></i>'+name+'</span>').join('');
  const rates = groups.map(([k])=>val('fpr',k));
  const bars = fields.map(([field,name]) => {
    const rows = groups.map(([k,label,c]) => {
      const pct = val(field,k).toFixed(1)+'%';
      return '<div class="row" style="--c:'+c+'" aria-label="'+label+' '+pct+'" title="'+label+'"><div><i style="width:'+pct+'"></i></div>'+pct+'</div>';
    }).join('');
    return '<div class="metric"><h4>'+name+'召回率<span>n = '+split.counts[field].toLocaleString('en-US')+'</span></h4>'+rows+'</div>';
  }).join('');
  const copy = heldout ?
   '合并 5 个留出场地后，泡沫召回率从 15.6% 升至 41.7%。托盘仅有 17 个实例，结果与官方测试集的变化方向相反。' :
   '仅用排序损失时，泡沫召回率最高。加入单侧约束后，非目标障碍召回率从 71.9% 升到 77.5%，总体召回率达到 77.3%。';
  $('#metrics').innerHTML = '<div class="dataTitle"><div class="legend">'+legend+'</div><p>道路像素误报率 '+Math.min(...rates).toFixed(3)+'% – '+Math.max(...rates).toFixed(3)+'%</p></div><div class="bars">'+bars+'</div><p class="summary">'+copy+'</p>';
}
function training(data) {
  const step = $('#step'), curve = $('#curve');
  let loss = false, max = 20;
  function read() {
    const [n,count,value] = data[+step.value];
    $('#cursor').style.left = n/6+'%';
    $('#cursor').style.setProperty('--y', (1-(loss?value:count)/max)*100+'%');
    $('#reading').textContent = '第 '+n+' 步  ·  '+(loss?'损失 '+value.toFixed(5):'命中 '+count+' / 20');
  }
  function plot() {
    max = loss ? .1 : 20;
    step.min = loss ? 1 : 0;
    $('#high').textContent = max;
    $('#chartTitle').textContent = loss?'训练总损失':'托盘命中数';
    $('#series').textContent = loss?'切换至命中数':'切换至训练损失';
    const points = data.slice(+step.min).map(row=>row[0]+','+(185-row[loss?2:1]*185/max).toFixed(2)).join(' ');
    curve.innerHTML = '<defs><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--green)" stop-opacity=".21"/><stop offset="1" stop-color="var(--green)" stop-opacity=".01"/></linearGradient></defs><polygon points="0,185 '+points+' 600,185" fill="url(#fade)" stroke="none"/><polyline points="'+points+'" stroke="var(--green)" stroke-width="1.5" vector-effect="non-scaling-stroke"/>';
    read();
  }
  $('#series').onclick = () => { loss = !loss; plot(); };
  step.oninput = read;
  step.onpointermove = e => {
    if (e.pointerType !== 'mouse') return;
    step.value = Math.round(e.offsetX/step.clientWidth*600);
    read();
  };
  plot();
}
fetch('assets/metrics.json').then(res=>res.json()).then(data=>{
  group('#splits', i=>results(i?data.heldout_pooled:data.official,i));
  results(data.official,false);
  training(data.training);
}).catch(()=>{
  $('#metrics').textContent = '实验数据加载失败，请刷新页面后重试。';
  $('.chart').hidden = true;
});
if (!reduced.matches) {
  const counters = all('[data-end]');
  const start = performance.now();
  function count(now) {
    const t = Math.min(1, Math.max(0,(now-start)/820));
    for (const node of counters) {
      const n = +node.dataset.end * (1-(1-t)**4);
      node.textContent = n>100 ? Math.round(n).toLocaleString('en-US') : n.toFixed(node.dataset.end==='1.05'?2:1);
    }
    if (t<1) requestAnimationFrame(count);
  }
  requestAnimationFrame(count);
}
