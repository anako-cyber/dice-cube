// V8 QA HARNESS ONLY — no production game override.
(async()=>{
 const out=E('pre');out.id='motion-qa-result';out.style.cssText='position:fixed;left:8px;bottom:8px;z-index:20000;background:#071123;color:white;padding:10px;font:12px monospace;max-width:90vw;white-space:pre-wrap';out.textContent='QA running…';document.body.append(out);
 const wait=async(f,label)=>{for(let i=0;i<300;i++){if(f())return;await new Promise(r=>setTimeout(r,75))}throw Error('Timeout '+label)};
 const check=(x,label)=>{if(!x)throw Error(label);out.textContent+='\nPASS '+label};
 const original=Object.fromEntries(['rung-profile','rung-maps','rung-session'].map(k=>[k,localStorage.getItem(k)]));
 try {
  await wait(()=>config&&$('server-status').textContent==='Server online'&&!session,'initialization');
  $('random-theme').value='volcanic-forge';
  for(const [key,level] of Object.entries(LEVELS)){
    $('map-level').value=key;await generateRandomMap();
    check(selectedMap().difficulty===key&&Object.keys(selectedMap().snakes).length===level.factor*3&&$('home-board').querySelectorAll('[data-snake]').length===level.factor*3&&$('home-board').querySelectorAll('.board-item.bomb').length===level.factor*2&&$('home-board').querySelectorAll('.board-item.freeze').length===level.factor,'UI '+level.label+' '+(3*level.factor)+' snakes / '+(2*level.factor)+' bombs / '+level.factor+' freeze');
  }
  check(selectedMap().id.startsWith('random-volcanic-forge-'),'selected theme preserved');
  setMode('classic');check($('home-board').querySelectorAll('.board-item.bomb,.board-item.freeze').length===0,'Classic hides initial traps');setMode('powerups');
  // Actual compositor animation on the visible preview board, with synthetic test-only movement events.
  const brd=$('home-board'),r=boardCache.get(brd);
  createMotionLayer(brd,r);r.tempoFactor=1.75;r.tempo='relaxed';
  const fake={id:'qa-pawn',position:1,profile:{nickname:'QA frog',avatar:'🐸',color:'#34d399',shape:'circle'}};
  ensureMotionTokens(r,[fake]);positionAll(r);
  const event={playerId:fake.id,from:1,to:7,source:'dice'};
  const frames=hopFrames(r,event);
  check(frames.length===37&&frames.filter(f=>Math.abs(f.offset*6-Math.round(f.offset*6))<1e-8).length===7,'six individual takeoffs/landings');
  const t0=performance.now();await moveToken(r,event,1,r.generation);
  check(performance.now()-t0>=2100&&r.visual.get(fake.id)===7,'six-hop elapsed '+Math.round(performance.now()-t0)+' ms');
  const [from,to]=Object.entries(selectedMap().snakes)[0].map(Number);
  const snake={playerId:fake.id,from,to,source:'Ular'},path=movementPoints(r,snake);
  check(path.points.length===37&&path.points[0].x===posPoint(from).x&&path.points.at(-1).y===posPoint(to).y,'snake slides along rendered artwork');
  const t1=performance.now();await moveToken(r,snake,1,r.generation);check(performance.now()-t1>=1300&&r.visual.get(fake.id)===to,'snake elapsed '+Math.round(performance.now()-t1)+' ms');
  cancelMotion(r,false);r.layer.remove();r.fx.remove();r.observer?.disconnect();delete r.layer;
  setTab('editor');$('editor-level').value='extreme';updateEditorLevel();await generateEditorLevel();
  check(parsePairs($('custom-snakes').value)&&Object.keys(parsePairs($('custom-snakes').value)).length===15&&$('editor-board').querySelectorAll('.board-item.bomb').length===10,'Map Lab custom Extreme preview');
  await saveCustom();check(selectedMap().difficulty==='custom-extreme','Map Lab saves level');setTab('play');
  $('nickname').value='Motion QA';$('max-players').value='2';refreshBots();$('bots').value='1';$('create').click();await wait(()=>state&&state.players.length===2,'create room');
  $('start').click();await wait(()=>state.phase==='pre_roll','start room');
  if(state.currentId===session.playerId){await wait(()=>!$('roll').disabled&&!sharedMotionLocked(),'opening completed');$('roll').click()}
  await wait(()=>$('dice').getAttribute('aria-label')==='Dadu sedang bergulir','real roll tumbling');
  check($('roll').disabled,'roll gated while animating');
  await wait(()=>state.rollNumber>0&&!rollAnticipation&&!$('dice').classList.contains('dice-tumbling')&&Number($('dice').dataset.value)>0,'final face');
  const actual=Number($('dice').dataset.value),server=[...state.recentFrames].reverse().find(f=>f.dice!=null)?.dice;
  check(actual===server&&$('dice').querySelector('.die-face[data-face="'+actual+'"]').querySelectorAll('.pip.on').length===actual,'real server dice final '+actual);
  await wait(()=>!boardCache.get($('game-board')).running,'roll motion complete');
  check([...boardCache.get($('game-board')).visual].every(([id,p])=>state.players.find(x=>x.id===id).position===p),'final visual positions match server');
  out.textContent+='\nALL CHECKS PASSED';
 } catch(e){out.textContent+='\nFAIL: '+e.message}
 finally {for(const [k,v] of Object.entries(original))if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)}
})();
