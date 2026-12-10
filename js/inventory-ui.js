/* Quantity confirmation and cooking transactions. */
(function(root){
  'use strict';
  const E=root.InventoryEngine;
  let cooking=null, sequence=0;
  const owner=()=>store.get('user',null)?.id || 'guest';
  const overrides=()=>store.get('recipe_quantities',[]);
  const options=(people=1,date=E.day(new Date()))=>({people,date,overrides:overrides(),dictionary:ingredientsDict,catalog:sourceFiles.get('recipe_quantities_calculated.json')||[]});
  const amount=q=>q?.amount!=null?`${q.amount}${q.unit || ''}`:'수량 확인 필요';
  const message=(id,text)=>{$(id).textContent=text;};
  function openFridge(){go('my'); document.querySelector('#my [data-tab="fr"]')?.click(); const fm=document.querySelector('#fr-form'); if(fm) fm.hidden=false;}
  function refresh(){
    if ($('#cook').classList.contains('on') && !cooking) { $('#cook-submit').disabled=true; message('#cook-status',''); }
    // v0.9.70 예외: 레시피 없이 요리하기 화면에 오면 단계·입력 대신 안내 + 레시피 보기
    $('#cook').classList.toggle('cook-none', !cooking);
    if(cooking&&!cooking.complete&&$('#cook').classList.contains('on')&&!$('#cook-step1').hidden)renderCookingRows(); // 냉장고에서 양을 고치고 돌아왔을 때
    const none=$('#cook-none'); if(none&&!cooking&&!none.innerHTML) none.innerHTML=emptyState({title:'요리할 레시피를 먼저 골라 주세요',hint:'레시피 상세의 「요리하기」로 시작해요.',actions:[{label:'레시피 보기',go:'list',dark:true}]});
  }
  function detail(recipe,resetEditor=true){
    const base=E.requirements(recipe,overrides(),ingredientsDict,sourceFiles.get('recipe_quantities_calculated.json')||[]);
    $('#quantity-save').dataset.recipeId=String(recipe.id);
    $('#detail-cook').dataset.cookRecipe=String(recipe.id);
    if(resetEditor){$('#quantity-servings').value=base.servings||'';$('#quantity-editor').value=base.rows.map(r=>r.amount==null?r.raw:`${r.name} ${r.amount}${r.unit}`).join('\n');}
    const people=1;
    const assessment=E.evaluate(recipe,fridge(),options(people));
    const labels={ready:'지금 냉장고로 만들 수 있어요',shortage:'부족한 재료가 있어요',unknown:'수량 기준 확인 필요'};
    $('#quantity-status').textContent=labels[assessment.status];
    $('#quantity-status').dataset.status=assessment.status; // 부족=주황 · 가능=초록 · 확인 필요=회색 (CSS)
    $('#quantity-rows').innerHTML=assessment.rows.map(r=>`<li><b>${esc(r.name)}</b> · 필요 ${r.need==null?'수량 확인 필요':esc(amount({amount:r.need,unit:r.unit}))} · 보유 ${r.available==null?'수량·단위 확인 필요':esc(amount({amount:r.available,unit:r.unit}))}${r.missing?' · 미보유':r.shortage>0?` · ${esc(amount({amount:r.shortage,unit:r.unit}))} 부족`:''}</li>`).join('');
    message('#quantity-message','');
  }
  function saveQuantities(){
    const recipeId=Number($('#quantity-save').dataset.recipeId), servings=Number($('#quantity-servings').value);
    if(!Number.isFinite(servings)||servings<0.1||servings>100){message('#quantity-message','원문 수량의 기준 인분을 0.1~100 범위로 입력해 주세요.');return;}
    const lines=$('#quantity-editor').value.split('\n').map(s=>s.trim()).filter(Boolean);
    const rows=lines.map(s=>provenance(E.parseLine(s,ingredientsDict),'user','U','user',{parsed:'calc'}));
    if(!rows.length||rows.some(r=>r.amount==null||!r.name)){message('#quantity-message','각 줄을 ‘재료 이름 수량단위’로 입력해 주세요. 예: 두부 150g');return;}
    const record=provenance({recipeId,servings,ingredients:rows,updatedAt:new Date().toISOString(),confirmedBy:owner(),meta:{note:'사용자가 직접 확인한 기준 인분과 재료 수량. 공공 API의 검증값이 아님.'}},'user','U','user',{updatedAt:'calc',confirmedBy:'calc'});
    const next=[...overrides().filter(r=>r.recipeId!==recipeId),record];
    try{localStorage.setItem('ft_recipe_quantities',JSON.stringify(next));window.pushPrivate?.(['recipe_quantities']);detail(recipes.find(r=>r.id===recipeId));message('#quantity-message','원본 수량 기준을 저장했어요. 1인분으로 환산해 비교해요.');}
    catch{message('#quantity-message','저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.');}
  }
  // 이 레시피에 쓰이는 냉장고 재료 (기한 지난 것 제외)
  function matchedStock(recipe){
    const assessment=E.evaluate(recipe,fridge(),options(1));
    // v0.9.45: 홈·상세와 같은 기준(usesIng: 레시피 재료 글에 그 재료가 들어 있는지)도 함께 봄.
    // 수량 표가 정리되지 않은 레시피는 rows 이름이 '재료 두부(50g)'처럼 남아 이름이 안 맞아, 홈에서는 '내 재료 4종'인데 여기서는 '재료가 없어요'로 나오던 문제 수정
    const same=s=>assessment.rows.some(r=>r.name===E.canonical(s.name,ingredientsDict))||(typeof usesIng==='function'&&usesIng(recipe,s.name));
    return {assessment,matched:fridge().map((s,i)=>({s,i,q:E.stockAmount(s)})).filter(({s})=>!s.demo&&(!s.exp||s.exp>=E.day(new Date()))&&same(s))};
  }
  // 기본 사용량: 레시피 1인분 필요량 → 없으면 개·모·대·장 1개 / g·mL 100 (보유량을 넘지 않게)
  const COUNT_UNITS=['개','모','대','장','쪽','줄기','봉','캔','컵','공기'];
  function defaultUse(need,q){
    if(!q||!(q.amount>0))return '';
    if(need!=null&&need>0)return Math.min(need,q.amount);
    return Math.min(COUNT_UNITS.includes(q.unit)?1:100,q.amount);
  }
  let pendingRecipe=null;
  function showChoice(recipeId){pendingRecipe=recipeId;$('#cook-choice').hidden=false;$('#cc-fridge').focus();}
  function hideChoice(){$('#cook-choice').hidden=true;}
  function cookStep(n){
    $('#cook-step1').hidden=n!==1;$('#cook-step2').hidden=n!==2;$('#cook-form').hidden=n===3;$('#cook-done').hidden=n!==3;
    $$('#cook-steps li').forEach(li=>{const k=Number(li.dataset.cs);li.classList.toggle('on',k===n);li.classList.toggle('done',k<n);});
  }
  function openCook(recipeId,context=null,force=false){
    const recipe=recipes.find(r=>r.id===recipeId);if(!recipe)return;
    // 요리 자랑을 눌렀는데 냉장고에 이 레시피 재료가 하나도 없으면: 재료 등록하러 가기 / 재료 없이 바로 자랑하기
    if(!force&&!context&&!matchedStock(recipe).matched.length){showChoice(recipeId);return;}
    $('#cook').classList.remove('cook-none');
    cooking={recipeId,context,token:`cook-${Date.now()}-${++sequence}`,actorId:owner(),stockSnapshot:JSON.stringify(fridge()),complete:false};
    $('#cook-title').textContent=recipe.name;
    $('#cook-submit').disabled=false;
    message('#cook-status','');
    renderCookingRows();cookStep(1);go('cook');
  }
  function renderCookingRows(){
    if(!cooking)return;
    const recipe=recipes.find(r=>r.id===cooking.recipeId),{assessment,matched}=matchedStock(recipe);
    $('#cook-rows').innerHTML=matched.length?matched.map(({s,i,q})=>{
      const need=assessment.rows.find(r=>r.name===E.canonical(s.name,ingredientsDict)&&r.unit===q?.unit)?.need;
      const stepBy=/^(g|mL)$/.test(q?.unit||'')?10:/^(kg|L)$/.test(q?.unit||'')?0.1:1;
      return `<div class="cook-row" data-stock-index="${i}"><span class="cr-ico" aria-hidden="true">${typeof ingIcon==='function'?ingIcon(s.name):''}</span><span class="cr-name"><b>${esc(s.name)}</b><span class="mu">보유 ${esc(s.qty||'수량 없음')}</span></span>${q&&q.amount>0?`<span class="cr-in"><button type="button" class="cr-b" data-cr="-${stepBy}" aria-label="${esc(s.name)} 줄이기">−</button><input class="in cook-amount" type="number" min="0" max="${q.amount}" step="any" placeholder="0" value="${defaultUse(need,q)}" aria-label="${esc(s.name)} 사용량"><span class="cr-unit">${esc(q.unit)}</span><button type="button" class="cr-b" data-cr="${stepBy}" aria-label="${esc(s.name)} 늘리기">+</button></span>`:`<button class="link-btn cr-fix" type="button" data-fix-qty="${esc(s.name)}">보유 양 입력</button>`}</div>`;
    }).join(''):'<p class="mu">사용량을 기록할 냉장고 재료가 없어요.</p>';
    // 냉장고에 없는 재료: 상세 「필요한 재료」와 같은 기준(양념 제외, 이름만) — v0.9.43 5회차 E8
    const missing=typeof missingOf==='function'?cleanIngNames([...new Set(missingOf(recipe).map(r=>r.name))]):[];
    $('#cook-missing').innerHTML=missing.length?`<div class="cook-miss"><span class="cm-lb">없는 재료</span><span class="cm-chips">${missing.map(x=>`<span class="chip gr">${esc(x)}</span>`).join('')}</span><button class="link-btn" type="button" data-open-fridge>재료 등록</button></div>`:'';
  }
  // ① → ② : 입력값 확인 후 사용할 양 요약 + 조리 순서
  function readUses(){
    const before=fridge(), uses=[];
    for(const row of $$('#cook-rows .cook-row')){
      const input=row.querySelector('.cook-amount');if(!input||!input.value.trim())continue;
      const n=Number(input.value);if(!Number.isFinite(n)||n<0)throw Error('사용량은 0 이상의 숫자로 입력해 주세요.');
      if(n===0)continue;
      const item=before[Number(row.dataset.stockIndex)],q=E.stockAmount(item);
      if(q&&n>q.amount)throw Error(`${item.name}${josa(item.name,'은','는')} 냉장고에 ${item.qty}만 있어요.`);
      uses.push(provenance({name:item.name,amount:n,unit:q.unit,urgent:isUrgent(item),dday:dday(item.exp)},'user','U','user',{urgent:'calc',dday:'calc'}));
    }
    if(!uses.length)throw Error($$('#cook-rows .cook-amount').length?'실제로 사용한 재료의 양을 한 가지 이상 입력해 주세요.':'냉장고 재료의 보유 양을 먼저 입력해 주세요. (「보유 양 입력」)');
    return {before,uses};
  }
  function goCooking(){
    try{
      const {uses}=readUses(), recipe=recipes.find(r=>r.id===cooking.recipeId);
      $('#cook-summary').innerHTML=uses.map(u=>`<li><b>${esc(u.name)}</b> ${u.amount}${esc(u.unit)}</li>`).join('');
      $('#cook-recipe-steps').innerHTML=(recipe.steps||[]).map(st=>`<li>${esc(String(st.text||st).replace(/^\d+\.\s*/,''))}</li>`).join('')||'<li class="mu">조리 순서 정보가 없어요</li>';
      message('#cook-status','');cookStep(2);scrollTo(0,0);
    }catch(e){message('#cook-status',e.message);}
  }
  function saveCooking(){
    if(!cooking||cooking.complete)return;
    try{
      if(cooking.actorId!==owner())throw Error('로그인 사용자가 바뀌었어요. 조리 완료 화면을 다시 열어 주세요.');
      if(cooking.stockSnapshot!==JSON.stringify(fridge()))throw Error('냉장고가 바뀌었어요. 화면을 다시 열고 사용량을 확인해 주세요.');
      const people=1;
      const {before,uses}=readUses();
      const after=E.consume(before,uses,{dictionary:ingredientsDict});
      const oldLogs=store.get('cooking_logs',[]);
      if(oldLogs.some(r=>r.id===cooking.token))return;
      const record=provenance({id:cooking.token,recipeId:cooking.recipeId,people,actorId:owner(),createdAt:new Date().toISOString(),uses,stockBefore:before,stockAfter:after,plan:cooking.context},'user','U','user',{id:'calc',people:'calc',actorId:'calc',createdAt:'calc',stockBefore:'calc',stockAfter:'calc',plan:'calc'});
      const changes={fridge:after,cooking_logs:[...oldLogs,record],flog:[...store.get('flog',[]),...uses.map(u=>({name:u.name,t:record.createdAt,kind:'used',urgent:u.urgent,amount:u.amount,unit:u.unit,cookingLogId:record.id}))]};
      if(cooking.context){
        const plan=store.get(cooking.context.key,null),index=cooking.context.index;
        if(!plan||plan.createdAt!==cooking.context.createdAt||plan.meals[index]?.recipeId!==cooking.recipeId||plan.meals[index]?.status==='completed')throw Error('식사 계획이 변경되었거나 이미 완료된 끼니예요.');
        plan.meals[index]={...plan.meals[index],status:'completed',cookingLogId:record.id};
        changes[cooking.context.key]=plan;
      }
      // Commit related JSON keys together; restore originals if any write fails.
      const originals=new Map(Object.keys(changes).map(k=>[k,localStorage.getItem('ft_'+k)]));
      try{for(const [key,value] of Object.entries(changes))localStorage.setItem('ft_'+key,JSON.stringify(normalizeStored(key,value)));window.pushPrivate?.(Object.keys(changes));}
      catch(e){for(const [key,value] of originals){try{if(value===null)localStorage.removeItem('ft_'+key);else localStorage.setItem('ft_'+key,value);}catch{}}throw Error('저장하지 못해 재고 반영을 취소했어요. 저장 공간을 확인해 주세요.');}
      cooking.complete=true;$('#cook-submit').disabled=true;
      // ③ 조리 완료: 냉장고에서 뺀 양(전 → 후)을 보여 주고 다음 행동
      const left=name=>after.find(x=>x.name===name)?.qty||'다 씀';
      $('#cook-diff').innerHTML=uses.map(u=>`<li><b>${esc(u.name)}</b><span>${esc(before.find(x=>x.name===u.name)?.qty||'')} <i>→</i> <strong>${esc(left(u.name))}</strong></span><em>−${u.amount}${esc(u.unit)}</em></li>`).join('');
      $('#cook-post').textContent=owner()==='guest'?'로그인하고 요리 자랑하기':'요리 자랑하기';
      cookStep(3);scrollTo(0,0);
      message('#cook-status','');
      fridgeChanged();refresh();root.mealPlanner?.refresh();
    }catch(e){message('#cook-status',e.message);}
  }
  function renderPostCooking(){
    const id=Number($('#w-recipe').value);
    const rows=store.get('cooking_logs',[]).filter(r=>r.recipeId===id&&r.actorId===owner()&&!posts.some(p=>p.cookingLogId===r.id));
    // 활용한 재료 가져오기: 이 레시피의 가장 최근 조리 완료 기록을 자동으로 고르고, 무엇을 얼마나 썼는지 바로 보여 줌
    const latest=[...rows].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))[0];
    $('#w-used').innerHTML=rows.length?`<select class="in w-rec${rows.length>1?'':' one'}" id="w-cooking-record" aria-label="가져올 조리 완료 기록"><option value="">가져오지 않음</option>${rows.map(r=>`<option value="${esc(r.id)}"${r===latest?' selected':''}>${esc(new Date(r.createdAt).toLocaleString('ko-KR'))} · 재료 ${r.uses.length}종</option>`).join('')}</select>`
      :`<p class="mu">「조리하기」를 끝내면 자동으로 붙어요.</p>`;
    syncUsedPreview();
  }
  function syncUsedPreview(){
    const ul=$('#w-used-list'),sel=$$('#w-cooking-record')[0],id=sel?sel.value:'';if(!ul)return;
    const r=store.get('cooking_logs',[]).find(x=>x.id===id);
    ul.innerHTML=r?r.uses.map(u=>`<li><span class="chip ing">${esc(u.name)} <i>${u.amount}${esc(u.unit||'')}</i></span></li>`).join(''):'';
  }
  document.addEventListener('change',e=>{if(e.target.id==='w-cooking-record')syncUsedPreview();});
  function postUsage(recipeId){
    const id=$('#w-cooking-record')?.value;
    if(!id)return {id:null,uses:[]};
    const record=store.get('cooking_logs',[]).find(r=>r.id===id&&r.recipeId===recipeId&&r.actorId===owner());
    if(!record||posts.some(p=>p.cookingLogId===id))throw Error('연결할 수 없는 조리 기록이에요. 레시피를 다시 선택해 주세요.');
    return {id,uses:record.uses.map(u=>({name:u.name,urgent:u.urgent,dday:u.dday,amount:u.amount,unit:u.unit}))};
  }
  document.addEventListener('click',e=>{
    // v0.9.74: 보유 양이 없는 재료 → 마이페이지 냉장고에서 그 재료를 펼쳐 바로 입력, 뒤로(<) 오면 요리하기 ①을 다시 그림
    const fixQty=e.target.closest('[data-fix-qty]');if(fixQty){openFridge();if(typeof frOpen!=='undefined'){frOpen=fixQty.dataset.fixQty;frReturnCook=true;renderFridge();}return;}
    const fridgeButton=e.target.closest('[data-open-fridge]');if(fridgeButton){hideChoice();openFridge();return;}
    const cookButton=e.target.closest('[data-cook-recipe]');if(cookButton){openCook(Number(cookButton.dataset.cookRecipe));return;}
    if(e.target.closest('#quantity-save'))saveQuantities();
    if(e.target.closest('#cook-post')&&cooking?.complete){writeRecipeId=cooking.recipeId;go('write');const select=$('#w-cooking-record');if(select){select.value=cooking.token;select.dispatchEvent(new Event('change'));}}
    if(e.target.closest('#cook-go'))goCooking();
    const cb=e.target.closest('#cook-rows .cr-b');
    if(cb){const input=cb.parentNode.querySelector('.cook-amount'),d=Number(cb.dataset.cr),max=Number(input.max)||Infinity;
      input.value=String(Math.round(Math.min(max,Math.max(0,(Number(input.value)||0)+d))*100)/100);}

    if(e.target.closest('#cc-close')||e.target.id==='cook-choice')hideChoice();
    if(e.target.closest('#cc-fridge')){hideChoice();openFridge();}
    if(e.target.closest('#cc-write')){hideChoice();writeRecipeId=pendingRecipe;go('write');}
  });
  $('#cook-form').addEventListener('submit',e=>{e.preventDefault();saveCooking();});
  document.addEventListener('meal-data-ready',refresh);
  root.inventoryUI={refresh,detail,openCook,cookStep,renderPostCooking,postUsage,overrides,options};
  refresh();
})(globalThis);
// v0.9.53: 조리하기 화면의 뒤로(<) — ②조리하기에서는 ①사용량 확인으로, 그 밖에는 들어온 화면으로 (app.js의 [data-back] 처리)
document.addEventListener('click',e=>{
  if(!e.target.closest||!e.target.closest('#cook-back'))return;
  const s2=document.querySelector('#cook-step2');
  if(s2&&!s2.hidden){e.stopPropagation();e.preventDefault();window.inventoryUI.cookStep(1);const st=document.querySelector('#cook-status');if(st)st.textContent='';}
},true);
