import {courses as baseCourses,Track,formatTime} from './tracks.js?v=3.3.0';
import {THEMES,SOURCES,QUESTIONS,createQuestionDeck,nextQuestion} from './rally-questions.js';
import {createChallenge,stepChallenge,awardAnswer,scoreRun,rocketPose,CANNON_MAX_YAW} from './rally-rules.js?v=3.3.0';
import {createFjordEvents,stepFjordEvents} from './fjord-events.js';
import {createArcadeJuice,stepArcadeJuice,registerAction,registerCrash} from './arcade-juice.js';
const courses=baseCourses.map((course,i)=>({...course,...THEMES[i],region:REGION_ROUTES[i]}));
import {initialState,stepCar,recoverCar,createDemoDriver,BOOST_PAD_CHARGE} from './rally-physics.js?v=3.3.2';
import {World} from './polish-world.js?v=3.3.2';
import {mountMobileControls,touchDevice} from './mobile-controls.js?v=3.4.0';
import {mobileAssist,scoreClass} from './mobile-drive.js?v=3.3.2';
let mobile;
import {RaceAudio} from './rally-audio.js?v=3.3.2';
import {prepareHospitalWorld} from './hso-world.js?v=3.3.2';
import {mountHospitalUI} from './hso-ui.js?v=3.1.0';
import {REGION_ROUTES} from './hso-data.js?v=3.1.0';
import {interpolateState} from './smoothing.js?v=3.1.0';
import {createEncounters,stepEncounters,mascotNames} from './encounters.js?v=3.3.0';
import {loadProgress,rank,completeStage} from './progression.js';
import {createLeaderboard,mountRallyUI,updateRallyUI,updateArcadeUI,setRocketScore} from './rally-ui.js?v=3.3.2';
import {RaceDirector} from './director.js';
import {medalGhost} from './pace-ghost.js';
import {createConferenceRace,conferenceSettings} from './conference-race.js?v=3.4.1';
import {CONFERENCE_RULESET,createStageTelemetry,recordDriving,completeStageTelemetry,scoreConferenceRun,scoreStages} from './run-scoring.js?v=3.4.0';
import {createLocalCupBoard,renderCupResult} from './cup-ui.js';
const conferenceMode=new URLSearchParams(location.search).get('conference')==='1';
const saveKey=conferenceMode?'fjordsprint-conference-v1':'fjordsprint-v1';
const courseRevision='3.3';
document.body.classList.toggle('conference-mode',conferenceMode);
const director=new RaceDirector();
let leaderboard,localCupBoard,challenge=null,fjordEvents=null,arcadeJuice=null,questionDeck,cupRun,stageTelemetry,pointerAim=0;
const stageNames=courses.map(course=>course.name);
const ROCKET_TIMELINE=13.2;
const flightDuration=()=>cupRun&&cupRun.stages.length<stageNames.length?8.8:ROCKET_TIMELINE;
const rocketAge=()=>Math.min(ROCKET_TIMELINE,finishAge*ROCKET_TIMELINE/flightDuration());
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let saved={};try{saved=JSON.parse(localStorage.getItem(saveKey)||'{}');if(!saved||typeof saved!=='object')saved={};}catch{}
const defaults={mobileHelp:touchDevice(),cup:true,volume:.3,music:true,quality:navigator.maxTouchPoints>0?'low':'high',coaching:true,autogas:false,livery:'#e6edf3',motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,assist:true,quiz:true,deck:0,ghost:true,ghostGoal:'personal',camera:'chase'};
let settings={...defaults,...saved.settings},records=saved.courseRevision===courseRevision&&saved.records&&typeof saved.records==='object'?saved.records:{},mode='menu',trackIndex=0,track,world,archive,car=initialState(),audio=new RaceAudio(),keys={},touch={},raceSettings={},countdown=3,lastCount=4,toastTimer=0,quizState=null,answers=[],recording=[],recordAt=0,ghostFrames=null,ghostIndex=0,ghostLabel='REKORDEN',modalReturn='menu',modalFocus=null,practiceIndex=0,padWas=[],lastFrame=performance.now(),accumulator=0,hudAccumulator=0;
const fixedStep=1/120;
if(conferenceMode)Object.assign(settings,conferenceSettings);

