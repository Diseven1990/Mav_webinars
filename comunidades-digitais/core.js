(function(){
'use strict';
const C=window.JORNADA_CONFIG||{};
const live=Boolean(C.supabaseUrl&&C.supabaseAnonKey);
const K='jornada_demo_v3';
const initials=()=>({session:null,participants:[],answers:[],presence:{}});
const clone=x=>JSON.parse(JSON.stringify(x));
const safeId=()=>crypto.randomUUID?crypto.randomUUID():`j-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const makeCode=()=>{const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let s='';const arr=new Uint8Array(6);crypto.getRandomValues(arr);arr.forEach(n=>s+=alphabet[n%alphabet.length]);return s;};
function demoRead(){try{return Object.assign(initials(),JSON.parse(localStorage.getItem(K)||'{}'))}catch{return initials()}}
function demoWrite(st){localStorage.setItem(K,JSON.stringify(st));try{const ch=new BroadcastChannel('jornada-sync');ch.postMessage({type:'changed'});ch.close()}catch{}}
function demoStats(st,gameId){const aa=st.answers.filter(a=>a.game_key===gameId);return {
 participants:st.participants.map(p=>({id:p.id,name:p.name,score:st.answers.filter(a=>a.participant_id===p.id).reduce((s,a)=>s+a.points,0),hasAnswered:aa.some(a=>a.participant_id===p.id)})).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name,'pt')),
 answered:aa.length,correct:aa.filter(a=>a.points===100).length,
 avg:aa.length?Math.round(aa.reduce((n,a)=>n+a.points,0)/aa.length):0
};}
class JornadaClient {
 constructor(){this.live=live;this.sb=null;this.channel=null;this.bc=null;this.callbacks=[];this.sessionId=null;this.presenceCount=0;this.session=null;this.role=null;this.participantId=null;this.timer=null;this.tabId=safeId();this.name='';this.credsPresent=live;}
 async init(){if(this.live){const sdk=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');this.sb=sdk.createClient(C.supabaseUrl,C.supabaseAnonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:location.pathname.endsWith('participar.html')?'mav_comunidades_player':location.pathname.endsWith('transmitir.html')?'mav_comunidades_viewer':'sb-ztkkyygcmwhnhiviatvc-auth-token'}});} else {
  this.bc=new BroadcastChannel('jornada-sync');this.bc.onmessage=()=>this.notify('data');
  window.addEventListener('storage',(e)=>{if(e.key===K)this.notify('data')});
 }}
 on(fn){this.callbacks.push(fn);return()=>this.callbacks=this.callbacks.filter(x=>x!==fn)}
 notify(type){for(const fn of this.callbacks)try{fn(type)}catch(e){console.error(e)}}
 async login(email,password){if(!live)return {user:{id:'demo-host'}};const {data,error}=await this.sb.auth.signInWithPassword({email,password});if(error)throw error;return data;}
 async getAuthUser(){if(!live)return null;const{data}=await this.sb.auth.getUser();return data.user;}
 async ensureAnonymous(){if(!live)return;const user=await this.getAuthUser();if(user)return user;const{data,error}=await this.sb.auth.signInAnonymously();if(error)throw error;return data.user;}
 async createSession(){const code=makeCode();if(live){const user=await this.getAuthUser();if(!user)throw Error('Inicie sessão como apresentador.');const{data,error}=await this.sb.from('sessions').insert({code,title:'Comunidades digitais | MAV Pulse',host_id:user.id,slide:0,phase:'lobby'}).select().single();if(error)throw error;if(data.title!=='Comunidades digitais | MAV Pulse')throw Error('Sessão de outro webinar.');this.session=data;return data;}
 const st=initials();st.session={id:safeId(),code,title:'Comunidades digitais | MAV Pulse',slide:0,phase:'lobby',active_game:null,created_at:new Date().toISOString()};demoWrite(st);this.session=st.session;return st.session;}
 async getById(id){if(live){const{data,error}=await this.sb.from('sessions').select('*').eq('id',id).single();if(error)throw error;this.session=data;return data;}
 const st=demoRead();if(st.session?.id!==id)throw Error('Sessão não encontrada nesta demonstração.');this.session=st.session;return this.session;}
 async getByCode(code){code=(code||'').trim().toUpperCase();if(!/^[A-Z2-9]{6}$/.test(code))throw Error('Introduza um código válido de 6 caracteres.');if(live){await this.ensureAnonymous();const{data,error}=await this.sb.from('sessions').select('*').eq('code',code).single();if(error||!data)throw Error('Não foi encontrada uma sessão com este código.');this.session=data;return data;}
 const st=demoRead();if(st.session?.code!==code)throw Error('Não foi encontrada uma sessão com este código nesta demonstração local.');this.session=st.session;return this.session;}
 async getLatestDemo(){return demoRead().session;}
 async update(patch){if(!this.session)throw Error('Não existe uma sessão ativa.');if(live){const{data,error}=await this.sb.from('sessions').update(patch).eq('id',this.session.id).select().single();if(error)throw error;this.session=data;this.notify('data');return data;}
 const st=demoRead();if(!st.session)throw Error('Não existe uma sessão ativa.');Object.assign(st.session,patch);demoWrite(st);this.session=st.session;this.notify('data');return st.session;}
 async refresh(){if(!this.session)return null;return this.getById(this.session.id)}
 async join(code,name){name=(name||'').trim().replace(/\s+/g,' ').slice(0,32);if(name.length<2)throw Error('Introduza um nome com pelo menos dois caracteres.');const session=await this.getByCode(code);const lock='jornada-player-'+session.id;
 if(live){const user=await this.ensureAnonymous();const{data,error}=await this.sb.from('participants').upsert({session_id:session.id,user_id:user.id,name},{onConflict:'session_id,user_id'}).select().single();if(error)throw error;this.participantId=data.id;}
 else {const st=demoRead();let id=sessionStorage.getItem(lock);let p=st.participants.find(x=>x.id===id);if(!p){p={id:safeId(),session_id:session.id,name};st.participants.push(p);sessionStorage.setItem(lock,p.id)}else{p.name=name;}this.participantId=p.id;demoWrite(st);}
 this.name=name;return session;}

 async playerState(){const {data,error}=await this.sb.rpc('comunidades_player_state',{p_session_id:this.session.id});if(error)throw error;return data||[]}
 async myScore(){if(!this.participantId)return 0;return (await this.playerState()).reduce((s,a)=>s+(a.points||0),0)}
 async myAnswer(gameId){if(!this.participantId)return null;return (await this.playerState()).find(a=>a.round_no===['associar','quiz','ordem','erros','raiz'].indexOf(gameId)+1)||null}
 async submit(gameId,payload){const n=['associar','quiz','ordem','erros','raiz'].indexOf(gameId)+1;
 const response=n===1?[0,1,2,3].map(i=>payload.pairs[i]):n===3?payload.order:n===5?{goal:payload.answers[0],content:payload.answers[1],metric:payload.answers[2]}:payload.answers[0];
 const {data,error}=await this.sb.rpc('comunidades_submit',{p_session_id:this.session.id,p_round:n,p_response:response});if(error)throw error;this.notify('data');return data}
 async stats(gameId){const n=['associar','quiz','ordem','erros','raiz'].indexOf(gameId)+1;
 const {data,error}=await this.sb.rpc('comunidades_stats',{p_session_id:this.session.id,p_round:n||null});if(error)throw error;
 return {participants:(data.ranking||[]).map(p=>({...p,score:p.points})),answered:data.answered,correct:data.correct,avg:data.average}}
 getOnline(){if(live)return this.presenceCount;const st=demoRead();const now=Date.now();return Object.values(st.presence).filter(p=>p.role==='player'&&p.sessionId===this.session?.id&&now-p.at<18000).length;}
 async watch(role){if(!this.session)return;this.role=role;this.sessionId=this.session.id;const sid=this.session.id;if(live){
 if(this.channel)await this.sb.removeChannel(this.channel);
 const ch=this.sb.channel('comunidades-'+sid,{config:{presence:{key:this.tabId}}});this.channel=ch;
 ch.on('postgres_changes',{event:'*',schema:'public',table:'sessions',filter:'id=eq.'+sid},()=>this.notify('data'));
 ch.on('postgres_changes',{event:'*',schema:'public',table:'participants',filter:'session_id=eq.'+sid},()=>this.notify('data'));
 ch.on('postgres_changes',{event:'*',schema:'public',table:'comunidades_answers',filter:'session_id=eq.'+sid},()=>this.notify('data'));
 ch.on('presence',{event:'sync'},()=>{const pres=Object.values(ch.presenceState()).flat();this.presenceCount=new Set(pres.filter(p=>p.role==='player'&&p.participantId).map(p=>p.participantId)).size;this.notify('presence');});
 ch.subscribe(async(status)=>{if(status==='SUBSCRIBED'){await ch.track({role,participantId:this.participantId||null,name:this.name||null});this.notify('connected')}if(status==='CHANNEL_ERROR'||status==='TIMED_OUT')this.notify('offline');});
 }else{
 const write=()=>{const st=demoRead();st.presence[this.tabId]={role,sessionId:sid,at:Date.now()};Object.keys(st.presence).forEach(k=>{if(Date.now()-st.presence[k].at>22000)delete st.presence[k]});demoWrite(st)};
 write();this.timer=setInterval(write,8000);window.addEventListener('beforeunload',()=>{const st=demoRead();delete st.presence[this.tabId];demoWrite(st);});
 }
 }
 async leave(){if(this.timer)clearInterval(this.timer);if(live&&this.channel)await this.sb.removeChannel(this.channel);if(this.bc)this.bc.close();}
}
window.JornadaClient=JornadaClient;
window.JornadaHelpers={
 escape(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));},
 parseQuery(k){return new URLSearchParams(location.search).get(k)||'';},
 showError(el,e){el.textContent=typeof e==='string'?e:(e?.message||'Ocorreu um erro.');el.classList.remove('hidden');},
 setText(id,value){const e=document.getElementById(id);if(e)e.textContent=value;},
 game(id){return window.JORNADA_GAMES.find(x=>x.id===id)},
 points(n){return `${n||0} pts`},
 baseUrl(path){return new URL(path,location.href).href}
};
})();
