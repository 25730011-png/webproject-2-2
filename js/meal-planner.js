/* Forecast on a copy of stock; actual deduction only happens on cooking confirmation. */
(function (root) {
  'use strict';
  const dateKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const plusDay = (key, n) => { const d = new Date(key + 'T12:00:00'); d.setDate(d.getDate() + n); return dateKey(d); };
  function build({ recipes, stock, people, count, start, today, matches, excluded = [], overrides = [], dictionary = [], catalog = [] }) {
    if (!Number.isInteger(people) || people < 1 || people > 10 || !Number.isInteger(count) || count < 1 || count > 7 || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(new Date(start + 'T12:00:00').getTime()) || plusDay(start, 0) !== start || start < today) throw new Error('인원수(1~10), 끼니 수(1~7), 오늘 이후의 시작일을 확인해 주세요.');
    let virtualStock = stock.map(s => ({...s}));
    const candidates = recipes.filter(p => ['J', 'A', 'U'].includes(p.flag) && p.meta && !['dummy'].includes(p.meta.source) && !(p.meta.dummy || []).some(k => ['name', 'ingredientsText', 'steps'].includes(k)) && p.ingredientsText && p.steps?.length && !excluded.includes(p.id));
    const usedIds = new Set(), covered = new Set();
    const meals = [];
    for (let i = 0; i < count; i++) {
      const date = plusDay(start, i);
      const safe = virtualStock.filter(i => !i.demo && (!i.exp || i.exp >= date));
      const rows = candidates.filter(p => !usedIds.has(p.id)).map(p => {
        const hits = safe.filter(s => matches(p, s.name));
        // A recipe requiring a known expired fridge ingredient is not proposed for that day.
        if (stock.some(s => !s.demo && s.exp && s.exp < date && matches(p, s.name) && !safe.some(t => root.InventoryEngine.canonical(t.name, dictionary) === root.InventoryEngine.canonical(s.name, dictionary)))) return null;
        const assessment = root.InventoryEngine.evaluate(p, virtualStock, {people, date, overrides, dictionary, catalog});
        if (assessment.servings != null && assessment.status === 'shortage') return null;
        const urgent = hits.filter(s => s.exp && s.exp <= plusDay(date, 2));
        const fresh = hits.filter(s => !covered.has(s.name));
        const linked = hits.filter(s => covered.has(s.name));
        return { p, hits, urgent, linked, assessment, score: urgent.length * 100 + fresh.length * 10 + linked.length * 3 };
      }).filter(r => r && r.hits.length).sort((a, b) => Number(b.assessment.status === 'ready') - Number(a.assessment.status === 'ready') || b.score - a.score || String(a.p.id).localeCompare(String(b.p.id)));
      const row = rows[0];
      if (!row) { meals.push({ date, recipeId: null, reason: '기한과 재료 조건에 맞는 중복 없는 레시피가 없어요.' }); continue; }
      usedIds.add(row.p.id);
      const verified = row.assessment.status === 'ready';
      const predictedUse = verified ? row.assessment.rows.map(r => ({name:r.name, amount:r.need, unit:r.unit})) : [];
      if (verified) virtualStock = root.InventoryEngine.consume(virtualStock, predictedUse, {date, dictionary});
      meals.push({ date, recipeId: row.p.id, recipeName: row.p.name, recipeFlag: row.p.flag,
        ingredientsText: row.p.ingredientsText, matched: row.hits.map(s => s.name),
        urgent: row.urgent.map(s => ({ name: s.name, exp: s.exp })), linked: row.linked.map(s => s.name),
        quantityStatus: verified ? 'verified' : 'unverified', remainingQuantity: verified ? virtualStock.map(s => ({name:s.name, qty:s.qty})) : null,
        predictedUse, requirements: row.assessment.rows, missingNames: row.assessment.missingNames, status: 'planned',
        meta: { source: 'calc', real: ['recipeId', 'recipeName', 'recipeFlag', 'ingredientsText'], calc: ['date', 'matched', 'urgent', 'linked', 'quantityStatus'], empty: ['remainingQuantity'] } });
      row.hits.forEach(s => covered.add(s.name));
    }
    return { schemaVersion: 1, flag: 'C', people, count, start, stockSnapshot: stock, excludedRecipeIds: excluded,
      meals, meta: { source: 'calc', calc: ['schemaVersion', 'flag', 'meals'], user: ['people', 'count', 'start', 'stockSnapshot', 'excludedRecipeIds'],
        note: 'C=계산 결과. 확인된 기준 인분·단위가 있는 레시피만 가상 재고를 차감하여 예상 잔여량 계산. 미확인은 조건부 추천. 실제 재고는 조리 완료 확인 때만 차감.' } };
  }
  root.MealPlanEngine = { build, dateKey, plusDay };
  if (typeof document === 'undefined') return;
  let plan = null;
  const ownerKey = () => 'meal_plan_' + encodeURIComponent(store.get('user', null)?.id || 'guest');
  let activeOwner = '';
  const status = text => { $('#plan-status').textContent = text; };
  const snapshot = () => JSON.stringify(fridge());
  function render() {
    $('#plan-export').hidden = !plan;
    $('#plan-rebuild').hidden = !plan || plan.people !== 1;
    if (!plan) { $('#plan-results').innerHTML = ''; return; }
    // 끼니 카드: 날짜·요리 이름·쓰는 재료·버튼만 먼저 보이고, 나머지 계산 내용은 「자세히」 안에
    const dayKo = d => { const x = new Date(d + 'T12:00:00'); return isNaN(x) ? esc(d) : `${x.getMonth() + 1}/${x.getDate()}(${'일월화수목금토'.charAt(x.getDay())})`; };
    // v0.9.51: 계획은 '앞으로 만들 끼니'가 먼저 — 남은 끼니를 1번째부터 다시 세어 위에 두고, 조리 완료한 끼니는 아래에 접어 둠.
    // 글자 버튼은 지금 만들 끼니의 「조리하기」 하나뿐. 레시피 보기 = 책, 다른 요리로 바꾸기 = 새로 고침 아이콘 (다른 화면과 같은 아이콘)
    const open = plan.meals.findIndex(x => x.recipeId && x.status !== 'completed');
    const card = (m, i, no) => { const done = m.status === 'completed', can = !done && plan.people === 1, now = i === open;
      if (!m.recipeId) return `<article class="card meal"><p class="meal-when">${no}번째 끼니 · ${dayKo(m.date)}</p><p class="mu">${esc(m.reason)}</p></article>`;
      // v0.9.54: 카드를 한 줄로 — 사진 · (몇 번째·날짜 / 요리 이름 / 내 재료 n종) · 다른 요리 아이콘. 진한 「조리하기」는 지금 만들 끼니에만, 나머지 정보는 「재료·계산 보기」 안으로
      const r = recipes.find(x => x.id === Number(m.recipeId));
      return `<article class="card meal${done ? ' done' : now ? ' now' : ''}"><div class="meal-row"><div class="meal-top" data-go="detail" data-id="${Number(m.recipeId)}" role="button" tabindex="0" aria-label="${esc(m.recipeName)} 레시피 보기">${r && typeof imgBox === 'function' ? imgBox(r, '', '요리 사진', typeof thumbOf === 'function' ? thumbOf(r) : undefined) : ''}
        <div><p class="meal-when">${done ? '' : `${no}번째 끼니 · `}${dayKo(m.date)}${done ? ' · 조리 완료' : ''}</p><b>${esc(m.recipeName)}</b><p class="meal-count">내 재료 ${m.matched.length}종</p></div></div>
        ${can ? `<span class="meal-nav"><button type="button" data-plan-prev="${i}" aria-label="이전 요리로" title="이전 요리로"${past.length && past[past.length - 1].i === i ? '' : ' disabled'}>${uiIcon('chevron-left')}</button><button type="button" data-plan-replace="${i}" aria-label="다른 요리로" title="다른 요리로">${uiIcon('chevron-right')}</button></span>` : ''}</div>
      <details class="meal-more"><summary>재료·계산 보기</summary>
        <p class="meal-use">${m.matched.map(x => `<span class="chip">${esc(x)}</span>`).join('')}</p>
        ${m.urgent.length ? `<p>기한이 가까운 재료: ${m.urgent.map(s => `${esc(s.name)} (${esc(s.exp)})`).join(' · ')}</p>` : ''}
        ${m.linked.length ? `<p>앞 끼니에서 이어 쓰는 재료: ${m.linked.map(esc).join(' · ')}</p>` : ''}
        ${m.predictedUse?.length ? `<p>쓸 양: ${m.predictedUse.map(q=>`${esc(q.name)} ${q.amount}${esc(q.unit)}`).join(' · ')}</p><p>예상 남은 양: ${m.remainingQuantity.length ? m.remainingQuantity.map(q=>`${esc(q.name)} ${esc(q.qty)}`).join(' · ') : '내 재료 모두 사용'}</p>` : ''}
        ${m.missingNames?.length ? `<p>더 필요한 재료: ${m.missingNames.map(esc).join(' · ')}</p>` : ''}
        <p>전체 재료: ${esc(m.ingredientsText)}</p>
        <p class="mu">${done ? '실제 사용량이 냉장고에 반영됐어요.' : m.quantityStatus === 'verified' ? '1인분 수량 기준으로 계산했어요.' : '기준 인분·수량을 확인해야 하는 레시피예요.'} ${typeof typeTag === 'function' ? typeTag('calc') : ''}</p></details>
      ${can && now ? `<button class="btn dk meal-cook" type="button" data-plan-cook="${i}">조리하기</button>` : ''}</article>`; };
    const rows = plan.meals.map((m, i) => ({ m, i })), todo = rows.filter(x => x.m.status !== 'completed'), doneRows = rows.filter(x => x.m.status === 'completed');
    $('#plan-results').innerHTML = todo.map((x, k) => card(x.m, x.i, k + 1)).join('')
      + (doneRows.length ? `<details class="plan-done"><summary>조리 완료 ${doneRows.length}끼</summary>${doneRows.map(x => card(x.m, x.i, 0)).join('')}</details>` : '');
    $('#plan-rebuild').hidden = !plan || plan.people !== 1 || !doneRows.length; // 조리한 끼니가 있을 때만: 남은 끼니를 지금 냉장고에 맞춰 다시 추천
  }
  // v0.9.57: 「더 보기」 대신 시작 날짜를 칩으로 고름 (오늘부터 7일). 값은 숨은 #plan-start에 그대로 넣어 계산 코드는 같음
  function renderDays() {
    const box = document.querySelector('#plan-days'); if (!box) return;
    const sel = $('#plan-start').value, W = ['일', '월', '화', '수', '목', '금', '토'];
    box.innerHTML = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); const k = dateKey(d);
      return `<button type="button" class="plan-day${k === sel ? ' on' : ''}" role="radio" aria-checked="${k === sel}" data-day="${k}"><span>${i === 0 ? '오늘' : i === 1 ? '내일' : W[d.getDay()]}</span><b>${d.getMonth() + 1}/${d.getDate()}</b></button>`; }).join('');
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-day]'); if (!b) return;
    $('#plan-start').value = b.dataset.day; renderDays();
  });
  function refresh() {
    const key = ownerKey();
    {
      activeOwner = key;
      const saved = store.get(key, null);
      plan = saved?.schemaVersion === 1 && Array.isArray(saved.meals) ? saved : null;
      if (plan) { $('#plan-count').value = plan.count; $('#plan-start').value = plan.start; }
    }
    $('#plan-start').min = dateKey(new Date());
    if (!$('#plan-start').value || $('#plan-start').value < dateKey(new Date())) $('#plan-start').value = dateKey(new Date());
    renderDays();
    $('#plan-generate').disabled = !recipes.length;
    status(loadFailed ? '레시피를 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.' : !recipes.length ? '레시피를 불러오는 중이에요. 잠시 후 다시 열어 주세요.' : plan && (JSON.stringify(plan.stockSnapshot) !== snapshot() || plan.start < dateKey(new Date())) ? (plan.meals.some(m => m.status === 'completed') ? '' : '냉장고나 날짜가 바뀌었어요. 계획을 다시 만들어 주세요.') : '실제 레시피와 직접 등록한 재료를 사용해요. 예시 레시피·예시 냉장고는 제외해요.');
    if (plan && plan.people !== 1) status('이전 여러 인분 계획은 보관했어요. 혼자 먹는 한 끼 기준으로 새 계획을 만들어 주세요.');
    render();
  }
  // 끼니를 넘긴 기록 (이 화면을 보는 동안만): past = 넘기기 전 계획들, ahead = ‹로 되돌린 뒤 다시 갈 수 있는 계획들
  let past = [], ahead = [];
  function restore(p) { plan = p; store.set(ownerKey(), plan); render(); status(''); }
  function generate(excluded = [], retainCompleted = false, keepTrail = false) {
    try {
      if (!recipes.length) throw new Error('레시피를 먼저 불러와 주세요.');
      if (retainCompleted && plan?.people !== 1) throw Error('1인분 기준으로 새 계획을 만들어 주세요.');
      const completed = retainCompleted && plan ? plan.meals.filter(m => m.status === 'completed') : [];
      const requested = Number($('#plan-count').value), people = 1, start = $('#plan-start').value;
      if (!Number.isInteger(requested) || requested < 1 || requested > 7 || !Number.isInteger(people) || people < 1 || people > 10 || (!retainCompleted && start < dateKey(new Date()))) throw Error('끼니 수·시작일을 확인해 주세요.');
      if (completed.length > requested) throw Error('끼니 수를 완료한 끼니 수 이상으로 설정해 주세요.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(new Date(start+'T12:00:00').getTime()) || plusDay(start,0)!==start) throw Error('올바른 시작일을 입력해 주세요.');
      if (requested > completed.length && !fridge().some(s => !s.demo && (!s.exp || s.exp >= dateKey(new Date())))) throw new Error('남은 계획에 사용할 재료가 없어요. 냉장고에 재료를 등록해 주세요.');
      const nextStart = completed.length ? [dateKey(new Date()), plusDay(start, completed.length), plusDay(completed[completed.length-1].date, 1)].sort().pop() : start;
      const exclusions = [...new Set([...excluded, ...completed.map(m => m.recipeId)])];
      const next = requested === completed.length ? {schemaVersion:1,flag:'C',people,count:requested,start,stockSnapshot:fridge(),excludedRecipeIds:exclusions,meals:[],meta:{source:'calc'}} : build({ recipes, stock: fridge(), people, count: requested - completed.length, start: nextStart, today: dateKey(new Date()), matches: usesIng, excluded: exclusions, overrides: store.get('recipe_quantities', []), dictionary: ingredientsDict, catalog:sourceFiles.get('recipe_quantities_calculated.json')||[] });
      plan = {...next, count:requested, start, meals:[...completed,...next.meals]};
      plan.meta.calc ||= [];
      plan.createdAt = new Date().toISOString(); plan.meta.calc.push('createdAt');
      plan = normalizeStored(ownerKey(), plan);
      if (!keepTrail) { past = []; ahead = []; }
      store.set(ownerKey(), plan);
      const persisted = store.get(ownerKey(), null)?.createdAt === plan.createdAt;
      render();
      status(`${plan.meals.filter(m => m.recipeId).length}끼를 추천했어요.${persisted ? '' : ' 저장 공간 문제로 보관하지 못했어요. 계획 파일을 내려받아 주세요.'}`);
    } catch (e) { status(e.message); }
  }
  $('#plan-form').addEventListener('submit', e => { e.preventDefault(); generate(); });
  const stepCount = d => { const el = $('#plan-count'); el.value = String(Math.min(7, Math.max(1, (Number(el.value) || 3) + d))); };
  $('#plan-minus').addEventListener('click', () => stepCount(-1));
  $('#plan-plus').addEventListener('click', () => stepCount(1));
  $('#plan-results').addEventListener('click', e => {
    const cook = e.target.closest('[data-plan-cook]');
    if (cook && plan) {
      if (plan.people !== 1) { status('1인분 기준으로 새 계획을 만들어 주세요.'); return; }
      const index = Number(cook.dataset.planCook);
      const first = plan.meals.findIndex(m => m.recipeId && m.status !== 'completed');
      if (index !== first) { status('앞 끼니를 먼저 조리해 주세요.'); return; }
      root.inventoryUI.openCook(plan.meals[index].recipeId, {key:ownerKey(), index, createdAt:plan.createdAt, people:plan.people});
      return;
    }
    const pv = e.target.closest('[data-plan-prev]');
    if (pv && plan) { // ‹ 방금 넘기기 전 계획으로
      const i = Number(pv.dataset.planPrev), last = past[past.length - 1];
      if (!last || last.i !== i) return;
      past.pop(); ahead.push({ i, plan }); restore(last.plan); return;
    }
    const b = e.target.closest('[data-plan-replace]'); if (!b || !plan) return;
    const i = Number(b.dataset.planReplace), m = plan.meals[i], before = plan;
    const fw = ahead[ahead.length - 1];
    if (fw && fw.i === i) { ahead.pop(); past.push({ i, plan: before }); restore(fw.plan); return; } // › 되돌렸던 것을 다시 앞으로
    generate([...new Set([...plan.excludedRecipeIds, m.recipeId])], true, true);
    if (plan !== before) { past.push({ i, plan: before }); ahead = []; render(); }
  });
  $('#plan-rebuild').addEventListener('click', () => generate(plan?.excludedRecipeIds || [], true));
  $('#plan-export').addEventListener('click', () => {
    if (!plan) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = `meal-plan-${plan.start}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  root.mealPlanner = { refresh };
  refresh();
  // Refresh when asynchronous source loading completes, including failure/empty states.
  document.addEventListener('meal-data-ready', refresh);
})(globalThis);