let progress=loadProgress(saved.progress,records),previousCar={...car},encounters=[],dodges=0,finishAge=0,hardArchive,mapCache=null;
progress.mastered=progress.mastered.filter(id=>QUESTIONS.some(q=>q.expert&&q.id===id));
function resetInterpolation(){previousCar={...car};accumulator=0;}
let raceDemo=false,demoDriver=createDemoDriver(),frameAverage=1/60;
audio.setVolume(clamp(Number(settings.volume)||0,0,1));audio.setMusic(!!settings.music);
function save(){try{localStorage.setItem(saveKey,JSON.stringify({settings,records,progress,courseRevision,seenHelp:true}));return true;}catch{toast('Lagring er utilgjengelig i denne nettleseren');return false;}}
function keyFor(index=trackIndex,opts=settings){return `${courses[index].id}-${scoreClass(opts.quiz,touchDevice()&&opts.mobileHelp)}-${opts.assist?'assist':'sport'}`;}
function record(){return records[keyFor()]||null;}
function toast(msg,time=2.2){$('#toast').textContent=msg;$('#toast').classList.add('show');toastTimer=time;}
function show(el,on){$(el).classList.toggle('hidden',!on);}
function menuCards(){
 $('#course-cards').innerHTML=courses.map((course,index)=>{
  const record=records[keyFor(index)];
  const details=`<span class="course-number">0${index+1}</span><span><span class="course-name">${course.name}</span><span class="course-meta">${course.difficulty}</span></span><span class="course-best"><span>${'◆'.repeat(progress.stars[index])+'◇'.repeat(3-progress.stars[index])}</span>${record?formatTime(record.time):'—'}</span>`;
  return settings.cup?`<div class="course-card">${details}</div>`:`<button class="course-card ${index===trackIndex?'selected':''}" data-course="${index}" aria-pressed="${index===trackIndex}">${details}</button>`;
 }).join('');
 $('#course-picker-title').textContent=settings.cup?'ETAPPER I FJELLCUPEN':'VELG ETAPPE';
 $('#total-medals').textContent=progress.stars.reduce((a,b)=>a+b,0)+' / 9 MEDALJEPOENG';
 $('#cup-btn').setAttribute('aria-pressed',settings.cup);$('#training-btn').setAttribute('aria-pressed',!settings.cup);
 $('#career-rank').textContent=rank(progress);
 $('#career-objective').textContent=settings.cup?'Fjordlinjen → Tindepasset → Nordlysryggen':'Velg en etappe og tren på linjevalg, bremsing og boost.';
 $('#race-intro').textContent=conferenceMode?'Kjør Fjordlinjen for å sette poeng på Fagdagens poengtavle. Ditt beste løp teller.':settings.cup?'FJORDSPRINT tar deg gjennom tre vinteretapper fra Oslo universitetssykehus og Sykehuspartner. Kjør alle tre for å sette en score på poengtavlen.':'Velg én OUS-etappe og øv i ditt eget tempo. I Fjellcupen teller alle tre etappene.';
 $('#play-btn').textContent=conferenceMode?'KJØR FJORDLINJEN ↗':settings.cup?'KJØR FJELLCUPEN ↗':'KJØR '+courses[trackIndex].name.toUpperCase()+' ↗';
 $('#leaderboard-btn').textContent=conferenceMode?'Dagens poengtavle':settings.cup?'Fjellcupens poengtavle':'Poengtavle · 48 t';
 $('#career-mastery').textContent=progress.mastered.length+' / 18 EKSPERTSVAR · '+progress.dodges+' UNNAVIKELSER';
 $$('[data-course]').forEach(b=>b.onclick=()=>selectCourse(Number(b.dataset.course)));
}
function selectCourse(index){if(index<0||index>=courses.length)return;if(conferenceMode&&index!==0)return;if(settings.cup&&!cupRun&&index!==0){toast('Velg Trening for å kjøre en enkelt etappe.');return;}trackIndex=index;track=new Track(courses[index]);if(world){world.build(track);world.car.userData.paint.color.set(settings.livery);}car=initialState();car.s=42;$('#course-region').textContent=track.config.region;$('#course-subtitle').textContent=track.config.subtitle;$('#course-description').textContent=track.config.description;$('#course-length').textContent=(track.length/1000).toFixed(1);$('#course-climb').textContent=Math.round(Math.max(...track.samples.map(s=>s.p.y)));mapCache=null;resetInterpolation();menuCards();updateMap();audio.cue('menu');}
function setMode(next){mode=next;document.body.classList.toggle('racing',['race','countdown','quiz','paused','finish'].includes(next));show('#menu',next==='menu');show('#hud',['race','countdown','quiz','paused','finish'].includes(next));show('#results',next==='results');if(next!=='quiz')show('#quiz',false);}
function startRace(demo=false){
 if(mode!=='paused')audio.start();
 if(demo===true){if(!conferenceMode){cupRun=undefined;runRace(true);}return;}
 const begin=()=>{
  cupRun=settings.cup||conferenceMode?{settings:{...settings,...(conferenceMode?conferenceSettings:{})},stages:[]}:undefined;
  if(cupRun&&trackIndex!==0)selectCourse(0);
  runRace();
 };
 if(conferenceMode){leaderboard.requestStart(begin);return;}
 if(leaderboard.ensureDriver(begin))begin();
}
function restartRace(){
 if(conferenceMode||!cupRun||cupRun.stages.length===stageNames.length){startRace();return;}
 openModal('Starte fjellcupen på nytt?', '<p>En ny runde starter på Fjordlinjen. Poengene i denne runden legges bort.</p><div class="inline-buttons"><button class="primary" id="restart-cup">Start ny runde</button><button class="secondary" id="cancel-restart">Fortsett runden</button></div>',mode!=='paused');
 $('#restart-cup').onclick=startRace;
 $('#cancel-restart').onclick=()=>closeModal();
}
function advanceRace(){
 if(conferenceMode)return;
 if(raceDemo){startRace();return;}
 if(cupRun){
  if(mode!=='results'||cupRun.stages.length!==trackIndex+1||trackIndex>=courses.length-1)return;
  selectCourse(trackIndex+1);
  runRace();
  return;
 }
 if(trackIndex===courses.length-1){toMenu();return;}
 selectCourse(trackIndex+1);
 startRace();
}
function cupModeKey(opts=settings){return keyFor(0,opts).split('-').slice(1).join('-');}
function showLeaderboard(){
 if(conferenceMode||(!cupRun&&!settings.cup)){leaderboard.display();return;}
 localCupBoard.display(cupModeKey(cupRun?.settings||settings));
}
function runRace(demo=false){raceDemo=demo===true;mobile?.reset();document.activeElement?.blur?.();demoDriver=createDemoDriver();closeModal(false);audio.setRaceStage(track.config.id);audio.start();raceSettings={...settings,...cupRun?.settings};stageTelemetry=cupRun?createStageTelemetry(track.config.id):undefined;director.reset(records[keyFor(trackIndex,raceSettings)]?.splits||[]);leaderboard?.begin(keyFor(trackIndex,raceSettings),raceDemo);car=initialState();challenge=createChallenge(track,trackIndex);fjordEvents=createFjordEvents(track);arcadeJuice=createArcadeJuice();pointerAim=0;questionDeck=createQuestionDeck(trackIndex);finishAge=0;resetInterpolation();encounters=createEncounters(track,trackIndex);dodges=0;answers=[];recording=[];recordAt=0;ghostFrames=raceSettings.ghost&&raceSettings.ghostGoal==='personal'?records[keyFor(trackIndex,raceSettings)]?.ghost:null;ghostLabel='REKORDEN';if(raceSettings.ghost&&!ghostFrames){const goal={gold:0,silver:1,bronze:2}[raceSettings.ghostGoal]??2;ghostFrames=medalGhost(track,raceSettings.assist,track.config.medals[goal]);ghostLabel=['GULLSPØKELSET','SØLVSPØKELSET','BRONSESPØKELSET'][goal];}ghostIndex=0;quizState=null;keys={};touch={};countdown=3.2;lastCount=4;accumulator=0;world.cameraInitialized=false;setMode('countdown');$('#hud-track').textContent=track.config.name;$('#stage-indicator').hidden=conferenceMode||!cupRun;$('#stage-indicator').textContent=!conferenceMode&&cupRun?'Etappe '+(trackIndex+1)+' av '+stageNames.length:'';$('#hud-mode').textContent=`${raceDemo?'DEMOTUR · ':''}${raceSettings.quiz?'ARKIVRALLY':'TIDSLØP'} · ${raceSettings.assist?'ASSISTERT':'SPORT'}`;$$('.progress-track b').forEach((b,i)=>b.style.left=(track.config.quiz[i]*100)+'%');$('#countdown').textContent='3';$('#split').style.color='';$('#split').textContent=record()?`REKORD ${formatTime(record().time)}`:(ghostFrames?'VIRTUELT TEMPO · '+ghostLabel:'Sett din første rekord');updateHUD();audio.cue('countdown');}
function toMenu(){closeModal(false);quizState=null;challenge=null;fjordEvents=null;arcadeJuice=null;pointerAim=0;cupRun=undefined;stageTelemetry=undefined;audio.setRaceStage(null);setMode('menu');if(settings.cup&&trackIndex!==0)selectCourse(0);updateRallyUI(null,car,'menu');car=initialState();car.s=42;resetInterpolation();encounters=[];world.cameraInitialized=false;world.setGhost(null);menuCards();audio.start();}
function pause(){if(!['race','quiz','countdown'].includes(mode))return;modalReturn=mode;keys={};touch={};mode='paused';audio.suspend();openModal('Pause',`<p>Fjellene går ingen steder.</p><div class="inline-buttons"><button id="resume" class="primary">FORTSETT</button><button id="restart-pause" class="secondary">Start på nytt</button><button id="settings-pause" class="secondary">Innstillinger</button><button id="exit-pause" class="text-btn">${conferenceMode?'Til startmenyen':'Banevalg'}</button></div><p class="note">Escape fortsetter løpet. Tiden står stille mens du er her.</p>`,false);$('#resume').onclick=()=>closeModal();$('#restart-pause').onclick=restartRace;$('#settings-pause').onclick=()=>settingsModal(true);$('#exit-pause').onclick=toMenu;}
function openModal(title,html,storeReturn=true){if(storeReturn){modalReturn=mode;modalFocus=document.activeElement;if(['race','quiz','countdown'].includes(mode)){mode='paused';keys={};audio.suspend();}}$('#modal-content').innerHTML=`<h2 id="modal-title">${title}</h2>${html}`;show('#modal-backdrop',true);$('#modal').scrollTop=0;$('#close-modal').focus();}
function closeModal(resume=true){$('#conference-board-frame')?.remove();show('#modal-backdrop',false);if(resume&&mode==='paused'){mode=modalReturn;audio.start();keys={};resetInterpolation();}if(resume)modalFocus?.focus();}
function help(){if(mobile?.active)return mobile.help(()=>{save();startRace();});if(conferenceMode){startRace();return;}openModal('Skyll bort unnskyldningene.',`<p>Fjellcupen går over tre etapper. Poengene fra alle tre legges sammen. Start på Fjordlinjen, kjør videre over Tindepasset og avslutt på Nordlysryggen.</p><div class="control-grid"><div><span>Gass / brems</span><kbd>W / S · ↑ / ↓</kbd></div><div><span>Styr</span><kbd>A / D · ← / →</kbd></div><div><span>Kompetansekanonen</span><kbd>Hold E · klikk · RB</kbd></div><div><span>Boost / drift</span><kbd>Shift / Mellomrom</kbd></div><div><span>Svar</span><kbd>1 · 2 · 3</kbd></div><div><span>Gjenopprett / omstart</span><kbd>Enter / R</kbd></div><div><span>Pause / kamera</span><kbd>Esc / C</kbd></div></div><h3>Vann mot vaner</h3><p>Sikt med bilen. To vanntreff skyller et troll av veien. Assistert styring gir litt siktehjelp. Kanonen bruker trykk som fylles opp automatisk. Et troll du kjører på, bremser deg. Du kan også svinge unna.</p><h3>Kunnskap er rakettdrivstoff</h3><p>Riktig svar gir 18 juice. Et bortspylt troll gir 6–9 juice; sammenhengende treff belønnes. Juice brukes først etter målgang, og forbrukes ikke av vanlig boost. Ved arkivporter og ekspertspørsmål står bilen og løpsklokken stille mens du leser. Svar innen 20 sekunder. Du får forklaring etterpå.</p><h3>Fra målstreken til stjernene</h3><p>Arkivraketten fester seg på bilen etter målgang. Juice avgjør hvor langt du når: rådgiver → seniorrådgiver → TU/TA → produkteier → produktområdeleder → toppleder. Toppleder krever 120 juice. Stillingsstigen er spillets egen, humoristiske fantasi.</p><h3>Fuglepakker</h3><p>Kjør gjennom ringen for å ta sjansen på et ekspertspørsmål. Riktig svar gir fire sekunder med turbo. Feil svar koster fart og gjør bilen ustø. Styr utenom ringen for å passere.</p><h3>Navn og poeng</h3><p>Velg et kallenavn. Ren kjøring, godt tempo, en stabil linje og boost på åpne strekk gir poeng. Kunnskap og troll du spyler bort bidrar også. Fullfør alle tre etapper for å sette en cupscore.</p><h3>Finn kjøreflyten</h3><p>Styr presist med korte trykk. Slipp gassen eller brems før trange svinger. Et kort bremsetrykk mens du styrer i fart starter en kontrollerbar sladd; Mellomrom gjør det samme. Slipp bremsen og rett opp for å hente inn grepet. I lufta bremser S rotasjonen uten å stoppe fremdriften. Bilen retter seg ikke automatisk mot veien. Grønt felt gir boost. Gjenoppretting ved siste port koster tre sekunder. Fjellcupen åpner banene etter tur; Trening åpner alle tre.</p><p class="note">Kontroller: venstre spak styrer, RT gass, LT brems, RB vann, A boost, X drift, B gjenopprett, Y omstart, Start pause. I spørsmål: A = 1, X = 2, B = 3. Mobil har egne knapper. Demoturer lagrer ikke resultater.</p><div class="inline-buttons"><button id="help-start" class="primary">KLAR. KJØR! →</button><button id="demo-start" class="secondary">Se en demotur</button></div>`);$('#help-start').onclick=()=>{save();startRace();};$('#demo-start').onclick=()=>startRace(true);}
function settingsModal(fromPause=false){if(fromPause){$('#modal-content').innerHTML='';}openModal('Din kjørefølelse.',`<div class="setting-row"><label for="opt-assist">Styring<small>Sport krever mer presis styring.</small></label><select id="opt-assist"><option value="true">Assistert</option><option value="false">Sport</option></select></div><div class="setting-row"><label for="opt-quiz">Arkivspørsmål<small>Av gir et rent tidsløp. Egne rekorder.</small></label><input id="opt-quiz" type="checkbox"></div><div class="setting-row"><label for="opt-ghost">Vis spøkelsesbil</label><input id="opt-ghost" type="checkbox"></div><div class="setting-row"><label for="opt-ghostGoal">Tempospøkelse<small>Medaljespøkelser er virtuelle mål, ikke andre spillere. Uten personlig rekord vises bronsetempo.</small></label><select id="opt-ghostGoal"><option value="personal">Min beste tur</option><option value="bronze">Bronsetempo</option><option value="silver">Sølvtempo</option><option value="gold">Gulltempo</option></select></div><div class="setting-row"><label for="opt-quality">Grafikk<small>Ultra passer RTX / kraftig PC. Ytelse anbefales på eldre mobil.</small></label><select id="opt-quality"><option value="ultra">Ultra (PC / RTX)</option><option value="high">Høy</option><option value="low">Ytelse / Mobil</option></select></div><div class="setting-row"><label for="opt-coaching">Svingveiledning<small>Vis retning og avstand før svinger.</small></label><input id="opt-coaching" type="checkbox"></div><div class="setting-row"><label for="opt-autogas">Automatisk gass<small>Hold brems for å overstyre. Praktisk på mobil.</small></label><input id="opt-autogas" type="checkbox"></div><div class="setting-row"><label for="opt-livery">Tjenestebil<small>Kosmetisk farge. Samme kjøreegenskaper.</small></label><select id="opt-livery"><option value="#e6edf3">OUS & Sykehuspartner – hvit/blå</option><option value="#82eee0">Fjordgrønn</option><option value="#ffac70">Etat-oransje</option><option value="#88bfff">Departementsblå</option><option value="#c4a3ed">Høringslilla</option></select></div><div class="setting-row"><label for="opt-motion">Bevegelig kamera<small>Av demper menybevegelse og holder synsfeltet fast.</small></label><input id="opt-motion" type="checkbox"></div><div class="setting-row"><label for="opt-music">Musikk</label><input id="opt-music" type="checkbox"></div><div class="setting-row"><label for="opt-volume">Lydnivå</label><input id="opt-volume" type="range" min="0" max="1" step="0.05"></div><p class="note">Styring, spørsmål og spøkelsesbil gjelder fra neste start. Grafikk og lyd endres med en gang.</p><div class="inline-buttons"><button id="settings-done" class="primary">FERDIG</button></div>`,!fromPause);
 for(let prop of ['assist','quiz','ghost','quality','motion','music','volume','coaching','autogas','livery','ghostGoal']){const el=$('#opt-'+prop);if(el.type==='checkbox')el.checked=!!settings[prop];else el.value=String(settings[prop]);el.onchange=()=>{let value=el.type==='checkbox'?el.checked:el.value;if(prop==='assist')value=value==='true';if(['deck','volume'].includes(prop))value=Number(value);settings[prop]=value;if(prop==='quality')world.setQuality(value);if(prop==='livery')world.car.userData.paint.color.set(value);if(prop==='volume'){audio.setVolume(value);if(mode!=='paused')audio.start();}if(prop==='music'){audio.setMusic(value);if(mode!=='paused')audio.start();}save();menuCards();};}if(conferenceMode||cupRun)for(const prop of ['assist','quiz','autogas'])$('#opt-'+prop).disabled=true;$('#settings-done').onclick=()=>closeModal();}
function sourcesModal(review=false){const intro=`<p>${esc(archive.intro)}</p>`;let history=review?`<h3>Denne turen</h3>${answers.length?answers.map(a=>`<div class="practice-card"><span class="badge">${a.choice===a.q.correct?'RIKTIG':a.choice===null?'HOPPET OVER':'NESTE GANG'}</span><p><b>${esc(a.q.question)}</b></p><p>Riktig svar: ${esc(a.q.options[a.q.correct])}</p><p>${esc(a.q.explanation)}</p>${sourceLink(a.q)}</div>`).join(''):'<p>Ingen spørsmål i dette løpet.</p>'}`:'';openModal('Arkivboka',`${intro}<div class="inline-buttons"><button id="practice-btn" class="primary">ØV UTEN TIDSPRESS</button></div>${history}<h3>Kilder · kontrollert 16.10.2026</h3><ul class="source-list">${archive.sources.map(s=>`<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)} ↗</a>${s.note?`<p>${esc(s.note)}</p>`:''}</li>`).join('')}</ul><p class="note">FJORDSPRINT er et selvstendig læringsspill. Banene er fiktive, inspirert av norske landskap. Kontrollørene er fiktive spillfigurer, uten offisiell tilknytning til myndighetene. Navnet Arkivverket beholdes på den eldre figuren som en historisk spillreferanse. Spillet er heller ikke tilknyttet Trackmania. Musikk, bil og landskap er laget for spillet. 3D-motor: Three.js, MIT-lisens.</p>`);$('#practice-btn').onclick=()=>practice();}
function sourceLink(q){const s=archive.sources.find(s=>s.id===q.source);return s?`<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)} ↗</a>`:'';}
function practice(){const pool=[...archive.questions,...hardArchive.questions],q=pool[practiceIndex%pool.length];openModal('Øv i depotet',`<p class="eyebrow">${practiceIndex%pool.length+1} / ${pool.length} · ${esc(q.category.toUpperCase())}</p><div class="practice-card"><h3>${esc(q.question)}</h3>${q.options.map((a,i)=>`<button data-practice="${i}"><kbd>${i+1}</kbd> ${esc(a)}</button>`).join('')}<p id="practice-feedback" aria-live="polite"></p><div id="practice-source"></div></div><div class="inline-buttons"><button id="practice-next" class="primary">NESTE SPØRSMÅL →</button><button id="practice-back" class="secondary">Til kildene</button></div>`,false);$$('[data-practice]').forEach(b=>b.onclick=()=>{const choice=+b.dataset.practice;$$('[data-practice]').forEach((btn,i)=>{btn.disabled=true;if(i===q.correct)btn.classList.add('correct');else if(i===choice)btn.classList.add('wrong');});$('#practice-feedback').textContent=(choice===q.correct?'Riktig. ':'Riktig svar: '+q.options[q.correct]+'. ')+q.explanation;$('#practice-source').innerHTML=sourceLink(q);audio.start();audio.cue(choice===q.correct?'correct':'wrong');});$('#practice-next').onclick=()=>{practiceIndex++;practice();};$('#practice-back').onclick=()=>sourcesModal();}
function openQuiz(number,encounter=null){
 const q=nextQuestion(questionDeck,!!encounter);if(!q)return;
 quizState={q,number,encounter,left:20,duration:20,answered:false,after:0,untimed:!!(mobile?.active&&raceSettings.mobileHelp&&!raceDemo)};document.body.classList.toggle('relaxed-reading',quizState.untimed);mobile?.reset();mode='quiz';show('#quiz',true);
 $('#quiz').classList.toggle('expert',!!encounter);$('#quiz-label').textContent=encounter?mascotNames[encounter.kind].toUpperCase():'ARKIVPORT';$('#quiz-number').textContent=encounter?' · EKSPERT':String(number).padStart(2,'0');
 $('#quiz-context').textContent=encounter?'SAKTE FILM · RIKTIG: 4 SEK TURBO · FEIL: FARTSTAP':quizState.untimed?'SAKTE FILM · LES I DITT TEMPO · LØPSKLOKKEN STÅR':'SAKTE FILM · LØPSKLOKKEN STÅR — SVAR FOR BOOST OG JUICE!';
 $('#skip-quiz').textContent=encounter?'Velg et svar':'Hopp over →';$('#skip-quiz').disabled=!!encounter;
 $('#quiz-question').textContent=q.question;$('#quiz-explanation').textContent='';$('#quiz-answers').innerHTML=q.options.map((o,i)=>`<button data-answer="${i}"><kbd>${i+1}</kbd>${esc(o)}</button>`).join('');$$('[data-answer]').forEach(b=>b.onclick=()=>answerQuiz(+b.dataset.answer));$('#quiz-time').style.width='100%';
}
function answerQuiz(choice){if(mode!=='quiz'||!quizState||quizState.answered)return;const q=quizState.q,correct=choice===q.correct;quizState.answered=true;quizState.correct=correct;awardAnswer(challenge,correct);quizState.after=quizState.untimed?Infinity:quizState.encounter?4:2.5;
 if(correct){if(!quizState.encounter)car.boost=Math.min(100,car.boost+35);if(arcadeJuice){const res=registerAction(arcadeJuice,{label:quizState.encounter?'EKSPERT! +TURBO':'RIKTIG! +18 JUICE',juice:0,score:quizState.encounter?400:250,shake:0.22,kind:'gold',audioCue:'combo'});res.events.forEach(ev=>audio.cue(ev.type,ev.multiplier));}audio.cue('correct');toast(quizState.encounter?'RIKTIG · TURBO VENTER!':'RIKTIG · +18 JUICE · +35 % BOOST',2.1);}else{audio.cue('wrong');toast(quizState.encounter?'FEIL SVAR · FARTSTAP VENTER':choice===null?'VIDERE MOT TOPPEN':'NY KUNNSKAP TIL NESTE TUR',2);}
 answers.push({q,choice});$$('[data-answer]').forEach((b,i)=>{b.disabled=true;if(i===q.correct)b.classList.add('correct');else if(i===choice)b.classList.add('wrong');});$('#quiz-explanation').textContent=(quizState.encounter?(correct?'Riktig! Fire sekunder med turbo når du fortsetter. ':'Feil. Bilen mister fart og blir ustø et øyeblikk. '):'')+q.explanation;$('#skip-quiz').textContent='Fortsett →';$('#skip-quiz').disabled=false;
}
function closeQuiz(){const q=quizState;if(q?.encounter){if(q.correct){car.turbo=4;car.boost=Math.min(100,car.boost+15);toast('EKSPERTTURBO · 4 SEKUNDER',2.5);}else{car.speed*=.6;car.stagger=1.4;toast('USTØ BIL · FINN FLYTEN IGJEN',2);}}mode='race';show('#quiz',false);quizState=null;}
function finishRace(){car.finished=true;finishAge=0;setMode('finish');toast('I MÅL · ARKIVRAKETTEN KOBLES TIL!',2.4);world.setGhost(null);audio.cue('finish');const k=keyFor(trackIndex,raceSettings),previous=records[k],pb=!previous||car.time<previous.time;let medal=car.time<=track.config.medals[0]?0:car.time<=track.config.medals[1]?1:car.time<=track.config.medals[2]?2:3;
 let newlyUnlocked=false;if(!raceDemo&&raceSettings.cup)newlyUnlocked=completeStage(progress,trackIndex,medal,answers,dodges);
 if(pb&&!raceDemo){records[k]={time:car.time,splits:[...director.splits,Math.round(car.time*1000)],ghost:recording,date:new Date().toISOString(),correct:answers.filter(a=>a.choice===a.q.correct).length};save();}
 if(!raceDemo)save();director.results({time:car.time,crashes:car.crashes,correct:answers.filter(a=>a.choice===a.q.correct).length,airtime:car.airtime,medal,maxSpeed:car.maxSpeed});if(!cupRun){const result=scoreRun(challenge,car,track.config.medals[1]);leaderboard?.finish({board:k,...result,demo:raceDemo});setRocketScore({score:raceDemo?null:result.score});}$('#result-progression').textContent=raceDemo?'':raceSettings.cup?(newlyUnlocked?courses[trackIndex+1].name+' er åpnet!':progress.completed.every(Boolean)?'FJELLCUPEN FULLFØRT · '+rank(progress):'ETAPPEN FULLFØRT')+' · '+progress.mastered.length+' / 18 ekspertspørsmål mestret':'TRENING FULLFØRT · Spill Fjellcupen for å åpne etapper';
 $('#result-eyebrow').textContent=`${raceDemo?'DEMOTUR · ':''}${track.config.name.toUpperCase()} · ${raceSettings.assist?'ASSISTERT':'SPORT'} · ${raceSettings.quiz?'ARKIVRALLY':'TIDSLØP'}`;$('#result-title').textContent=['Gull på fjellet.','Sølv i sikte.','En bronse å bygge på.','Etappen er din.'][medal];$('#medal-symbol').textContent=medal===3?'◇':'◆';$('#medal-symbol').style.color=['#ffda8b','#dcebed','#dba482','#8ad6cc'][medal];$('#result-time').textContent=formatTime(car.time);$('#result-comparison').textContent=raceDemo?'DEMOTUR FULLFØRT · Din tur? Demonstrasjoner lagres ikke.':pb?(previous?`NY PERSONLIG REKORD · ${(previous.time-car.time).toFixed(2)} s raskere`:'DIN FØRSTE REKORD · Klar for å slå den?'):`+${(car.time-previous.time).toFixed(2)} s bak din beste tur`;$('#result-stats').innerHTML=`<div><strong>${Math.round(car.maxSpeed*3.6)}</strong><span>TOPPFART KM/T</span></div><div><strong>${answers.filter(a=>a.choice===a.q.correct).length} / ${answers.length}</strong><span>RIKTIGE SVAR</span></div><div><strong>${car.airtime.toFixed(1)} s</strong><span>I LUFTA</span></div><div><strong>${car.crashes}</strong><span>BERØRINGER / RESET</span></div>`;$('#medal-targets').innerHTML=track.config.medals.map((t,i)=>`<span>${['GULL','SØLV','BRONSE'][i]} <b>${formatTime(t)}</b></span>`).join('');$('#next-btn').textContent=trackIndex===2?'Til banevalg →':raceDemo?'Prøv selv →':'Neste etappe →';
 finishCupStage();
}
function endFlight(){if(mode!=='finish')return;finishAge=flightDuration();setMode('results');updateHUD();}
function finishCupStage(){
 const nextButton=$('#next-btn');
 nextButton.classList.toggle('primary',!!cupRun);
 nextButton.classList.toggle('secondary',!cupRun);
 show('#retry-btn',true);
 show('#next-btn',true);
 $('#retry-btn').textContent='KJØR IGJEN ↻';
 $('#menu-btn').textContent='Til banevalg';
 $('#stage-details-heading').hidden=true;
 if(!cupRun)return;
 const stage=completeStageTelemetry(stageTelemetry,{car,challenge});
 cupRun.stages.push(stage);
 if(conferenceMode){
  const summary=scoreConferenceRun(cupRun.stages,CONFERENCE_RULESET);
  setRocketScore({score:summary.score});
  $('#result-eyebrow').textContent='KONFERANSELØPET · FJORDLINJEN';
  $('#result-title').textContent='Fjordlinjen fullført!';
  $('#result-time').textContent=formatTime(summary.timeMs/1000);
  $('#result-progression').textContent='';
  $('#menu-btn').textContent='Til startmenyen';
  show('#next-btn',false);
  leaderboard.finishRun(cupRun.stages,summary);
  return;
 }
 const summary=scoreStages(cupRun.stages);
 const complete=cupRun.stages.length===stageNames.length;
 setRocketScore({score:summary.stages.at(-1).score,stage:summary.stages.length,count:stageNames.length,total:summary.score});
 const {status,retry}=renderCupResult(summary,stageNames,showLeaderboard);
 $('#result-eyebrow').textContent='ETAPPE '+cupRun.stages.length+' AV '+stageNames.length+' · '+track.config.name;
 $('#result-progression').textContent=complete?'Alle tre etapper teller i totalscoren.':'Neste etappe: '+stageNames[trackIndex+1];
 $('#menu-btn').textContent='Til startmenyen';
 show('#next-btn',!complete);
 show('#retry-btn',complete);
 if(!complete){
  nextButton.textContent='NESTE ETAPPE · '+stageNames[trackIndex+1].toUpperCase()+' →';
  status.textContent='Fullfør alle tre etappene for å registrere totalscoren.';
  return;
 }
 $('#result-title').textContent='Fjellcupen fullført!';
 $('#result-time').textContent=formatTime(summary.timeMs/1000);
 $('#result-comparison').textContent='Totaltid · alle tre etapper';
 $('#stage-details-heading').hidden=false;
 $('#stage-details-heading').textContent='Løpsdetaljer · '+track.config.name;
 $('#retry-btn').textContent='KJØR NY RUNDE ↻';
 const persistent=localCupBoard.save(leaderboard.driver,cupModeKey(cupRun.settings),cupRun.stages);
 status.textContent=persistent?'Totalscoren er lagret på denne enheten.':'Totalscoren er tilgjengelig i denne økten.';
}
function updateMap(){if(!track)return;const c=$('#minimap'),ctx=c.getContext('2d'),w=c.width,h=c.height;
 if(!mapCache){const layer=document.createElement('canvas');layer.width=w;layer.height=h;const bg=layer.getContext('2d'),ps=track.samples;let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;for(const {p} of ps){minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minZ=Math.min(minZ,p.z);maxZ=Math.max(maxZ,p.z);}const scale=Math.min((w-36)/(maxX-minX),(h-25)/(maxZ-minZ)),map=p=>[(p.x-(minX+maxX)/2)*scale+w/2,h-13-(maxZ-p.z)*scale];bg.lineCap='round';bg.lineJoin='round';bg.beginPath();ps.forEach((p,i)=>{const [x,y]=map(p.p);if(i===0)bg.moveTo(x,y);else bg.lineTo(x,y);});bg.strokeStyle='#729b9d80';bg.lineWidth=5;bg.stroke();bg.strokeStyle='#dcf6df';bg.lineWidth=1.5;bg.stroke();for(const s of track.checkpoints){const [x,y]=map(track.at(s).p);bg.fillStyle='#79e7c5';bg.fillRect(x-3,y-3,6,6);}mapCache={layer,map};}
 ctx.clearRect(0,0,w,h);ctx.drawImage(mapCache.layer,0,0);const [x,y]=mapCache.map(track.position(car.s,car.x));ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fillStyle='#caffea';ctx.fill();ctx.strokeStyle='#102738';ctx.lineWidth=2;ctx.stroke();
}
function updateHUD(){if(!track)return;$('#time').textContent=formatTime(car.time);$('#speed').textContent=Math.round((mode==='finish'?0:car.speed)*3.6);$('#boost-value').textContent=Math.floor(car.boost);$('#boost-fill').style.width=car.boost+'%';$('#progress-fill').style.width=(car.s/track.length*100)+'%';$('#checkpoint-status').textContent=`ARKIVPORT ${car.checkpoint} / 3`;$('#elevation').textContent=Math.round(track.at(car.s).p.y)+' MOH';$('#distance').textContent=`${(car.s/1000).toFixed(1)} / ${(track.length/1000).toFixed(1)} KM`;$('#drive-status').textContent=mode==='finish'?'ARKIVRAKETTEN · KARRIEREOPPSKYTING':car.turbo>0?'EKSPERTTURBO · '+car.turbo.toFixed(1)+' S':car.stagger>0?'USTØ · FARTSTAP':car.boosting?'BOOST AKTIV':car.air>.2?'SVEV':car.drift>.3?'DRIFT · RETT OPP FOR GREP':car.speed<2?'HOLD W ELLER ↑ FOR GASS':'FINN FLYTEN';document.body.classList.toggle('boosting',car.boosting);document.body.classList.toggle('turbo',car.turbo>0);if(quizState)$('#quiz-time').style.width=(clamp(quizState.left/quizState.duration,0,1)*100)+'%';const incoming=encounters.find(e=>e.phase==='warning');$('#mascot-alert').classList.toggle('hidden',!incoming||mode!=='race');if(incoming)$('#bird-distance').textContent=Math.max(0,Math.round(incoming.s-car.s))+' m';updateMap();updateRallyUI(challenge,car,mode,rocketAge());if(mobile?.active&&$('#troll-target small'))$('#troll-target small').textContent=raceSettings.mobileHelp?'Sikt med bilen · vann auto eller hold VANN':'Sikt med bilen · hold VANN';}
function readInput(){let steer=(keys.KeyD||keys.ArrowRight||touch.right?1:0)-(keys.KeyA||keys.ArrowLeft||touch.left?1:0),throttle=Number(!!(keys.KeyW||keys.ArrowUp||touch.throttle)),brake=Number(!!(keys.KeyS||keys.ArrowDown||touch.brake)),boost=!!(keys.ShiftLeft||keys.ShiftRight||touch.boost),drift=!!(keys.Space||touch.drift),fire=!!(keys.KeyE||touch.fire);
 const pad=navigator.getGamepads?.()?.find(p=>p&&p.connected);if(pad){const axis=pad.axes[0]||0;if(Math.abs(axis)>.12)steer=axis;throttle=Math.max(throttle,pad.buttons[7]?.value||0);brake=Math.max(brake,pad.buttons[6]?.value||0);fire ||= !!pad.buttons[5]?.pressed;boost ||= !!pad.buttons[0]?.pressed;drift ||= !!pad.buttons[2]?.pressed;const pressed=i=>pad.buttons[i]?.pressed&&!padWas[i];if(mode==='quiz'){if(pressed(0))answerQuiz(0);if(pressed(2))answerQuiz(1);if(pressed(1))answerQuiz(2);}else if(mode==='race'){if(pressed(1)){recoverCar(car,track);resetInterpolation();world.cameraInitialized=false;toast('TILBAKE VED PORTEN · +3 SEK');}if(pressed(3))restartRace();}if(pressed(9)){if(mode==='paused')closeModal();else pause();}padWas=pad.buttons.map(b=>b.pressed);}if(raceSettings.autogas&&['race','quiz'].includes(mode)&&!brake)throttle=true;const sampled=mobile?.sample({steer,throttle,brake,boost,drift,fire})||{steer,throttle,brake,boost,drift,fire};return {...sampled,aim:pointerAim};}
function step(dt,input){
 if(mode==='race'&&!raceDemo)input=mobileAssist(input,car,track,challenge,{enabled:!!(mobile?.active&&raceSettings.mobileHelp),autoWater:mobile?.autoWater});
 if(raceDemo&&mode==='race'){input=demoDriver(car,track,raceSettings.assist);if(raceSettings.sightseeing){input.fire=false;input.boost=false;input.throttle=car.speed<30;input.brake=car.speed>32;}}
 let effective=dt;
 if(mode==='quiz'){
  // Slow-motion bullet-time during checkpoints/quizzes: car glides subtly along the road
  // while the race clock stays paused for fairness and zero frustration.
  if(!quizState.untimed)quizState.left-=dt;
  if(raceDemo&&quizState.left<quizState.duration-2&&!quizState.answered)answerQuiz(quizState.q.correct);
  if(!quizState.answered){if(quizState.left<=0)answerQuiz(null);}else{quizState.after-=dt;if(quizState.after<=0){closeQuiz();return;}}
  if(!car.finished&&car.s<track.length-45){
   const slowDt=dt*0.16;
   const savedTime=car.time,savedCp=car.checkpoint,savedCpS=car.checkpointS,savedCrashes=car.crashes;
   const cruiseInput={steer:clamp(-car.heading*2.2-car.x*0.09,-0.55,0.55),throttle:car.speed<26?0.45:0.12,brake:0,boost:false,drift:false,fire:false};
   stepCar(car,cruiseInput,slowDt,track,raceSettings);
   car.time=savedTime;car.checkpoint=savedCp;car.checkpointS=savedCpS;car.crashes=savedCrashes;car.finished=false;
  }
  return;
 }
 const before={s:car.s,x:car.x,air:car.air,crashes:car.crashes,boost:car.boost};
 const fjordRes=fjordEvents&&mode==='race'?stepFjordEvents(fjordEvents,car,before,input,effective):{events:[],windLateral:0,tailwindBoost:0};
 const events=stepCar(car,{...input,windLateral:fjordRes.windLateral,tailwindBoost:fjordRes.tailwindBoost},effective,track,raceSettings);
 for(const fe of fjordRes.events){
  if(fe.type==='wind-start'){audio.cue('checkpoint');toast(fe.kind==='tailwind'?'MEDVIND · +FART & OVERLADNING!':fe.dir>0?'TVERRVIND ▶ · MOTSTYR FOR BONUS':'◀ TVERRVIND · MOTSTYR FOR BONUS',2.2);}
  else if(fe.type==='wind-mastery'){challenge.juice+=fe.juice;if(arcadeJuice){const r=registerAction(arcadeJuice,{label:'VINDMESTER! +'+fe.juice+' JUICE',juice:0,score:260,shake:0.28,kind:'gold',audioCue:'combo'});r.events.forEach(ev=>audio.cue(ev.type,ev.multiplier));}audio.cue('correct');toast('VINDMESTER! +'+fe.juice+' JUICE · +25 % BOOST',2.2);}
  else if(fe.type==='capsule'){challenge.juice+=fe.juice;if(arcadeJuice){const r=registerAction(arcadeJuice,{label:'GULLDOKUMENT! +'+fe.juice+' JUICE',juice:0,score:320,shake:0.35,kind:'gold',audioCue:'capsule'});r.events.forEach(ev=>audio.cue(ev.type,ev.multiplier));}toast('GULLDOKUMENT! +'+fe.juice+' JUICE · TURBO!',2.2);}
 }
 if(arcadeJuice&&mode==='race'){
  for(const ae of stepArcadeJuice(arcadeJuice,car,before,effective)){
   if(ae.type==='drift-boost'||ae.type==='air-bonus')challenge.juice+=ae.juice;
   else if(ae.type==='combo'||ae.type==='fever'||ae.type==='driftBoost')audio.cue(ae.type,ae.multiplier);
  }
 }
 if(stageTelemetry)recordDriving(stageTelemetry,{before,car,track,input});
 for(const event of stepChallenge(challenge,car,before,{...input,tailwind:fjordEvents?.activeWind?.kind==='tailwind'},effective,{assist:raceSettings.assist})){
  if(event.type==='water')audio.cue('water');else if(event.type==='splash')audio.cue('splash');else if(event.type==='troll-cleared'){if(arcadeJuice){const r=registerAction(arcadeJuice,{label:'SPYLT! +'+event.juice+' JUICE',juice:0,score:180,shake:0.26,kind:'cyan',audioCue:'combo'});r.events.forEach(ev=>audio.cue(ev.type,ev.multiplier));}audio.cue('correct');toast('UNNSKYLDNING BORTSPYLT · +'+event.juice+' JUICE',1.6);}
  else if(event.type==='troll-bump'){registerCrash(arcadeJuice);audio.cue('crash');toast('TROLLET BREMSET DEG · BRUK VANN ELLER SVING UNNA',1.8);}
 }
 director.step(car,effective);
 if(mode==='race'&&raceSettings.quiz)for(const event of stepEncounters(encounters,car,before,effective,track)){
  if(event.type==='warning'){audio.cue('checkpoint');toast('FUGLEPAKKE · TURBO ELLER FARTSTAP',2);}
  else if(event.type==='hit'){audio.cue('crash');openQuiz(0,event.encounter);}
  else{dodges++;if(arcadeJuice){const r=registerAction(arcadeJuice,{label:'UNNA! GODT LINJEVALG',juice:2,score:150,shake:0.15,kind:'cyan',audioCue:'combo'});challenge.juice+=2;r.events.forEach(ev=>audio.cue(ev.type,ev.multiplier));}audio.cue('menu');toast('UNNA! · GODT LINJEVALG',1.8);}
 }
 if(car.time>=recordAt){recording.push([+car.time.toFixed(3),+car.s.toFixed(3),+car.x.toFixed(3),+car.heading.toFixed(4),+car.air.toFixed(3)]);recordAt=car.time+.08;}
 for(const e of events){if(e==='checkpoint'){director.checkpoint(car.time);audio.cue('checkpoint');toast(`ARKIVPORT ${car.checkpoint} / 3`);const reference=ghostFrames?.find(f=>f[1]>=track.checkpoints[car.checkpoint-1]);if(reference){const delta=car.time-reference[0];$('#split').textContent=`${delta>0?'+':'−'}${Math.abs(delta).toFixed(2)} s ${delta>0?'BAK':'FORAN'} ${ghostLabel}`;$('#split').style.color=delta>0?'#ffc8a6':'#90ffe1';}if(raceSettings.quiz)openQuiz(car.checkpoint);}else if(e==='finish'){finishRace();break;}else if(e==='crash'){registerCrash(arcadeJuice);audio.cue('crash');toast('BREMS INN. AKSELERER UT.',1.6);}else if(e==='pad'){if(arcadeJuice){const r=registerAction(arcadeJuice,{label:'BOOSTFELT!',juice:0,score:120,shake:0.24,kind:'cyan',audioCue:'driftBoost'});r.events.forEach(ev=>audio.cue(ev.type,ev.multiplier));}audio.cue('correct');toast('BOOSTFELT · +'+BOOST_PAD_CHARGE+' %',1.6);}else if(e==='jump'){audio.cue('jump');toast('UT I DET BLÅ',1.5);}}
}
function updateGhost(renderTime=car.time){if(!ghostFrames?.length||!['race','quiz'].includes(mode)){world.setGhost(null);return;}while(ghostIndex<ghostFrames.length-2&&ghostFrames[ghostIndex+1][0]<renderTime)ghostIndex++;const a=ghostFrames[ghostIndex],b=ghostFrames[Math.min(ghostIndex+1,ghostFrames.length-1)],t=clamp((renderTime-a[0])/(b[0]-a[0]||1),0,1);if(renderTime>b[0]+.25){world.setGhost(null);return;}let v=i=>a[i]+(b[i]-a[i])*t;world.setGhost({s:v(1),x:v(2),heading:v(3),air:v(4)});}
function frame(now){const raw=(now-lastFrame)/1000;lastFrame=now;const dt=Math.min(raw,.05);if(raw>0&&raw<.5)frameAverage+=(raw-frameAverage)*.03;/* Background pauses are handled by blur/visibility; slow GPU frames must not lock the controls. */mobile?.update(mode,raceSettings);director.gamepadMenu(mode,dt);const input=readInput();if(mode==='countdown'){countdown-=Math.min(raw,.25);let n=Math.ceil(countdown);if(n!==lastCount&&n>0){lastCount=n;audio.cue('countdown');}$('#countdown').textContent=n>0?n:'KJØR';if(countdown<=0){mode='race';$('#countdown').textContent='';audio.cue('go');toast(raceDemo?'DEMOTUR · SE BREMSING OG LINJEVALG':mobile?.active?(raceSettings.mobileHelp?'DRA MED TOMMELEN · GASSEN GÅR SELV':'DRA MED TOMMELEN · HOLD GASS'):'HOLD W · FINN LINJEN',2.8);}}else if(mode==='race'||mode==='quiz'){accumulator+=dt;let steps=0;while(accumulator>=fixedStep&&steps++<10&&['race','quiz'].includes(mode)){previousCar={...car};step(fixedStep,input);accumulator-=fixedStep;}}else accumulator=0;if(mode==='finish'){finishAge=Math.min(flightDuration(),finishAge+Math.min(raw,.25));if(finishAge>=flightDuration())endFlight();}
 mobile?.update(mode,raceSettings);if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)$('#toast').classList.remove('show');}const windEl=$('#wind-banner');if(windEl){const w=fjordEvents?.activeWind;windEl.classList.toggle('hidden',!w||!['race','quiz'].includes(mode));if(w){windEl.className=w.kind;windEl.textContent=w.kind==='tailwind'?'MEDVIND · +FART & OVERLADNING':w.dir>0?'TVERRVIND ▶ · MOTSTYR FOR BONUS':'◀ TVERRVIND · MOTSTYR FOR BONUS';}}const display=['race','quiz'].includes(mode)?interpolateState(previousCar,car,accumulator/fixedStep,track):['finish','results'].includes(mode)?rocketPose(car,rocketAge(),track,challenge?.juice||0):car;updateGhost(display.time);world.render(display,dt,mode,{camera:settings.camera,motion:settings.motion,encounters:raceSettings.quiz?encounters:[],challenge,fjord:fjordEvents,arcade:arcadeJuice,aim:pointerAim});updateArcadeUI(arcadeJuice,car,mode);audio.update({mode,speed:car.speed*3.6,throttle:raceDemo?car.speed>0:input.throttle,boost:car.boosting,drift:car.drift,active:['race','quiz'].includes(mode)},dt);director.update(car,track,mode,dt,settings.coaching);hudAccumulator+=dt;if(hudAccumulator>.06){hudAccumulator=0;updateHUD();}requestAnimationFrame(frame);}
function fullscreen(){if(document.fullscreenElement)document.exitFullscreen?.();else document.documentElement.requestFullscreen?.().catch(()=>{});}
function bind(){
 $('#change-driver').onclick=()=>leaderboard.changeDriver(()=>closeModal());
 $('#game').addEventListener('pointerdown',e=>{if(e.button===0&&e.pointerType!=='touch'&&mode==='race'){touch.fire=true;$('#game').setPointerCapture(e.pointerId);}});
 $('#game').addEventListener('pointermove',e=>{if(e.pointerType==='touch')return;pointerAim=clamp(((e.clientX/Math.max(1,innerWidth))-.5)*1.55,-CANNON_MAX_YAW,CANNON_MAX_YAW);});
 $('#game').addEventListener('pointerleave',()=>{pointerAim=0;});for(const event of ['pointerup','pointercancel','lostpointercapture'])$('#game').addEventListener(event,()=>{touch.fire=false;});
 $('#cup-btn').onclick=()=>{settings.cup=true;if(trackIndex!==0)selectCourse(0);menuCards();save();};$('#training-btn').onclick=()=>{settings.cup=false;menuCards();save();};
 $('#play-btn').onclick=()=>{audio.start();if(!saved.seenHelp){saved.seenHelp=true;help();}else startRace();};$('#help-btn').onclick=help;$('#settings-btn').onclick=()=>settingsModal();$('#sources-btn').onclick=()=>sourcesModal();$('#leaderboard-btn').onclick=showLeaderboard;$('#touch-recover').onclick=()=>{if(mode==='race'){recoverCar(car,track);resetInterpolation();world.cameraInitialized=false;toast('TILBAKE VED PORTEN · +3 SEK');}};$('#close-modal').onclick=()=>closeModal();$('#pause-btn').onclick=pause;$('#skip-quiz').onclick=()=>{if(quizState?.answered){quizState.after=0;}else if(!quizState?.encounter)answerQuiz(null);};$('#retry-btn').onclick=startRace;$('#menu-btn').onclick=toMenu;$('#next-btn').onclick=advanceRace;$('#review-btn').onclick=()=>sourcesModal(true);$$('.fullscreen').forEach(b=>b.onclick=fullscreen);
 window.addEventListener('keydown',e=>{if(e.target?.closest('input,textarea,select,[contenteditable=true]')){if(e.code==='Escape'&&!$('#modal-backdrop').classList.contains('hidden'))closeModal();return;}const modalOpen=!$('#modal-backdrop').classList.contains('hidden'),interactive=/^(BUTTON|INPUT|SELECT|TEXTAREA|A)$/.test(e.target?.tagName||document.activeElement?.tagName||'');if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)&&!modalOpen&&!interactive&&['race','quiz','countdown'].includes(mode))e.preventDefault();if(modalOpen){if(e.code==='Escape'){e.preventDefault();closeModal();}if(e.code==='Tab'){const focusable=$$('#modal button:not(:disabled),#modal a,#modal input,#modal select'),first=focusable[0],last=focusable.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}return;}if(interactive&&['Enter','Space'].includes(e.code))return;keys[e.code]=true;if(e.repeat)return;if(e.code==='Escape'||e.code==='KeyP'){pause();return;}if(e.code==='KeyF')fullscreen();if(e.code==='KeyC'){settings.camera=settings.camera==='chase'?'hood':'chase';world.cameraInitialized=false;}if(mode==='quiz'&&/^Digit[123]$/.test(e.code)){answerQuiz(+e.code.slice(-1)-1);return;}if(['race','quiz','countdown','finish','results'].includes(mode)&&e.code==='KeyR')restartRace();if(mode==='race'&&e.code==='Enter'&&!interactive){recoverCar(car,track);resetInterpolation();world.cameraInitialized=false;toast('TILBAKE VED PORTEN · +3 SEK');}if(mode==='menu'&&e.code==='Enter'&&!interactive)$('#play-btn').click();});window.addEventListener('keyup',e=>{keys[e.code]=false;});window.addEventListener('blur',()=>{keys={};touch={};pause();});document.addEventListener('visibilitychange',()=>{if(document.hidden){pause();audio.suspend();}else if(mode==='menu')audio.start();});
 if(navigator.maxTouchPoints>0)document.body.classList.add('touch');$$('[data-drive]').forEach(b=>{const key=b.dataset.drive;const release=()=>{touch[key]=false;b.classList.remove('down');};b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);touch[key]=true;b.classList.add('down');};b.onpointerup=release;b.onpointercancel=release;b.onlostpointercapture=release;});window.addEventListener('pagehide',()=>audio.suspend());
 if(document.modelContext?.registerTool){const signal=new AbortController();window.addEventListener('pagehide',()=>signal.abort(),{once:true});for(const tool of [{name:'read_race_status',title:'Read race status',description:'Read current course, progress, time and local best.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true},execute:()=>({course:track.config.name,mode,time:car.time,progress:car.s/track.length,boost:car.boost,checkpoint:car.checkpoint,best:record()?.time??null,speed:car.speed*3.6,crashes:car.crashes,air:car.air,demo:raceDemo,fps:Math.round(1/frameAverage),correct:answers.filter(a=>a.choice===a.q.correct).length,question:quizState?.q.id??null,mascot:quizState?.encounter?.kind??null,turbo:car.turbo,stagger:car.stagger,dodges,incoming:encounters.find(e=>e.phase==='warning')?.kind??null,scenery:world.living?.stats,finishArea:world.finishVenue?.stats,details:world.details?.stats,finishRollout:finishAge,juice:challenge?.juice||0,trollsCleared:challenge?.cleared||0,water:challenge?.pressure||0,drawCalls:world.renderer.info.render.calls})},{name:'select_racing_course',title:'Select course',description:'Select one of the three courses from the game menu. Does not start a race.',inputSchema:{type:'object',properties:{course:{type:'integer',minimum:1,maximum:3}},required:['course'],additionalProperties:false},annotations:{readOnlyHint:false},execute:input=>{if(mode!=='menu')throw new Error('Return to the course menu first.');if(!Number.isInteger(input?.course)||input.course<1||input.course>3)throw new Error('Course must be 1, 2 or 3.');selectCourse(input.course-1);return {course:track.config.name};}}]){try{Promise.resolve(document.modelContext.registerTool(tool,{signal:signal.signal})).catch(()=>{});}catch{}}}
}
function configureConferenceMenu(){
 $('#leaderboard-btn').textContent='Dagens poengtavle';
 $('.preview-tag').textContent='KONFERANSELØPET';
 $('#menu-btn').textContent='Til startmenyen';
 $('.menu-footer span:nth-child(2)').textContent='Dagens poengtavle starter på nytt kl. 08.00 norsk tid.';
}
async function init(){try{await prepareHospitalWorld();archive={intro:'54 scenarioer fordelt på dokumentfangst, helse og samhandling, samt ledelse og bevaring. Kildene gir faglig bakgrunn; lokale rutiner må også følges.',sources:SOURCES,questions:QUESTIONS.filter(q=>!q.expert)};hardArchive={sources:SOURCES,questions:QUESTIONS.filter(q=>q.expert)};selectCourse(0);world=new World($('#game'),track,settings.quality);world.car.userData.paint.color.set(settings.livery);mountRallyUI(endFlight);leaderboard=conferenceMode
 ? createConferenceRace({openModal:(title,html)=>openModal(title,html,mode!=='paused'),eligible:()=>mobile?.active})
 : createLeaderboard({openModal,currentBoard:()=>keyFor(),courseName:id=>courses.find(c=>c.id===id)?.name||id});
 if(!conferenceMode)localCupBoard=createLocalCupBoard(openModal);
 if(!conferenceMode)mountHospitalUI({openModal,tour:index=>{const cup=settings.cup;settings.cup=false;selectCourse(index);settings.cup=cup;startRace(true);audio.setRaceStage(null);raceSettings.sightseeing=true;car.sightseeing=true;raceSettings.quiz=false;raceSettings.ghost=false;ghostFrames=null;challenge.trolls.forEach(t=>t.phase='passed');$('#hud-mode').textContent='UTSIKTSTUR · INGEN POENGLAGRING';}});mobile=mountMobileControls({settings,conferenceMode,onSettings:()=>{save();menuCards();},openModal,onRecover:()=>{recoverCar(car,track);resetInterpolation();world.cameraInitialized=false;toast('TILBAKE VED PORTEN · +3 SEK');}});if(conferenceMode)configureConferenceMenu();bind();show('#loading',false);setMode('menu');requestAnimationFrame(frame);}catch(error){console.error(error);$('#load-message').innerHTML='Spillet kunne ikke starte. Bruk en oppdatert nettleser med WebGL. Last siden på nytt. På mobil kan du også prøve nettleseren utenfor appen.<br><br>'+esc(error.message);}}
init();
