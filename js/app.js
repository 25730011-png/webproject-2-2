// 화면 전환 · 탭 · TOP 버튼 (와이어프레임용 최소 동작)
const TAB_OF = {home:'home',plan:'home',cook:'list',list:'list',detail:'list',feed:'feed',post:'feed',write:'feed',rank:'rank',my:'my',new:'my',spec:'my',login:''};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

let curScreen = null, lastScreen = 'home', navBack = false; const navStack = [];
// v0.9.45: 로그인이 필요해서 로그인 화면으로 보낸 경우, 로그인하면 하려던 화면으로 돌아감 (예: 조리 완료 → 요리 자랑하기 → 로그인 → 요리 자랑 작성)
let afterLogin = null;
const scrollPos = {}; // 화면별 마지막 스크롤 위치 — 「돌아가기」로 오면 그 위치로 복원 (목록 → 상세 → 돌아가기)
function go(id) {
  // v0.9.76: 주소로 바로 열거나 새로고침했을 때 빈 화면이 되지 않게 — 고를 레시피·게시물이 없으면 목록으로, 로그인 전 레시피 등록은 로그인부터
  if (id === 'detail' && typeof detailId !== 'undefined' && detailId == null) id = 'list';
  if (id === 'post' && typeof postId !== 'undefined' && postId == null) id = 'feed';
  if (id === 'new' && !store.get('user', null)) { afterLogin = { to: 'new' }; id = 'login'; setTimeout(() => authMsg('레시피를 등록하려면 로그인해 주세요.', false), 0); }
  const back = navBack;
  if (curScreen === 'login' && id !== 'login' && afterLogin) { let u = null; try { u = localStorage.getItem('ft_user'); } catch {} if (!u) afterLogin = null; } // 로그인하지 않고 나가면 '돌아갈 화면'은 잊음
  if (curScreen) scrollPos[curScreen] = scrollY;
  if (curScreen && curScreen !== id && !navBack) navStack.push(curScreen);
  navBack = false;
  lastScreen = navStack[navStack.length - 1] || 'home';
  curScreen = id;
  $$('.screen').forEach(s => s.classList.toggle('on', s.id === id));
  if (id === 'cook') globalThis.inventoryUI?.refresh?.(); // v0.9.70: 레시피 없이 들어오면 안내 화면
  $$('.tabbar button').forEach(b => { const selected=b.dataset.go===TAB_OF[id]; b.classList.toggle('on',selected); b.setAttribute('aria-current',selected?'page':'false'); });
  $('.tabbar').style.display = id === 'login' ? 'none' : 'flex';
  // (v0.9.33) 피드의 게시물 단위 스크롤 맞춤(scroll-snap)은 휴대폰에서 스크롤이 튀어서 사용하지 않음
  window.scrollTo(0, 0);
  if (location.hash.slice(1) !== id) history.replaceState(history.state, '', '#' + id); // v0.9.76: 기록 표시(state)는 그대로 두고 주소만 바꿈
  if (id === 'list') renderList(); // 레시피 화면은 열 때마다 검색어·조건·보유 재료 기준으로 다시 그림
  if (id === 'rank') renderRank();
  if (id === 'my') renderMy();
  if (id === 'new') $('#n-author').textContent = `작성자: ${nickname()}`;
  if (id === 'home') renderHome();
  if (id === 'plan') window.mealPlanner?.refresh();
  if (id === 'feed') { renderFeed(); searchPosts(); }
  if (id === 'write') openWrite();
  if (id === 'detail' && typeof syncDetailBar === 'function') { const bar = $('#detail .d-actions'); if (bar) bar.classList.remove('show'); setTimeout(syncDetailBar, 60); } // 상세를 새로 열 때마다 하단 버튼은 숨김에서 시작
  if (id === 'spec') renderSpec();
  window.inventoryUI?.refresh();
  if (back && scrollPos[id]) requestAnimationFrame(() => window.scrollTo(0, scrollPos[id])); // 돌아가기: 보던 위치로
}

document.addEventListener('click', e => {
  if (e.target.closest('[data-back]')) { let to = navStack.pop(); while (to && (to === curScreen || (to === 'write' && !store.get('user', null)))) to = navStack.pop(); /* 로그인 전에는 작성 화면이 곧바로 로그인으로 보내므로 건너뜀 */ navBack = true; go(to || 'home'); return; }
  if (e.target.closest('.tabbar [data-go]')) navStack.length = 0; // 하단 탭 = 새 출발
  const g = e.target.closest('[data-go]');
  if (g) {
    if (g.disabled) return;
    if (e.target.closest('[data-pvote],[data-pdel]')) return; // 피드 카드 안의 버튼
    if (g.dataset.mode === 'all') { flt.mineOnly = false; if (flt.sort === 'match') flt.sort = 'made'; listShown = PAGE; }
    if (g.dataset.id && openDetail(Number(g.dataset.id)) === false) return;
    if (g.dataset.post) openPost(Number(g.dataset.post)); // 게시물 카드
    return go(g.dataset.go);
  }
  const t = e.target.closest('[data-tab]'); // 탭(마이 · 목록 배지)
  if (t) {
    const wrap = t.closest('.screen');
    $$('.tabs button', wrap).forEach(b => { b.classList.toggle('on', b === t); b.setAttribute('aria-pressed',String(b === t)); });
    $$('.pane', wrap).forEach(p => p.classList.toggle('on', p.dataset.pane === t.dataset.tab));
  }
});

// 홈: 재료 칩 탭하면 삭제, 추천 칩 탭하면 추가, 2개 미만이면 검색 버튼 비활성
// 보유 재료 토글(홈·레시피 화면 공용 flt.mineOnly): 재료가 없으면 자동으로 꺼짐
function syncFind() { flt.mineOnly = myIngredients().length > 0; flt.allMine = false; if (flt.mineOnly && flt.sort === 'made') flt.sort = 'match'; if (!flt.mineOnly && flt.sort === 'match') flt.sort = 'made'; homeCount(); }
// 홈 검색·조건 → 레시피 화면으로. 조건은 flt 하나를 홈·레시피 화면이 같이 씀
// 홈 「레시피 찾기」는 재료 기반만: 보유 재료가 들어간 레시피 수를 버튼에 보여주고, 누르면 레시피 화면을 '보유 재료만' 켠 채 연다 (검색어·조건은 레시피 화면에서)
function homeCount() {} // v0.9.58: 히어로의 「레시피 보기」 링크 삭제 — 할 일 없음
// 홈 「레시피 찾기」: 요리 이름·재료로 레시피 검색 → 레시피 화면 (재료 등록은 마이페이지 › 냉장고)
function homeSearch() {
  const v = $('#ing-q').value.trim(); if (!v) { $('#ing-q').focus(); return; }
  Object.assign(flt, { category: null, time: null, level: null, method: null, flag: null, allMine: false, mineOnly: false });
  $('#rec-q').value = v; $('#ing-q').value = ''; listShown = PAGE; go('list');
}
$('#ing-search').addEventListener('click', homeSearch);
// 캐러셀(인기 요리 3장): 좌우 스와이프 + 점
function makeCarousel(root, track, dots) {
  const st = { i: 0, n: 0 };
  const goTo = i => { if (!st.n) return; st.i = (i + st.n) % st.n; $(track).style.transform = `translateX(-${st.i * 100}%)`; $(dots).innerHTML = Array.from({ length: st.n }, (_, k) => `<i class="${k === st.i ? 'on' : ''}"></i>`).join(''); };
  attachSwipe($(root), { left: () => goTo(st.i + 1), right: () => goTo(st.i - 1) });
  return { set(n) { st.n = n; goTo(0); } };
}
// =====================================================================
// 기반: 내 냉장고 (재료 · 남은 양 · 보관 기한) — 이 브라우저 localStorage 'ft_fridge' (사용자 데이터 U)
// 냉장고 기록 'ft_flog': 넣음(add) · 털어냄(used, 임박 여부) · 그냥 먹음(eaten) · 버림(discard) → 털이 리포트의 원천
// =====================================================================
const URGENT_D = 2; // 보관 기한 D-2 이내 = 임박
const fridge = () => store.get('fridge', []);
const setFridge = f => store.set('fridge', f);
const flog = (name, kind, extra = {}) => store.set('flog', [...store.get('flog', []), { t: new Date().toISOString(), name, kind, ...extra }]);
function dday(exp) { // 오늘 기준 남은 날 (0 = 오늘까지, 음수 = 지남), 보관 기한 없으면 null
  if (!exp) return null;
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((new Date(exp + 'T00:00:00') - t) / 86400000);
}
const isUrgent = it => { const d = dday(it.exp); return d !== null && d >= 0 && d <= URGENT_D; };
const isExpired = it => { const d = dday(it.exp); return d !== null && d < 0; };
const dTag = it => { const d = dday(it.exp); if (d === null) return ''; return `<span class="dd${d < 0 ? ' over' : d <= URGENT_D ? ' urgent' : ''}">${d < 0 ? `${-d}일 지남` : d === 0 ? '오늘까지' : `${d}일 남음`}</span>`; };
// v0.9.57: 홈 「레시피 찾기」에서는 재료를 등록·삭제하지 않음 (등록은 마이페이지 › 냉장고 한 곳).
// 로그인했으면 냉장고 재료를 칩으로 띄우고, 누르면 그 재료가 들어간 레시피 목록 (카드마다 '바로 가능 / n개 부족' 표시)
const loggedIn = () => !!store.get('user', null);
function renderMine() {
  const f = loggedIn() ? [...fridge()].sort((a, b) => (dday(a.exp) ?? 999) - (dday(b.exp) ?? 999)) : [];
  $('#home-mine-sec').hidden = !f.length; // v0.9.58: 히어로 밖 「내 냉장고 재료」 섹션
  const TOP = 5; // 홈에는 대표 재료만: 기한이 가까운 순 5개 + 나머지 개수
  $('#mine-more').hidden = f.length <= TOP; $('#mine-more').textContent = '+' + (f.length - TOP);
  $('#mine').innerHTML = f.length ? f.slice(0, TOP).map(it => `<button type="button" class="chip ing${isUrgent(it) ? ' urgent' : ''}" data-ing="${esc(it.name)}" aria-label="${esc(it.name)}${josa(it.name, '이', '가')} 들어간 레시피 보기">${esc(it.name)}</button>`).join('') : '';
}
function syncTopUrgent() { // 상단 임박 재료 아이콘: 개수 배지 (0이면 숨김)
  const n = fridge().filter(isUrgent).length, b = $('#top-urgent-n'); if (!b) return;
  b.hidden = !n; b.textContent = n; $('#top-urgent').setAttribute('aria-label', `보관 기한 임박 재료 ${n}개`); $('#top-urgent').classList.toggle('has', !!n);
}
function fridgeChanged() { syncTopUrgent(); window.inventoryUI?.refresh(); renderMine(); syncFind(); renderHomeReco(); renderSuggest(); /* v0.9.45: 홈에서 재료를 지우거나 전체 삭제하면 이용 순서(1~4단계)도 바로 갱신 */ if ($('#my').classList.contains('on')) renderMy(); }
// 재료 등록 (중복·빈값 무시). 보관 기한·양은 마이페이지 · 냉장고에서 넣거나 고침
$('#mine').addEventListener('click', e => {
  const c = e.target.closest('[data-ing]'); if (!c) return;
  $('#rec-q').value = c.dataset.ing; flt.mineOnly = false; listShown = PAGE; go('list'); // 재료 칩 → 그 재료가 들어간 레시피
});
// 「냉장고 재료 등록」 카드: 로그인했으면 마이페이지 › 냉장고(등록 칸 열림), 아니면 로그인 → 로그인 뒤 냉장고로
function openFridgeTab() { go('my'); $('#my [data-tab="fr"]')?.click(); const fm = $('#fr-form'); if (fm) { frOpen = null; renderFridge(); fm.hidden = false; $('#fr-name').focus(); } }
document.addEventListener('click', e => {
  if (!e.target.closest('#home-fridge-go')) return;
  if (loggedIn()) return openFridgeTab();
  afterLogin = { to: 'fridge' }; go('login'); authMsg('냉장고 재료를 등록하려면 먼저 로그인해 주세요.', false);
});
function addIngredient(name, exp = null, qty = '') {
  name = String(name).trim();
  if (!name || myIngredients().includes(name)) return;
  setFridge([...fridge(), { name, qty, exp, at: new Date().toISOString() }]); flog(name, 'add');
  fridgeChanged();
}

// 로그인 / 회원가입: 아이디 + 닉네임 + 비밀번호 (이메일 없음)
// - 심화: js/config.js의 FIREBASE_CONFIG가 있으면 Firebase Authentication + Firestore (js/firebase.js)
//         아이디는 내부적으로 '아이디@fridge-raid.app'으로 바꿔 쓰고, 화면에서는 이메일을 받지 않음
// - 필수: 설정이 없거나 Firebase를 못 불러오면 LocalStorage(ft_accounts)에 계정 저장 (비밀번호는 SHA-256 해시)
// 어느 쪽이든 화면용 로그인 정보는 store 'user' = { id, loginId, nick, via } 로 같아서 나머지 화면 코드는 그대로 씀
const ID_RE = /^[a-z0-9_]{3,20}$/, NICK_RE = /^[가-힣A-Za-z0-9_]{2,12}$/;
let authMode = 'in';
function setAuthMode(m) {
  authMode = m; const up = m === 'up';
  $$('[data-auth]').forEach(b => b.closest('.tabs') && b.classList.toggle('on', b.dataset.auth === m));
  $('#up-only').hidden = $('#up-only2').hidden = !up;
  $('#auth-title').textContent = up ? '회원가입' : '로그인';
  $('#auth-sub').textContent = up ? '이메일 없이 아이디로 가입해요.' : '닉네임으로 레시피와 요리를 올릴 수 있어요.';
  $('#a-id').placeholder = up ? '영문 소문자·숫자·_ 3~20자' : '가입할 때 만든 아이디';
  $('#a-pw').placeholder = up ? '6자 이상' : '비밀번호';
  $('#a-pw').autocomplete = up ? 'new-password' : 'current-password';
  $('#auth-go').textContent = up ? '가입하고 시작하기' : '로그인';
  $('#auth-switch').innerHTML = up ? '이미 계정이 있어요? <a href="#" data-auth="in" style="font-weight:700;text-decoration:underline;color:var(--dk)">로그인</a>'
    : '처음이에요? <a href="#" data-auth="up" style="font-weight:700;text-decoration:underline;color:var(--dk)">회원가입</a>';
  authMsg('');
  applyDemoLoginUI();
}
function authMsg(t, err = true) { $('#auth-msg').textContent = t; $('#auth-msg').style.color = err ? '#B8432A' : ''; }
document.addEventListener('click', e => { const b = e.target.closest('[data-auth]'); if (b) { e.preventDefault(); setAuthMode(b.dataset.auth); } });
// 입력값 확인 → 틀린 곳 메시지 (문제 없으면 null)
function checkAuth() {
  const id = $('#a-id').value.trim().toLowerCase(), pw = $('#a-pw').value, nick = $('#a-nick').value.trim();
  if (!id) return '아이디를 입력해 주세요';
  if (authMode === 'up') {
    if (!ID_RE.test(id)) return '아이디는 영문 소문자·숫자·_ 3~20자예요';
    if (!NICK_RE.test(nick)) return '닉네임은 한글·영문·숫자 2~12자예요 (띄어쓰기·특수문자 불가)';
    if (pw.length < 6) return '비밀번호는 6자 이상이에요';
    if (pw !== $('#a-pw2').value) return '비밀번호가 서로 달라요';
  } else if (!pw) return '비밀번호를 입력해 주세요';
  return null;
}
// 로그인 뒤 이동: 하려던 화면이 있으면 거기로, 없으면 홈 (v0.9.43: 로그인하면 메인으로)
function goAfterLogin() {
  const t = afterLogin; afterLogin = null;
  if (!t || !t.to || t.to === 'login') return go('home');
  if (t.to === 'write' && t.recipeId) writeRecipeId = t.recipeId;
  if (t.to === 'fridge') return openFridgeTab();
  go(t.to);
}
function finishLogin(id, loginId, nick, via) {
  store.set('user', { id, loginId, nick, via, at: new Date().toISOString() });
  // 로그인 기록: Firebase는 logins 컬렉션(Firebase 콘솔 → Firestore 데이터 탭에서 확인), LocalStorage 로그인은 이 브라우저(ft_login_log, 최근 50건)
  const kind = authMode === 'up' ? 'signup' : 'login';
  if (via === 'firebase') window.fb.logLogin?.(kind, loginId, nick).catch(err => console.warn('[로그인 기록 실패]', err.code || err.message));
  else store.set('login_log', [{ uid: id, loginId, nickname: nick, kind, at: Date.now() }, ...store.get('login_log', [])].slice(0, 50));
  sheetLog(authMode === 'up' ? 'signup' : 'login', { nick, via });
  $('#auth-form').reset(); setAuthMode('in');
  // 로그인 전에 조리 완료한 기록을 이 계정 것으로 옮김 → 요리 자랑에서 '활용한 재료'로 붙일 수 있음.
  // (계정에 이미 저장된 기록이 있으면 곧 그쪽 것으로 바뀜 — 그래서 DB에는 직접 쓰지 않고 이 브라우저 값만 고침)
  try { const logs = JSON.parse(localStorage.getItem('ft_cooking_logs') || '[]');
    if (Array.isArray(logs) && logs.some(r => r.actorId === 'guest')) localStorage.setItem('ft_cooking_logs', JSON.stringify(logs.map(r => r.actorId === 'guest' ? { ...r, actorId: id } : r))); } catch {}
  goAfterLogin();
}
// LocalStorage 계정 (필수 트랙 대체용). 비밀번호는 원문 대신 해시로 저장
async function pwHash(pw) {
  try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ft:' + pw));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  catch { return 'p_' + [...('ft:' + pw)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16); }
}
const localAuth = {
  async signUp(id, nick, pw) {
    const acc = store.get('accounts', {});
    if (acc[id]) throw { code: 'id-taken' };
    if (Object.values(acc).some(a => a.nick.toLowerCase() === nick.toLowerCase())) throw { code: 'nick-taken' };
    const uid = 'u_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    store.set('accounts', { ...acc, [id]: { uid, nick, pw: await pwHash(pw), at: new Date().toISOString() } });
    return { uid, nickname: nick };
  },
  async signIn(id, pw) {
    const a = store.get('accounts', {})[id];
    if (!a || a.pw !== await pwHash(pw)) throw { code: 'bad-login' };
    return { uid: a.uid, nickname: a.nick };
  },
};
// ---------- 체험 로그인 (js/config.js DEMO_LOGIN = true) ----------
// 계정을 저장하지 않고 로그인 버튼만 누르면 demo/demo_users.json의 가상 사용자(loginUser)로 로그인.
// 로그인 전 이 브라우저의 냉장고·기록 등은 ft_guest_backup에 보관했다가 로그아웃하면 그대로 되돌림.
// 가상 게시물(요리 자랑)은 로그인과 상관없이 같은 것이 보임 — 체험 사용자의 게시물도 그 안에 들어 있어 로그인 후 '내 자랑'에 모임
const demoLoginOn = () => typeof DEMO_LOGIN !== 'undefined' && !!DEMO_LOGIN;
const DEMO_KEYS = ['fridge', 'flog', 'fav', 'recipes', 'cooking_logs', 'pvotes', 'pvoted', 'recipe_quantities', 'shopping_recommendations', 'deleted_recipe_ids', 'deleted_post_ids'];
// 관리자(시연용) 계정: 이 아이디·비밀번호로 로그인하면 가상 사용자(냉털자취생) 화면으로 들어감.
// 실제 DB 계정이 아니라 화면에 박아 둔 값 — 누구나 소스에서 볼 수 있으므로 시연용으로만 씀. DB에는 아무것도 쓰지 않음(이 브라우저에만 저장)
const ADMIN_LOGIN = { id: 'admin', pw: '1234' };
// 앱을 새로 열면 항상 로그인 전 화면: 관리자 로그인은 유지하지 않고, 로그인 전 데이터로 되돌림
try {
  const u0 = JSON.parse(localStorage.getItem('ft_user') || 'null');
  if (u0 && u0.via === 'demo') {
    let bak = null; try { bak = JSON.parse(localStorage.getItem('ft_guest_backup') || 'null'); } catch {}
    DEMO_KEYS.forEach(k => { const v = bak ? bak[k] : null; v === null || v === undefined ? localStorage.removeItem('ft_' + k) : localStorage.setItem('ft_' + k, v); });
    localStorage.removeItem('ft_guest_backup'); localStorage.removeItem('ft_user');
  }
} catch (e) { console.warn('[관리자 로그인 정리 실패]', e.message); }
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
async function demoLogin() {
  if (!demoData) { try { const r = await fetch(DEMO_URL); if (r.ok) { demoData = await r.json(); applyDemo(); } } catch (e) { console.warn('[demo_users.json]', e.message); } }
  const lu = demoData?.loginUser, me = (demoData?.personas || []).find(x => x.id === lu?.personaId);
  if (!lu || !me) { go('login'); authMsg('체험 계정 데이터(demo/demo_users.json)를 읽지 못했어요'); return; }
  if (localStorage.getItem('ft_guest_backup') === null) { // 로그인 전 데이터 보관 (처음 한 번만)
    const bak = {}; DEMO_KEYS.forEach(k => { bak[k] = localStorage.getItem('ft_' + k); });
    try { localStorage.setItem('ft_guest_backup', JSON.stringify(bak)); } catch (e) { console.warn('[체험 로그인] 보관 실패', e.message); }
  }
  const now = new Date(), m0 = new Date(now.getFullYear(), now.getMonth(), 1, 9).getTime(); // 리포트(이번 달)에 잡히도록 이번 달 안으로
  const inDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
  const ago = n => new Date(Math.max(now.getTime() - n * 86400000, m0)).toISOString();
  const guestRecipeIds = new Set(store.get('recipes', []).map(r => r.id));
  store.set('fridge', lu.fridge.map(f => ({ name: f.name, qty: f.qty, exp: f.expInDays == null ? null : inDays(f.expInDays), at: now.toISOString() })));
  store.set('flog', lu.history.map(h => ({ t: ago(h.daysAgo), name: h.name, kind: h.kind, urgent: !!h.urgent, expired: false })));
  store.set('fav', lu.favorites);
  store.set('pvoted', lu.votedPosts); store.set('pvotes', Object.fromEntries(lu.votedPosts.map(id => [id, 1])));
  ['cooking_logs', 'recipe_quantities', 'shopping_recommendations'].forEach(k => store.set(k, []));
  store.set('recipes', []); store.set('deleted_recipe_ids', []); store.set('deleted_post_ids', []);
  recipes = recipes.filter(r => !guestRecipeIds.has(r.id)); // 로그인 전 사용자가 등록한 레시피는 잠시 빼 둠 (로그아웃하면 복원)
  store.set('user', { id: me.id, loginId: 'demo', nick: me.nick, via: 'demo', demo: true, at: now.toISOString() });
  sheetLog('login', { nick: me.nick, via: 'demo' });
  applyDemo(); // 가상 레시피·게시물을 체험 시작 상태로
  fridgeChanged(); // 홈 재료 칩·임박 배지·추천도 체험 사용자 냉장고로
  goAfterLogin();
  cloudSync(); // Firestore 공유 데이터 + 체험 사용자 데이터(이 브라우저)로 다시 합침
}
function demoLogout() { // 체험 로그인 전 데이터로 되돌림
  const demoIds = new Set(store.get('recipes', []).map(r => r.id));
  let bak = null; try { bak = JSON.parse(localStorage.getItem('ft_guest_backup') || 'null'); } catch {}
  DEMO_KEYS.forEach(k => { try { const v = bak ? bak[k] : null; v === null || v === undefined ? localStorage.removeItem('ft_' + k) : localStorage.setItem('ft_' + k, v); } catch {} });
  try { localStorage.removeItem('ft_guest_backup'); } catch {}
  recipes = [...recipes.filter(r => !demoIds.has(r.id)), ...store.get('recipes', [])];
  applyDemo(); // 체험 중 지운 가상 레시피도 원래대로
  fridgeChanged(); // 홈 재료 칩·임박 배지도 원래 냉장고로
}
// 로그인 화면 문구: 체험 로그인일 때는 입력 없이 버튼만 누르면 된다고 안내하고 회원가입 링크는 숨김
function applyDemoLoginUI() {
  if (!demoLoginOn()) return;
  $('#auth-title').textContent = '로그인';
  $('#auth-sub').textContent = '체험용 로그인이에요. 아무것도 입력하지 않고 로그인 버튼만 누르면 가상 사용자(냉털자취생)로 로그인돼요. 계정은 저장하지 않아요.';
  $('#a-id').placeholder = '입력하지 않아도 돼요'; $('#a-pw').placeholder = '입력하지 않아도 돼요';
  $('#auth-go').textContent = '로그인'; $('#auth-switch').hidden = true;
}
const AUTH_ERR = {
  'id-taken': '이미 있는 아이디예요', 'auth/email-already-in-use': '이미 있는 아이디예요',
  'nick-taken': '이미 사용 중인 닉네임이에요',
  'bad-login': '아이디 또는 비밀번호가 맞지 않아요', 'auth/invalid-credential': '아이디 또는 비밀번호가 맞지 않아요',
  'auth/wrong-password': '아이디 또는 비밀번호가 맞지 않아요', 'auth/user-not-found': '아이디 또는 비밀번호가 맞지 않아요',
  'auth/invalid-email': '아이디는 영문 소문자·숫자·_만 쓸 수 있어요', 'auth/weak-password': '비밀번호는 6자 이상이에요',
  'auth/too-many-requests': '시도가 너무 많아요. 잠시 후 다시 해 주세요',
  'auth/operation-not-allowed': 'Firebase 콘솔에서 이메일/비밀번호 로그인이 꺼져 있어요',
  'auth/unauthorized-domain': '이 주소가 Firebase 승인된 도메인에 없어요', 'permission-denied': 'Firestore 규칙을 확인해 주세요',
};
$('#auth-form').addEventListener('submit', async e => {
  e.preventDefault();
  if (demoLoginOn()) { $('#auth-form').reset(); return demoLogin(); } // 체험 로그인: 입력값 확인·계정 저장 없음
  if (authMode === 'in' && $('#a-id').value.trim().toLowerCase() === ADMIN_LOGIN.id && $('#a-pw').value === ADMIN_LOGIN.pw) { $('#auth-form').reset(); authMsg(''); return demoLogin(); } // 관리자 계정 → 가상 사용자 화면
  if (authMode === 'up' && $('#a-id').value.trim().toLowerCase() === ADMIN_LOGIN.id) return authMsg('사용할 수 없는 아이디예요');
  const bad = checkAuth(); if (bad) return authMsg(bad);
  const id = $('#a-id').value.trim().toLowerCase(), pw = $('#a-pw').value, nick = $('#a-nick').value.trim();
  const fb = window.fb, api = fb || localAuth, btn = $('#auth-go'), label = btn.textContent;
  btn.disabled = true; btn.textContent = authMode === 'up' ? '가입하는 중…' : '로그인 중…'; authMsg('');
  try {
    const r = authMode === 'up' ? await api.signUp(id, nick, pw) : await api.signIn(id, pw);
    finishLogin(r.uid, id, r.nickname, fb ? 'firebase' : 'local');
  } catch (err) {
    console.warn('[로그인 실패]', err);
    authMsg(AUTH_ERR[err.code] || '연결이 불안정해요. 잠시 후 다시 시도해 주세요');
  } finally { btn.disabled = false; if (btn.textContent.endsWith('…')) btn.textContent = label; }
});
// Firebase가 준비되면: 로그인 상태 복원 (새로고침해도 유지) / 다른 곳에서 로그아웃됐으면 화면도 로그아웃
window.addEventListener('fb-ready', async () => {
  try {
    const r = await window.fb.current(), u = store.get('user', null);
    if (r && (!u || u.id !== r.uid)) { store.set('user', { id: r.uid, loginId: r.loginId, nick: r.nickname, via: 'firebase', at: new Date().toISOString() }); renderMy(); }
    else if (!r && u?.via === 'firebase') { try { localStorage.removeItem('ft_user'); } catch {} renderMy(); }
  } catch (err) { console.warn('[Firebase 상태 확인 실패]', err.message); }
  cloudSync(); // 로그인·로그아웃할 때마다 '내 투표·냉장고·조리 기록'를 다시 불러옴
});
document.addEventListener('click', e => {
  if (!e.target.closest('#demo-toggle')) return;
  store.set('show_demo', !demoOn()); applyDemo(); syncDemoToggle(); renderHome(); renderFeed(); renderMy();
});
function syncDemoToggle() { const el = $('#demo-state'); if (el) el.textContent = demoOn() ? '켜짐' : '꺼짐'; }
$('#my-logout').addEventListener('click', async () => {
  const wasDemo = store.get('user', null)?.demo, wasCloud = store.get('user', null)?.via === 'firebase', myMeal = mealKey();
  if (wasCloud) { // 아직 안 올라간 냉장고·조리 기록을 먼저 계정에 저장
    Object.values(privateTimers).forEach(clearTimeout);
    try { await Promise.all(PRIVATE_KEYS.map(k => window.fb.savePrivate(k, store.get(localKeyOf(k), k === 'meal_plan' ? null : [])))); } catch (err) { console.warn('[Firestore 개인 데이터 저장 실패]', err.code || err.message); }
  }
  try { if (window.fb && !wasDemo) await window.fb.signOut(); } catch (err) { console.warn('[로그아웃]', err.message); }
  try { localStorage.removeItem('ft_user'); } catch {}
  if (wasCloud) { clearPrivateLocal(myMeal); fridgeChanged(); cloudSync(); window.mealPlanner?.refresh(); }
  if (wasDemo) { demoLogout(); renderHome(); cloudSync(); }
  renderMy();
});
// 선택: Google Sheets 웹앱(Apps Script)에 기록 — js/config.js의 SHEET_WEBAPP_URL이 있을 때만. 실패해도 화면은 localStorage로 동작
function sheetLog(kind, payload) {
  if (typeof SHEET_WEBAPP_URL === 'undefined' || !SHEET_WEBAPP_URL) return;
  try {
    fetch(SHEET_WEBAPP_URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ kind, at: new Date().toISOString(), ...payload }) })
      .then(() => console.log('[시트 기록]', kind)).catch(e => console.warn('[시트 기록 실패]', kind, e.message));
  } catch (e) { console.warn('[시트 기록 실패]', kind, e.message); }
}
$('#ing-q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); homeSearch(); } });
function syncTopLogin(u) { const b = $('#top-login'); b.setAttribute('aria-label', u ? `${u.nick} 님 (마이페이지)` : '로그인'); b.dataset.go = u ? 'my' : 'login'; b.classList.toggle('on', !!u); }
const nickname = () => store.get('user', null)?.nick || '익명';

// =====================================================================
// 사용자 데이터 (U): 즐겨찾기 · 식사 계획 등 — 이 브라우저의 localStorage에 JSON으로 저장
// =====================================================================
const store = {
  get(k, d) { try { const v = localStorage.getItem('ft_' + k); return v === null ? d : normalizeStored(k, JSON.parse(v)); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ft_' + k, JSON.stringify(normalizeStored(k, v))); } catch (e) { console.warn('[저장 실패]', k, e.message); } if (isPrivateKey(k)) pushPrivate([k]); },
};
// 비공개 개인 데이터: 로그인(Firebase)하면 Firestore users/{uid}/private에도 저장 → 다른 기기에서도 내 냉장고·조리 기록이 보임, 남은 못 봄
// 로그인 안 했거나 체험 계정이면 이 브라우저 LocalStorage에만 저장
// 식사 계획도 내 냉장고로 만든 내 계획이라 같이 저장 (브라우저 키는 meal_plan_사용자id, 계정에서는 meal_plan 한 문서)
const PRIVATE_KEYS = ['fridge', 'flog', 'cooking_logs', 'meal_plan', 'recipe_quantities']; // 수량 수정값: 내가 확인한 기준 인분·재료 양
const mealKey = () => 'meal_plan_' + encodeURIComponent(store.get('user', null)?.id || 'guest');
const isPrivateKey = k => PRIVATE_KEYS.includes(k) || k.startsWith('meal_plan_');
const localKeyOf = k => k === 'meal_plan' ? mealKey() : k; // 계정 문서 이름 → 브라우저 키
const remoteKeyOf = k => k.startsWith('meal_plan_') ? 'meal_plan' : k;
const privateTimers = {};
function pushPrivate(keys) {
  if (!window.fb?.savePrivate || store.get('user', null)?.via !== 'firebase') return;
  keys.filter(isPrivateKey).map(remoteKeyOf).forEach(k => {
    clearTimeout(privateTimers[k]);
    privateTimers[k] = setTimeout(() => window.fb.savePrivate(k, store.get(localKeyOf(k), k === 'meal_plan' ? null : [])).catch(err => console.warn('[Firestore 개인 데이터 저장 실패]', k, err.code || err.message)), 400);
  });
}
window.pushPrivate = pushPrivate;
// 로그인하면: 계정에 저장된 냉장고·조리 기록을 불러옴. 계정에 아직 없으면 지금 브라우저 것을 계정에 올림(첫 로그인)
async function pullPrivate() {
  if (!window.fb?.loadPrivate || store.get('user', null)?.via !== 'firebase') return;
  try {
    const remote = await window.fb.loadPrivate();
    if (!remote) return;
    PRIVATE_KEYS.forEach(k => {
      const lk = localKeyOf(k);
      if (remote[k] !== undefined && remote[k] !== null) { try { localStorage.setItem('ft_' + lk, JSON.stringify(normalizeStored(lk, remote[k]))); } catch {} }
      else if (store.get(lk, null)) pushPrivate([lk]);
    });
    console.log('[Firestore] 내 냉장고·조리 기록·식사 계획 불러옴', Object.keys(remote));
    window.mealPlanner?.refresh();
    if (typeof fridgeChanged === 'function') fridgeChanged();
  } catch (err) { console.warn('[Firestore 개인 데이터 불러오기 실패]', err.code || err.message); }
}
// 로그아웃하면: 이 브라우저에 남은 내 냉장고·조리 기록을 지움 (계정에는 남아 있음 → 다음 사람이 못 보게)
function clearPrivateLocal(meal) { [...PRIVATE_KEYS.filter(k => k !== 'meal_plan'), meal].forEach(k => { try { if (k) localStorage.removeItem('ft_' + k); } catch {} }); }
const favIds = () => new Set(store.get('fav', []));
const isFav = id => favIds().has(id);
function toggleFav(id) { const f = favIds(); f.has(id) ? f.delete(id) : f.add(id); store.set('fav', [...f]); return f.has(id); }

// 즐겨찾기 초기화: LocalStorage(ft_fav)에 저장된 개수를 그대로 보여 주고, 누르면 그 키를 지움 → 시연 때 F12 Application 탭에서 같이 확인
const favStoredCount = () => { try { const v = JSON.parse(localStorage.getItem('ft_fav') || '[]'); return Array.isArray(v) ? v.length : 0; } catch { return 0; } };
let favSel = null, favAsk = false; // favSel: 선택 삭제 모드에서 고른 레시피 id (null = 보통 모드), favAsk: 삭제 확인을 묻는 중
function favBar(shown = 0) {
  const n = favStoredCount(), info = `<span class="mu" title="저장 위치: LocalStorage ft_fav">즐겨찾기 <b id="fav-count">${n}</b>개</span>`; // v0.9.80: 사용자 화면에는 저장소 이름 대신 쉬운 말 (저장 위치는 마우스 툴팁)
  if (!favSel) return `<div class="fav-bar">${info}<button class="chip ichip fav-edit" type="button" id="fav-edit" aria-label="선택 삭제" title="선택 삭제"${n ? '' : ' disabled'}>${uiIcon('trash')}</button></div>`;
  const k = favSel.size, all = shown > 0 && k === shown;
  return `<div class="fav-bar sel"><button class="chip" type="button" id="fav-all" aria-pressed="${all}">${all ? '전체 해제' : '전체 선택'}</button>
      <span class="fav-bar-r"><button class="chip fav-del" type="button" id="fav-del"${k ? '' : ' disabled'}>${uiIcon('trash')}선택 삭제 <b>${k}</b></button><button class="chip" type="button" id="fav-cancel">취소</button></span></div>`
    + (favAsk && k ? `<div class="fav-ask" role="alertdialog" aria-label="삭제 확인"><p>선택한 <b>${k}개</b>를 즐겨찾기에서 삭제할까요?</p><div class="row"><button class="btn sm" type="button" id="fav-no">아니요</button><button class="btn sm danger" type="button" id="fav-ok">삭제</button></div></div>` : '');
}
document.addEventListener('click', e => {
  const t = e.target;
  if (t.closest('#fav-edit')) { favSel = new Set(); favAsk = false; return renderMy(); }
  if (t.closest('#fav-cancel')) { favSel = null; favAsk = false; return renderMy(); }
  if (t.closest('#fav-all')) { const ids = recipes.filter(p => isFav(p.id)).map(p => p.id); favSel = new Set(favSel.size === ids.length ? [] : ids); favAsk = false; return renderMy(); }
  if (t.closest('#fav-del')) { if (favSel.size) favAsk = true; return renderMy(); }
  if (t.closest('#fav-no')) { favAsk = false; return renderMy(); }
  if (t.closest('#fav-ok')) {
    const left = [...favIds()].filter(id => !favSel.has(id));
    if (left.length) store.set('fav', left); else { try { localStorage.removeItem('ft_fav'); } catch {} } // 다 지우면 키 자체를 삭제 (F12 Application에서 확인)
    console.log('[LocalStorage] ft_fav 선택 삭제', favSel.size, '개 →', localStorage.getItem('ft_fav'));
    favSel = null; favAsk = false;
    $$('[data-fav]').forEach(x => { if (!isFav(Number(x.dataset.fav))) { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); x.setAttribute('aria-label', '즐겨찾기'); x.innerHTML = uiIcon('star', false); } });
    return renderMy();
  }
});
document.addEventListener('click', e => { // 선택 삭제 모드에서는 카드를 눌러도 상세로 가지 않고 선택만 바뀜
  const c = favSel && e.target.closest('#fav-list [data-fav-pick]'); if (!c) return;
  e.stopPropagation(); e.preventDefault();
  const id = Number(c.dataset.favPick); favSel.has(id) ? favSel.delete(id) : favSel.add(id); favAsk = false; renderMy();
}, true);

const norm = s => String(s ?? '').toLowerCase().replace(/[@\s]/g, '');

// TOP 버튼
const topBtn = $('.totop');
addEventListener('scroll', () => topBtn.classList.toggle('show', scrollY > 200));
topBtn.addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));

// =====================================================================
// =====================================================================

// ① JSON 경로 — 6주차에 만든 data/ 폴더. GitHub Pages 배포 주소에서 확인 (file:// 에서는 fetch가 막힘)
const APP_BASE = typeof APP_ROOT === 'string' ? APP_ROOT : './'; // pages/ 안에서 열면 '../'
const DATA_URL = APP_BASE + 'data/recipes_existing.json';
const USER_URL = APP_BASE + 'data/recipes_user.json'; // 사용자 등록 레시피를 팀 저장소에 반영한 파일 (없어도 동작)
const POSTS_URL = APP_BASE + 'data/posts_user.json';       // 사용자 게시물을 팀 저장소에 반영한 파일 (없어도 동작)
const DEMO_URL = APP_BASE + 'demo/demo_users.json'; // 시연용 가상 사용자·게시물 (D, data/ 밖에 둠)
let demoData = null;
const demoOn = () => store.get('show_demo', true) !== false;
// 가상 게시물을 posts에 붙이거나 뺌. 작성 시각은 '이번 주 월요일 ~ 지금' 안에서 weekFraction 비율로 계산 → 언제 열어도 이번 주 랭킹에 보임
function applyDemo() {
  posts = posts.filter(p => !p.demo);
  recipes = recipes.filter(r => !r.demo);
  if (!demoData || !demoOn()) return;
  // 가상 사용자가 '직접 등록한 레시피'(U): 다른 사용자의 등록 레시피처럼 목록에 보이고, 그 사용자로 로그인하면 '내 레시피'
  const gone = new Set(store.get('deleted_recipe_ids', []));
  const nickOf = id => (demoData.personas || []).find(x => x.id === id)?.nick || '예시 사용자';
  recipes = [...recipes, ...(demoData.recipes || []).filter(r => !gone.has(r.id) && !recipes.some(x => x.id === r.id)).map(r => ({ ...r, flag: 'U', demo: true, author: nickOf(r.authorId),
    weight: null, calories: null, carb: null, protein: null, fat: null, sodium: null, hashtag: '사용자등록', image: null, imageStep: null,
    steps: r.steps.map((t, i) => ({ text: `${i + 1}. ${t}`, image: null })), createdAt: new Date(Date.now() - 10 * 86400000).toISOString(),
    meta: { source: 'user', real: [], dummy: [], api: [], user: ['name', 'method', 'category', 'author', 'ingredientsText', 'steps', 'time', 'level', 'servings', 'tip'], note: '시연용 가상 사용자가 등록한 레시피 — 실제 사용자 데이터 아님' } }))];
  const now = Date.now(), cur = weekRange(0).start.getTime(), last = weekRange(-1).start.getTime();
  const rows = (demoData.posts || []).map((d, i) => ({ ...d, demo: true, cookingLogId: null,
    createdAt: new Date(d.week === 'last' ? last + (2 + i % 4) * 86400000 + 12 * 3600000 : cur + (now - cur) * (d.weekFraction ?? 0.5)).toISOString() }));
  posts = [...posts, ...rows.filter(r => recipes.some(x => x.id === r.recipeId))];
}
const demoTag = p => p && p.demo ? '<span class="demo-tag" title="시연용 가상 데이터">예시</span>' : '';
const ING_URL = APP_BASE + 'data/ingredients_dictionary.json';   // 재료 사전 (추천 칩 · 표기 통일)
let ingredientsDict = [];                    // ingredients_dictionary.json 원본
let posts = [];                              // 게시물 원본 배열 (posts_user.json + localStorage)

let recipes = [];
let loadFailed = false; // 불러오기 실패(경로·문법 오류)와 결과 없음(0건)을 화면에서 구분하기 위해 (강의 1.2)

// 현재 JSON 데이터 규격에 따른 점검 상수
const REQUIRED = ['id', 'name', 'method', 'category', 'ingredientsText', 'meta'];
const ALLOWED = {
  method:   ['끓이기', '기타', '볶기', '굽기', '찌기'],
  category: ['국&찌개', '반찬', '밥', '일품'],
  level:    ['쉬움', '보통', '어려움'],
  flag:     ['J', 'A', 'U', 'C'],      // 저장 원본 / API / 입력 / 계산 결과
};
const FLAG_OF_SOURCE = { json: 'J', api: 'A', user: 'U', calc: 'C' };
const TYPES = { id: 'number', flag: 'string', name: 'string', method: 'string', category: 'string', author: 'string',
                time: 'number', level: 'string', calories: 'number', sodium: 'number',
                image: 'string', ingredientsText: 'string', tip: 'string' };

function checkData(data, source) {
  console.group('[데이터 점검]', source);
  console.log('배열인가?', Array.isArray(data));
  if (!Array.isArray(data)) { console.groupEnd(); return []; }
  console.log('데이터 건수:', data.length);
  console.log('첫 번째 객체의 필드:', Object.keys(data[0] || {}));
  console.log('첫 번째 id와 자료형:', data[0]?.id, typeof data[0]?.id);
  const warn = [], ids = new Set(), nulls = {}, src = {}, who = {};
  data.forEach(p => {
    if (ids.has(p.id)) warn.push(`id 중복: ${p.id}`);
    ids.add(p.id);
    Object.entries(TYPES).forEach(([k, type]) => {
      const v = p[k];
      if (v === null || v === undefined || v === '') { nulls[k] = (nulls[k] || 0) + 1; return; }
      if (typeof v !== type) warn.push(`자료형: id ${p.id} ${k} = ${JSON.stringify(v)} (${type} 이어야 함)`);
      else if (ALLOWED[k] && !ALLOWED[k].includes(v)) warn.push(`허용값 밖: id ${p.id} ${k} = "${v}"`);
    });
    const s = p.meta?.source;
    if (!s) warn.push(`출처 플래그 누락: id ${p.id} meta.source`);
    else if (!['json', 'api', 'user', 'calc'].includes(s)) warn.push(`출처 플래그 허용값 밖: id ${p.id} meta.source = "${s}"`);
    src[s || '누락'] = (src[s || '누락'] || 0) + 1;
    // 화면 표식 flag(J/A/U)와 meta.source가 어긋나면 경고 — 둘은 같은 사실을 가리켜야 함
    if (!p.flag) warn.push(`flag 누락: id ${p.id}`);
    else if (FLAG_OF_SOURCE[s] && p.flag !== FLAG_OF_SOURCE[s]) warn.push(`flag 불일치: id ${p.id} flag "${p.flag}" ≠ meta.source "${s}"`);
    const apiFields = p.meta?.api || [];
    if (s === 'api' && !apiFields.length) warn.push(`API 플래그: id ${p.id} source "api"인데 meta.api가 비어 있음`);
    if (s !== 'api' && apiFields.length) warn.push(`API 플래그: id ${p.id} source "${s}"인데 meta.api에 필드가 있음`);
    apiFields.filter(k => p[k] !== null && p[k] !== undefined && p[k] !== '')
      .forEach(k => warn.push(`API 플래그: id ${p.id} ${k}은 API 필드인데 JSON에 값이 있음 (API 필드는 JSON에 값을 두지 않음)`));
    const w = p.flag === 'U' ? '사용자' : p.flag === 'D' ? 'AI생성' : p.hashtag === '팀작성' ? '팀작성' : '식약처';
    who[w] = (who[w] || 0) + 1;
  });
  const valid = data.filter(p => {
    const miss = REQUIRED.filter(k => p[k] === null || p[k] === undefined || p[k] === '');
    if (miss.length) warn.push(`필수 필드 누락: id ${p.id} ${miss.join(' · ')} → 화면에서 제외`);
    return !miss.length;
  });
  console.log('빈 값(null) 수:', nulls);
  console.log('항목 출처:', src, '| 작성 주체:', who);
  if (warn.length) warn.forEach(w => console.warn(w)); else console.log('경고: 없음');
  console.log('화면에 표시할 건수:', valid.length);
  console.groupEnd();
  return valid;
}

function rerenderAll() {
  renderHome();
  if ($('#feed').classList.contains('on')) { renderFeed(); searchPosts(); }
  if ($('#list').classList.contains('on')) renderList();
  if ($('#my').classList.contains('on')) renderMy();
  if ($('#rank').classList.contains('on')) renderRank();
  if ($('#detail').classList.contains('on') && detailId) openDetail(detailId);
  if ($('#post').classList.contains('on') && postId) openPost(postId);
}

// =====================================================================
// 심화: 저장 위치 나누기
//  - Firestore 공개: 회원 정보 · 요리 자랑 · 사용자 레시피 · 랭킹 투표 → 모든 사용자가 같은 값을 봄
//  - Firestore 비공개(본인만): 냉장고 · 냉장고 이력 · 조리 기록 · 식사 계획 (로그인했을 때) / LocalStorage: 즐겨찾기
//  Firebase 설정이 없거나 불러오기에 실패하면 전부 LocalStorage로 동작 (cloud = null)
// =====================================================================
let cloud = null, baseRecipes = null, basePosts = null;
const cloudUser = () => { const u = store.get('user', null); return u && u.via === 'firebase' ? u : null; };
// 체험 로그인(DEMO_LOGIN) 사용자는 실제 DB를 건드리지 않고 이 브라우저에만 저장 (전시용 클릭이 공유 데이터에 섞이지 않게)
const demoUserOn = () => store.get('user', null)?.via === 'demo';
const cloudWrite = () => !!cloud && !demoUserOn();
async function cloudSync() {
  if (!window.fb || !baseRecipes) return;
  await pullPrivate();
  try {
    const s = await window.fb.loadShared();
    cloud = { votes: s.votes.count, voted: s.votes.mine };
    const known = new Set(baseRecipes.map(r => r.id));
    const localRecipes = demoUserOn() ? store.get('recipes', []).map(r => ({ ...r, local: true })) : []; // 체험 사용자 레시피(이 브라우저)
    recipes = checkData([...baseRecipes, ...s.recipes.filter(r => !known.has(r.id)), ...localRecipes.filter(r => !known.has(r.id))], '기존 JSON + Firestore 사용자 레시피');
    const knownPosts = new Set(basePosts.map(p => p.id));
    const localPosts = demoUserOn() ? store.get('posts', []).map(p => ({ ...p, local: true })) : []; // 체험 사용자가 이 브라우저에 올린 글
    posts = [...basePosts, ...s.posts.filter(p => !knownPosts.has(p.id)), ...localPosts];
    applyDemo();
    console.log('[Firestore] 요리 자랑', s.posts.length, '· 사용자 레시피', s.recipes.length, '· 투표', Object.values(cloud.votes).reduce((a, b) => a + b, 0));
    rerenderAll();
  } catch (err) {
    cloud = null;
    console.warn('[Firestore 불러오기 실패 → 이 브라우저 데이터로 동작]', err.code || err.message);
  }
}
// 클라우드 모드에서 쓰기 전에: Firebase로 로그인돼 있어야 함 (예전 LocalStorage 계정이면 다시 로그인)
function needCloudLogin(what) {
  if (cloudUser()) return false;
  afterLogin = { to: curScreen, recipeId: curScreen === 'write' ? Number($('#w-recipe').value) || null : null };
  go('login'); authMsg(store.get('user', null) ? `${what}하려면 다시 로그인해 주세요 (예전 계정은 이 기기에만 있어요)` : `${what}하려면 로그인해 주세요`, false);
  return true;
}
// 투표: 화면은 바로 바꾸고(낙관적 업데이트), 저장이 실패하면 되돌림
function cloudReact(kind, id) {
  if (needCloudLogin('투표')) return;
  const mine = cloud.voted, count = cloud.votes;
  const on = !mine.has(id);
  const apply = v => { if (v) { mine.add(id); count[id] = (count[id] || 0) + 1; } else { mine.delete(id); count[id] = Math.max(0, (count[id] || 0) - 1); } };
  apply(on);
  window.fb.react(kind, id, on).catch(err => { console.warn('[Firestore 저장 실패]', kind, err.code || err.message); apply(!on); rerenderAll(); });
}

function loadData() {
  fetch(DATA_URL)
    .then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then(async data => {
      await loadSourceFiles();
      hydrateUserFiles();
      // 사용자 등록 레시피: 저장소 파일(recipes_user.json) + 이 브라우저 저장소를 합침 (같은 id면 브라우저 쪽이 최신)
      let fileUsers = [];
      try { const r = await fetch(USER_URL); if (r.ok) fileUsers = await r.json(); } catch (e) { console.warn('[recipes_user.json 없음]', e.message); }
      const localUsers = store.get('recipes', []);
      const users = [...fileUsers.filter(u => !localUsers.some(l => l.id === u.id)), ...localUsers];
      const deletedRecipes = new Set(store.get('deleted_recipe_ids', []));
      baseRecipes = [...data, ...fileUsers];
      recipes = checkData([...data, ...users].filter(r => !deletedRecipes.has(r.id)), '기존 JSON + 사용자 JSON');
      homeCount();
      // 재료 사전 · 게시물 (없어도 화면은 동작)
      try { const r = await fetch(ING_URL); if (r.ok) { ingredientsDict = await r.json(); aliasKeys = null; } } catch (e) { console.warn('[ingredients_dictionary.json 없음]', e.message); }
      let filePosts = [];
      try { const r = await fetch(POSTS_URL); if (r.ok) filePosts = await r.json(); } catch (e) { console.warn('[posts_user.json 없음]', e.message); }
      basePosts = filePosts;
      const localPosts = store.get('posts', []);
      const deletedPosts = new Set(store.get('deleted_post_ids', []));
      posts = [...filePosts.filter(f => !localPosts.some(l => l.id === f.id)), ...localPosts].filter(p => !deletedPosts.has(p.id));
      console.log('[게시물]', posts.length, '건 (파일', filePosts.length, '· 브라우저', localPosts.length, ')');
      // 시연용 가상 사용자 게시물(D): demo/demo_users.json. 실제 데이터(data/)와 분리, 마이페이지 메뉴에서 끄고 켬
      try { const r = await fetch(DEMO_URL); if (r.ok) { demoData = await r.json(); applyDemo(); } } catch (e) { console.warn('[demo_users.json 없음]', e.message); }
      document.dispatchEvent(new Event('meal-data-ready'));
      rerenderAll();
      cloudSync(); // Firebase가 연결돼 있으면 Firestore의 공유 데이터로 바꿔 끼움
    })
    .catch(error => {
      loadFailed = true;
      document.dispatchEvent(new Event('meal-data-ready'));
      console.error('[불러오기 실패]', error);
      showLoadError(error);
    });
}

// 불러오기 실패 화면: 데이터 자체가 없는 상태 (결과 없음과 다름 — 조건이 아니라 경로·문법을 확인해야 함)
const loadErrorHtml = msg => `<div class="err"><b>데이터를 불러오지 못했어요</b><br>
    ${location.protocol === 'file:' ? 'HTML을 직접 열면(file://) 브라우저가 JSON 읽기를 막습니다. 로컬 서버(Live Server) 또는 GitHub Pages 배포 주소에서 확인하세요.' : '파일 경로(data/recipes_existing.json)와 JSON 문법을 확인하세요.'}
    ${msg ? `<br><span class="mu">${esc(msg)}</span>` : ''}<br><button class="btn sm" type="button" onclick="location.reload()" style="margin-top:8px">다시 시도</button></div>`;
function showLoadError(error) {
  const box = title => `<div class="box empty" style="margin-top:0">${pic('fridge', 'empty-img', false)}<b>${title}</b><p class="mu">레시피 데이터(data/recipes_existing.json)를 불러오지 못했어요. ${location.protocol === 'file:' ? 'HTML을 직접 열면(file://) 브라우저가 JSON 읽기를 막아요 — VS Code Live Server나 GitHub Pages 주소로 열어 주세요.' : '경로와 JSON 문법을 확인해 주세요.'}</p></div>`;
  $('#home-reco').innerHTML = box('레시피를 보여줄 수 없어요');
  $('#pop-track').innerHTML = box('인기 요리를 보여줄 수 없어요');
  $('#count').textContent = '';
  $('#cards').innerHTML = '';
  $('#list-state').innerHTML = loadErrorHtml(error.message);
}

// 필드 유형 판단: meta 목록에서 찾아 api → real → dummy 순으로 확인
function fieldType(p, key) {
  const m = p.meta || {};
  if ((m.api || []).includes(key)) return 'api';
  if ((m.real || []).includes(key)) return 'real';
  if ((m.dummy || []).includes(key)) return 'dummy';
  if ((m.user || []).includes(key)) return 'user';
  if ((m.calc || []).includes(key)) return 'calc';
  if ((m.empty || []).includes(key)) return 'empty';
  return '';
}
const FIELD_TYPE_LABEL = { real: '원본', dummy: '더미', api: 'API', fallback: '대체', user: '사용자', calc: '계산', meas: '사용자 기록 평균', empty: '정보 없음' };
const typeTag = type => type ? `<span class="type-tag type-${type}">${FIELD_TYPE_LABEL[type]}</span>` : '';
const tagOf = (p, key) => fieldType(p, key) === 'empty' ? '' : typeTag(fieldType(p, key));
const isTeam = p => p.hashtag === '팀작성';
const isUser = p => p.flag === 'U';
const isMyRecipe = p => isUser(p) && !!store.get('user', null) && p.authorId === store.get('user', null).id;
const canDelRecipe = p => !!p && isUser(p) && !p.demo && isMyRecipe(p);
// 데이터 플래그 칩: 글자(J/A/U) + title로 뜻을 함께 표시
const FLAG_LABEL = { J: '기존 JSON 원본', A: '외부 API (조회·응답 상태 별도)', U: '사용자·팀 입력', C: '계산 결과' };
// A는 '실제로 API 응답이 반영된' 레시피에만 붙임 (조회 가능 여부만으로는 표시하지 않음 — 76건 모두 조회 대상이라 의미 없음)
const apiApplied = p => !!(apiCache.get(p.id)?.ok || store.get('api_responses', []).some(r => r.recipeId === p.id && r.status === 'success'));
const flagChip = p => `<span class="flag flag-${p.flag || 'C'}" title="${FLAG_LABEL[p.flag] || '출처 미확인'}">${p.flag || '?'}</span>${apiApplied(p) ? `<span class="flag flag-A" title="${FLAG_LABEL.A}">A</span>` : ''}`;
const originChip = p => isUser(p) ? `<span class="src-chip team">${esc(p.author || '사용자')}</span>${flagChip(p)}`
  : p.flag === 'D' ? `<span class="src-chip team">예시</span>${flagChip(p)}`
  : isTeam(p) ? `<span class="src-chip team">팀 작성</span>${flagChip(p)}`
  : `<span class="src-chip">식약처</span>${flagChip(p)}`;
// 작성자 표시: 식약처(제공 기관) / 팀 / 사용자 닉네임 — null이면 '작성자 정보 없음'
const authorLine = p => p.author ? `<span class="author">${isUser(p) ? '작성자' : '제공 기관'} <b>${esc(p.author)}</b></span>` : '<span class="author na">제공·작성 정보 없음</span>';
const sourceChip = p => p.meta?.source === 'api' ? '<span class="type-tag type-api">API</span>'
  : p.meta?.source === 'dummy' ? '<span class="type-tag type-dummy">AI 가상</span>'
  : p.meta?.source === 'user' ? '<span class="type-tag type-dummy">사용자</span>'
  : '<span class="type-tag type-real">JSON</span>';
const metaSummary = p => {
  const m = p.meta || {};
  const n = group => (m[group] || []).filter(k => !/[.\[]/.test(k)).length;
  return `원본 ${n('real')} · 사용자 ${n('user')} · API ${n('api')} · 계산 ${n('calc')} · 정보 없음 ${n('empty')}개 필드`;
};

// ---------- 유틸 ----------
// 받침 있으면 a, 없으면 b (예: 두부 → 가, 돼지고기 → 가, 김치 → 가, 감자 → 가, 양파 → 가, 밥 → 이)
const josa = (w, a, b) => { const c = String(w || '').trim().slice(-1).charCodeAt(0); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? a : b; };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// 식약처 이미지는 http:// 링크 → https 배포 주소에서 혼합 콘텐츠로 막히므로 표시할 때만 https로 바꿈 (JSON 원본값은 그대로 유지)
const imgUrl = u => u ? u.replace(/^http:\/\//, 'https://') : '';
// 썸네일 규칙: 사진 있음 → 사진 / 사진 없음 → 일러스트 36장 중 하나(.illu, '그림' 표식) / 사진 링크 깨짐 → 접시 placeholder(.no-img)
// 일러스트는 id로 정해지되(같은 레시피는 늘 같은 그림), 목록에서는 이웃 카드와 겹치지 않게 한 칸씩 민다 (withThumbs)
// 그림은 전부 asset/sprite.svg 한 파일(<symbol>)에 있고, tools/inline_sprite.py가 index.html 안에 넣어 둠 → <use href="#id">. 파일로 바로 열어도(file://) 보임
// cover=true면 카드 비율(16:10 등)에 맞춰 가운데를 잘라 꽉 채움 (음식 일러스트), false면 전체가 보이게 (빈 냉장고)
const pic = (id, cls = '', cover = true) => `<svg class="${cls}" aria-hidden="true"${cover ? ' viewBox="0 0 160 160" preserveAspectRatio="xMidYMid slice"' : ''}><use href="#${id}"></use></svg>`;
const THUMB_N = 36, THUMB_PAL = 9; // 36장 = 그릇 모양 4종(분류별) × 색 9종
const THUMB_SHAPE = { '국&찌개': 0, '밥': 1, '일품': 2, '반찬': 3 };
const thumbShape = p => THUMB_SHAPE[p.category] ?? ((Number(p.id) || 0) % 4);
const thumbOf = p => thumbShape(p) * THUMB_PAL + ((Math.abs(Number(p.id) || 0) * 7 + (p.name || '').length) % THUMB_PAL);
function withThumbs(list) { // [{p, hit, ...}] → 각 항목에 t(일러스트 번호) 부여. 모양은 분류대로 두고 색만 바꿔 이웃 카드와 겹치지 않게
  let prev = -1; const recent = [];
  return list.map(x => {
    const p = x.p || x, sh = thumbShape(p); let pal = thumbOf(p) % THUMB_PAL, t = sh * THUMB_PAL + pal;
    for (let k = 0; k < THUMB_PAL && (t === prev || recent.includes(t)); k++) { pal = (pal + 1) % THUMB_PAL; t = sh * THUMB_PAL + pal; }
    recent.push(t); if (recent.length > 4) recent.shift(); prev = t;
    return { ...x, t };
  });
}
function imgBox(p, cls, label, t) {
  if (!p.image) {
    const ti = t === undefined ? thumbOf(p) : t;
    return `<div class="img ${cls} illu" role="img" aria-label="${esc(p.name || '')} 일러스트 (사진 아님)">${pic('t' + String(ti + 1).padStart(2, '0'))}</div>`;
  }
  return `<div class="img ${cls} has-img"><img src="${esc(imgUrl(p.image))}" alt="${esc(p.name)} 사진" loading="lazy"
    onerror="this.parentNode.classList.remove('has-img');this.parentNode.classList.add('no-img');this.parentNode.innerHTML=pic('noimage')"></div>`;
}
// 값 없음(null) 규칙: '— 정보 없음'(회색)으로 표시하고 추정값을 넣지 않음. 숫자 필드는 단위도 붙이지 않음
const NA = '<span class="na">정보 없음</span>';
const info = v => (v === null || v === undefined || v === '') ? NA : esc(v);
const num = (v, unit) => (v === null || v === undefined) ? NA : `${v}${unit}`;
function recipeFacts(p) {
  const facts=[];
  if(p.time!=null)facts.push(num(p.time,'분')); // v0.9.69: 카드에서는 필드별 출처 태그 생략 (출처 칩 하나로 충분, 상세에서는 그대로 표시)
  if(p.level)facts.push(info(p.level));
  return facts.length ? facts.join(' · ') : '<span class="na">조리 시간·난이도 정보 없음</span>';
}

// 홈의 보유 재료 칩 텍스트 → ['계란','양파','김치']
const myIngredients = () => fridge().map(it => it.name);
// 레시피 재료 텍스트에 보유 재료 이름이 몇 개 들어 있는지 (재료 매칭 로직 고도화는 이후 주차)
// 같은 재료의 다른 표기를 맞춤 (ingredients_dictionary.json의 aliases와 같은 쌍 — 사전 연동은 이후 주차)
const ALIAS_FALLBACK = [['달걀', '계란'], ['참치캔', '참치캔'], ['참치', '참치캔'], ['묵은지', '김치']]; // 재료 사전을 못 읽었을 때만
// 긴 표기부터 자리표시로 바꾼 뒤 대표 이름으로 되돌림 → '참치'가 '참치캔' 안에서, '호박'이 '애호박' 안에서 두 번 바뀌는 문제 방지
let aliasKeys = null;
function alias(t) {
  let out = String(t ?? '');
  if (!aliasKeys) {
    const pairs = ingredientsDict.length ? ingredientsDict.flatMap(i => [[i.name, i.name], ...(i.aliases || []).map(a => [a, i.name])]) : ALIAS_FALLBACK;
    aliasKeys = pairs.filter(([a]) => a).sort((x, y) => y[0].length - x[0].length);
    if (!ingredientsDict.length) { const k = aliasKeys; aliasKeys = null; return apply(out, k); }
  }
  return apply(out, aliasKeys);
  function apply(s, keys) {
    const names = [];
    keys.forEach(([from, to]) => { if (s.includes(from)) { names.push(to); s = s.split(from).join(`\u0001${names.length - 1}\u0001`); } });
    return s.replace(/\u0001(\d+)\u0001/g, (_, i) => names[i]);
  }
}
const usesIng = (p, name) => alias(p.ingredientsText).includes(alias(name));
// 매칭 엔진: 이 레시피에 쓰이는 냉장고 재료 (털이 인증·이어 쓰기·임박 우선 정렬이 같이 씀)
const fridgeHits = p => fridge().filter(it => usesIng(p, it.name));
function matchCount(p, mine) {
  const t = alias(p.ingredientsText);
  return mine.map(alias).filter(m => t.includes(m)).length;
}

// ---------- 검색 조건 (UX 기준: 사용자가 실제로 고르는 축만) ----------
const FILTER_DEF = [
  { key: 'category', label: '분류', opts: [['밥', '밥'], ['일품', '일품요리'], ['국&찌개', '국·찌개'], ['반찬', '반찬']] },
  { key: 'time', label: '조리 시간', opts: [['15', '15분 이내'], ['30', '30분 이내'], ['60', '1시간 이내']] },
  { key: 'level', label: '난이도', opts: [['쉬움', '쉬움'], ['보통', '보통'], ['어려움', '어려움']] },
  { key: 'method', label: '조리 방법', opts: [['볶기', '볶기'], ['끓이기', '끓이기'], ['굽기', '굽기'], ['찌기', '찌기'], ['기타', '기타']] },
  { key: 'flag', label: '출처', opts: [['J', 'J 저장 JSON'], ['A', 'A API 반영'], ['U', 'U 사용자']] },
];
// '추천순'은 기준이 보이지 않아 선택지에서 뺌 → 기본은 '많이 만든 순'(이 레시피로 올라온 자랑 수). 같으면 검색어·내 재료 일치 순으로 정렬
const SORTS = [['match', '내 재료 많은 순'], ['made', '많이 만든 순'], ['time', '빨리 만드는 순'], ['easy', '쉬운 순'], ['name', '가나다순'], ['new', '최신 등록순']];
const LEVEL_ORDER = { '쉬움': 0, '보통': 1, '어려움': 2 };
// 이 레시피로 만든 요리 게시물 수 (레시피 카드의 '좋아요' 대신 보여주는 값 — 좋아요는 요리 게시물에만 있음)
const madeCount = id => posts.filter(p => p.recipeId === id).length;
const flt = { category: null, time: null, level: null, method: null, flag: null, sort: 'made', allMine: false, mineOnly: false };
const PAGE = 30; let listShown = PAGE;

const FILTER_LABEL = v => { for (const f of FILTER_DEF) { const o = f.opts.find(([k]) => k === v); if (o) return o[1]; } return v; };
let filtersOpen = false; // 기본은 접어 둠 (검색창과 결과 먼저)
// v0.9.69: 「모두 포함」(내 재료를 전부 쓰는 레시피)은 결과가 거의 0건이라 삭제 → 전체 / 내 재료 포함 두 가지
const MINE_OPTS = [['none', '전체'], ['any', '내 재료 포함']];
const mineMode = () => flt.mineOnly ? 'any' : 'none';
const activeLabels = () => FILTER_DEF.filter(f => flt[f.key]).map(f => FILTER_LABEL(flt[f.key]));
// 검색 패널의 ② 조건 ③ 정렬 섹션 + 적용 중 요약 한 줄. 조건은 접을 수 있고 접혀도 요약은 보임
function filterBar() {
  const act = FILTER_DEF.filter(f => flt[f.key]).map(f => FILTER_LABEL(flt[f.key]));
  const sortLabel = SORTS.find(([v]) => v === flt.sort)?.[1] || '많이 만든 순';
  const rows = FILTER_DEF.map(f => `<div class="frow"><span class="flabel">${f.label}</span><div class="fchips">${f.opts.map(([v, l]) =>
      `<button class="chip${flt[f.key] === v ? ' on' : ''}" type="button" data-f="${f.key}" data-v="${v}">${l}</button>`).join('')}</div></div>`).join('');
  return `<div class="fsec">
      <div class="fsec-h"><b>조건·정렬</b><span class="mu">${act.length ? `${act.length}개 적용 · ` : ''}${sortLabel}</span><button class="fsec-toggle" type="button" data-f="toggle" aria-expanded="${filtersOpen}" aria-label="${filtersOpen ? '조건 닫기' : '조건 열기'}">${uiIcon(filtersOpen ? 'chevron-up' : 'chevron-down')}</button></div>
      ${filtersOpen ? rows : ''}
      ${filtersOpen ? `<div class="frow"><span class="flabel">정렬</span><div class="fchips">${SORTS.filter(([v]) => v !== 'match' || myIngredients().length).map(([v, l]) => `<button class="chip${flt.sort === v ? ' on' : ''}" type="button" data-f="sort" data-v="${v}">${l}</button>`).join('')}</div></div>` : ''}
    </div>
    ${activeLabels().length ? `<div class="fsum">${activeLabels().map(esc).join(' · ')} <button class="chip reset" type="button" data-f="reset">초기화</button></div>` : ''}`;
}
function applyFilters(scored) {
  return scored.filter(({ p, hit }) =>
    (!flt.category || p.category === flt.category) &&
    (!flt.time || (p.time !== null && p.time <= Number(flt.time))) &&
    (!flt.level || p.level === flt.level) &&
    (!flt.method || p.method === flt.method) &&
    (!flt.flag || (flt.flag === 'real' ? p.flag !== 'D' : (flt.flag === 'A' ? apiApplied(p) : p.flag === flt.flag))) &&
    (!flt.allMine || (hit > 0 && hit === myIngredients().length)));
}
function sortResults(arr, q) {
  const byName = (a, b) => a.p.name.localeCompare(b.p.name, 'ko');
  const rel = (a, b) => (b.nameHit || 0) - (a.nameHit || 0) || (b.urgent || 0) - (a.urgent || 0) || b.hit - a.hit || (b.p.flag !== 'D') - (a.p.flag !== 'D') || byName(a, b);
  const f = { rel, time: (a, b) => ((a.p.time ?? 999) - (b.p.time ?? 999)) || rel(a, b), made: (a, b) => madeCount(b.p.id) - madeCount(a.p.id) || rel(a, b),
              match: (a, b) => b.hit - a.hit || (a.miss ?? 99) - (b.miss ?? 99) || madeCount(b.p.id) - madeCount(a.p.id) || byName(a, b),
              easy: (a, b) => ((LEVEL_ORDER[a.p.level] ?? 9) - (LEVEL_ORDER[b.p.level] ?? 9)) || rel(a, b),
              name: byName, new: (a, b) => (b.p.createdAt || '').localeCompare(a.p.createdAt || '') || rel(a, b) }[flt.sort === 'match' && !myIngredients().length ? 'made' : flt.sort] || rel;
  return [...arr].sort(f);
}
document.addEventListener('click', e => {
  const b = e.target.closest('.filters [data-f]'); if (!b) return;
  const k = b.dataset.f, v = b.dataset.v;
  if (k === 'toggle') { filtersOpen = !filtersOpen; renderList(); return; }
  if (k === 'reset') { Object.assign(flt, { category: null, time: null, level: null, method: null, flag: null, sort: 'made', allMine: false, mineOnly: false }); }
  else if (k === 'sort') flt.sort = v;
  else flt[k] = flt[k] === v ? null : v;
  listShown = PAGE;
  if ($('#list').classList.contains('on')) renderList();
  homeCount();
});
document.addEventListener('click', e => {
  if (e.target.closest('#list-more button')) { listShown += PAGE; renderList(); }
  const mm = e.target.closest('[data-mine]');
  if (mm) { const v = mm.dataset.mine; flt.mineOnly = v === 'any'; flt.allMine = false; if (flt.mineOnly && flt.sort === 'made') flt.sort = 'match'; if (!flt.mineOnly && flt.sort === 'match') flt.sort = 'made'; listShown = PAGE; renderList(); }
});
const moreBtn = (shown, total) => shown < total ? `<button class="more-btn" type="button" aria-label="더 보기">${uiIcon('chevron-down')}</button>` : ''; // 건수 없이 화살표만
let navIds = []; // 상세 좌우 스와이프에서 넘길 순서 (마지막으로 그린 목록/검색 결과)

// 검색어는 띄어쓰기로 나눈 단어가 모두(이름 또는 재료에) 들어가야 함 → "두부 찌개", "김치 볶음" 조합 검색
function queryResults(raw) {
  const mine = myIngredients();
  const tokens = alias(raw || '').split(/\s+/).map(norm).filter(Boolean);
  const scored = recipes.map(p => {
    const n = norm(p.name), ing = norm(alias(p.ingredientsText));
    if (!tokens.every(t => n.includes(t) || ing.includes(t))) return null;
    return { p, hit: matchCount(p, mine), miss: mine.length ? missingOf(p).length : null, nameHit: tokens.filter(t => n.includes(t)).length, urgent: fridgeHits(p).filter(isUrgent).length };
  }).filter(Boolean);
  return sortResults(applyFilters(flt.mineOnly ? scored.filter(r => r.hit > 0) : scored));
}

let listNotice = ''; // v0.9.70: 다른 화면에서 넘어온 한 번짜리 안내 (예: 삭제된 레시피)
function renderList() {
  const mine = myIngredients(), raw = $('#rec-q').value.trim();
  const mode = mineMode();
  // 냉장고 재료가 있을 때만 '내 재료' 조건을 보여 줌 (설명 문구 없음)
  $('#list-mine').hidden = !mine.length;
  $('#list-mine').innerHTML = mine.length ? MINE_OPTS.map(([v, l]) => `<button class="chip${mode === v ? ' on' : ''}" type="button" data-mine="${v}">${l}</button>`).join('') : '';
  $('#list-filters').innerHTML = filterBar();
  if (!recipes.length) { if (!loadFailed) $('#count').textContent = '불러오는 중…'; return; }
  $('#count').textContent = '';
  const results = queryResults(raw);
  navIds = results.map(r => r.p.id);
  const d = results.filter(r => r.p.flag === 'D').length;
  $('#count').textContent = raw && results.length ? `"${raw}" 검색 결과` : '';
  if (listNotice) { $('#count').innerHTML = `<span class="list-notice">${esc(listNotice)}</span>`; listNotice = ''; } // 전체 건수는 표시하지 않음
  const page = withThumbs(results.slice(0, listShown));
  $('#cards').innerHTML = page.map(({ p, hit, t }) => card(p, hit, mine.length, t)).join('');
  $('#list-state').innerHTML = results.length ? '' : emptyList(mine, raw);
  $('#list-more').innerHTML = results.length ? moreBtn(listShown, results.length) : '';
}
// 내 냉장고 기준 상태 플래그 (로그인 + 냉장고 재료가 있을 때): 없는 재료(양념 제외) 0개 = 바로 가능, 1개 = 1개 부족, 2개 이상 = n개 부족
function stockFlag(p) {
  if (!loggedIn() || !fridge().length || !p.ingredientsText) return '';
  const m = missingOf(p).length;
  return m === 0 ? '<span class="sflag ok" title="없는 재료 0개 (양념 제외)">바로 가능</span>'
       : m === 1 ? '<span class="sflag one" title="없는 재료 1개 (양념 제외)">1개 부족</span>'
       : `<span class="sflag many" title="없는 재료 ${m}개 (양념 제외)">${m}개 부족</span>`;
}
function card(p, hit, total, t) {
  const urg = fridgeHits(p).filter(isUrgent);
  const badge = stockFlag(p) + (hit ? `<span class="bg">내 재료 ${hit}종</span>` : '');
  return `<div class="card" data-go="detail" data-id="${p.id}">
    ${imgBox(p, '', '요리 사진', t)}
    <div>
      <b>${esc(p.name)}</b>${lvlTag(p)} ${originChip(p)}
      <p class="mu">${[p.time != null ? `${p.time}분` : '', p.category ? esc(uiCategory(p.category)) : '', madeCount(p.id) ? `자랑 ${madeCount(p.id)}건` : ''].filter(Boolean).join(' · ')}</p>
      ${badge}
    </div>
    <button class="fav-btn${isFav(p.id) ? ' on' : ''}" type="button" data-fav="${p.id}" aria-pressed="${isFav(p.id)}" aria-label="${isFav(p.id) ? '즐겨찾기 해제' : '즐겨찾기'}">${uiIcon('star', isFav(p.id))}</button>
  </div>`;
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-fav]'); if (!b) return;
  e.stopPropagation(); e.preventDefault();
  const id = Number(b.dataset.fav); toggleFav(id); const on = isFav(id);
  $$(`[data-fav="${id}"]`).forEach(x => { x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); x.setAttribute('aria-label', on ? '즐겨찾기 해제' : '즐겨찾기'); x.innerHTML = uiIcon('star', on); });
  if ($('#my').classList.contains('on')) renderMy();
}, true);
// 홈용 작은 빈 화면 (그림 없이 한 줄)
const miniEmpty = (text, action = '') => `<div class="mini-empty"><p>${text}</p>${action}</div>`;
// 표준 예외 화면 (결과 없음): 빈 냉장고 그림 + 무엇이 없는지 한 줄 + 왜/어떻게 한 줄 + 다음 행동 버튼. 모든 '0건' 화면이 이 함수를 씀
function emptyState({ title, hint, actions = [] }) {
  return `<div class="box empty">${pic('fridge', 'empty-img', false)}
    <b>${title}</b>${hint ? `<p class="mu">${hint}</p>` : ''}
    ${actions.map(a => `<button class="btn${a.dark ? ' dk' : ''}" ${a.go ? `data-go="${a.go}"` : ''} ${a.id ? `id="${a.id}"` : ''}>${a.label}</button>`).join('')}</div>`;
}
function emptyList(mine, raw) {
  const anyF = FILTER_DEF.some(f => flt[f.key]);
  const title = raw ? `"${esc(raw)}"에 맞는 레시피가 없어요` : flt.mineOnly && mine.length ? `내 재료(${mine.map(esc).join(' · ')})를 포함한 레시피가 없어요` : '조건에 맞는 레시피가 없어요';
  const hint = raw ? '다른 재료나 요리 이름으로 찾아보세요.' : flt.mineOnly ? '다른 재료를 등록해 보세요.' : '조건을 하나 풀어 보세요.';
  const actions = [];
  if (anyF) actions.push({ label: '검색 조건 초기화', id: 'flt-reset', dark: true });
  if (flt.mineOnly) actions.push({ label: `내 재료 상관없이 전체 보기`, id: 'show-all', dark: !anyF });
  if (raw) actions.push({ label: '검색어 지우기', id: 'q-clear', dark: !anyF && !flt.mineOnly });
  return emptyState({ title, hint, actions }).replace(/<\/div>$/, suggestChips('rec-q', topIngredients()) + '</div>');
}
// 검색 결과가 없을 때: 바로 눌러 볼 수 있는 추천 검색어 (레시피에 많이 들어가는 재료 / 자랑이 많은 요리)
const topIngredients = () => [...ingredientsDict].filter(x => (x.recipeCount || 0) > 0).sort((a, b) => b.recipeCount - a.recipeCount).slice(0, 6).map(x => x.name);
const topPostedDishes = () => Object.entries(posts.reduce((m, p) => (m[p.recipeName] = (m[p.recipeName] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1]).slice(0, 6).map(x => x[0]);
function suggestChips(input, words) {
  return words.length ? `<p class="mu suggest-lb">이렇게 찾아보세요</p><div class="suggest">${words.map(w => `<button class="chip" type="button" data-suggest="${esc(input)}" data-word="${esc(w)}">${esc(w)}</button>`).join('')}</div>` : '';
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-suggest]'); if (!b) return;
  const inp = $('#' + b.dataset.suggest); if (!inp) return;
  inp.value = b.dataset.word; inp.dispatchEvent(new Event('input', { bubbles: true }));
});
document.addEventListener('click', e => {
  if (e.target.closest('#show-all')) { flt.mineOnly = false; listShown = PAGE; renderList(); }
  if (e.target.closest('#q-clear')) { $('#rec-q').value = ''; listShown = PAGE; renderList(); }
  if (e.target.closest('#flt-reset')) { Object.assign(flt, { category: null, time: null, level: null, method: null, flag: null, allMine: false }); listShown = PAGE; renderList(); homeCount(); }
});

$('#rec-q').addEventListener('input', () => { listShown = PAGE; renderList(); });

// 홈 "보유 재료를 활용하는 레시피": 보유 재료 매칭 상위 2건 (실제 데이터 우선)
function renderHomeReco() {
  const box = $('#home-reco');
  if (!box || !recipes.length) return;
  // v0.9.57: 로그인 안 했거나 냉장고가 비었으면 추천을 숨기고 「냉장고 재료 등록」 카드
  const showReco = loggedIn() && fridge().length > 0;
  $('#home-reco-sec').hidden = !showReco; $('#home-fridge-cta').hidden = showReco;
  $('#home-plan').hidden = !loggedIn() || !myIngredients().length; // v0.9.71: 식사 계획은 로그인 + 냉장고 재료가 있을 때만 (재료가 없으면 「냉장고 재료 등록」 카드만)
  // v0.9.73: 글 줄이기 — 제목 + 짧은 한 줄 + 「등록」 하나 (로그인 전에는 누르면 로그인 화면)
  $('#home-fridge-cta-sub').textContent = loggedIn() ? '넣은 재료로 레시피를 골라 드려요' : fridge().length ? `로그인하면 재료 ${fridge().length}개로 찾아 드려요` : '로그인 후 이용할 수 있어요';
  $('#home-fridge-go').textContent = '등록';
  if (!showReco) { box.innerHTML = ''; return; }
  const mine = myIngredients();
  // 없는 재료가 적은 순 → 임박 재료 활용 → 겹치는 재료 많은 순 (v0.9.42: 통합 테스트 T19에서 '만들 수 있는' 첫 카드가 7개 부족한 문제 수정)
  const stock = fridge();
  const top = recipes.map(p => ({ p, hit: matchCount(p, mine), urgent: fridgeHits(p).filter(isUrgent).length, miss: missingOf(p, stock).length })).filter(r => r.hit > 0)
    .sort((a, b) => a.miss - b.miss || b.urgent - a.urgent || b.hit - a.hit).slice(0, 8); // 가로 스크롤 카드 최대 8개
  if (!top.length) { box.innerHTML = miniEmpty(mine.length ? '내 재료로 만들 수 있는 레시피가 없어요' : '냉장고에 재료를 등록하면 추천해 드려요', mine.length ? '' : '<button class="link-btn" type="button" data-open-fridge>재료 등록하기</button>'); return; }
  box.innerHTML = withThumbs(top).map(({ p, hit, urgent, miss, t }) => `<article class="pop reco" data-go="detail" data-id="${p.id}">
    <div class="reco-img">${imgBox(p, 'pop-img', '레시피 사진', t)}<span class="reco-badges"><span class="reco-badge${miss ? '' : ' ok'}">${miss ? `${miss}개 부족` : '바로 가능'}</span><span class="reco-badge">내 재료 ${hit}종</span></span></div>
    <div class="pop-body"><b>${esc(p.name)}</b><p class="mu">${esc(uiCategory(p.category || ''))} ${flagChip(p)}</p><p class="mu reco-facts">${recipeFacts(p)}</p></div>
  </article>`).join('');
  if (box.parentNode) box.parentNode.scrollLeft = 0; // 다시 그릴 때 첫 카드부터
}

// ---------- 마이: 즐겨찾기 · 내 레시피 (사용자 데이터 U) ----------
function miniCard(p, right, t) {
  return `<div class="card" data-go="detail" data-id="${p.id}">${imgBox(p, '', '요리 사진', t)}
    <div><b>${esc(p.name)}</b> ${originChip(p)}<p class="mu">${recipeFacts(p)}</p></div>
    ${right || ''}</div>`;
}
// 마이페이지 카드: 글은 이름 + 한 줄만, 나머지는 아이콘으로
const iconChip = (icon, label, attrs, n = '') => `<button class="chip ichip" type="button" ${attrs} aria-label="${label}" title="${label}">${uiIcon(icon)}${n === '' ? '' : `<b>${n}</b>`}</button>`;
const dateKo = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric' }); };
function myCard(p, right, t, when = '', attrs = '') {
  const facts = [when, p.time ? (typeof p.time === 'number' ? p.time + '분' : p.time) : '', p.level || ''].filter(Boolean).join(' · ');
  return `<div class="card my-card" data-go="detail" data-id="${p.id}"${attrs}>${imgBox(p, '', '요리 사진', t)}
    <div><b>${esc(p.name)}</b> <span class="flag flag-${p.flag}">${p.flag}</span>${facts ? `<p class="mu">${esc(facts)}</p>` : ''}</div><div class="my-side">${right || ''}</div></div>`;
}
// 이번 달 냉장고 기록 요약 — 비움률 카드가 씀 (v0.9.42: 마이페이지 요약 대시보드는 삭제)
function fridgeStats() {
  const now = new Date(), m0 = new Date(now.getFullYear(), now.getMonth(), 1);
  const log = store.get('flog', []).filter(x => new Date(x.t) >= m0);
  const cnt = k => log.filter(x => x.kind === k).length;
  const used = cnt('used'), rescued = log.filter(x => x.kind === 'used' && x.urgent).length, eaten = cnt('eaten'), discard = cnt('discard');
  const left = fridge().length, out = used + eaten;
  return { month: now.getMonth() + 1, used, rescued, discard, left, urgent: fridge().filter(isUrgent).length, rate: out + discard + left ? Math.round(out / (out + discard + left) * 100) : null };
}
// 마이페이지 현황판: 냉장고 재료 · 비움률 · 내 레시피 · 내 자랑 + 이번 주 내 순위. 타일을 누르면 해당 탭으로
function renderBoard() {
  const box = $('#my-board'); if (!box) return;
  const u = store.get('user', null), st = fridgeStats();
  const myPosts = posts.filter(isMyPost), myRecipes = recipes.filter(isMyRecipe);
  const wk = weekRange(0);
  const cur = scorePosts(posts.filter(p => inWeek(p, wk)));
  const mine = u ? cur.chefs.findIndex(c => c.id === u.id) : -1;
  // 아이콘은 아래 탭과 같은 것: 냉장고 = fridge, 내 레시피 = book, 내 자랑 = feed
  const tile = (icon, label, val, tab) => `<button class="rd-tile" type="button" data-board="${tab}"><span class="rd-lb">${uiIcon(icon)}${label}</span><b>${val}</b></button>`;
  box.innerHTML = tile('fridge', '냉장고 재료', st.left + '종', 'fr') + tile('chart', `${st.month}월 비움률`, st.rate === null ? '—' : st.rate + '%', 'fr') + tile('book', '내 레시피', myRecipes.length + '개', 'mine') + tile('feed', '내 자랑', myPosts.length + '건', 'posts')
    + `<div class="rd-tile rd-me"><span class="rd-lb">${uiIcon('trophy')}이번 주 내 순위</span>${u ? (mine >= 0 ? `<b>${mine + 1}위</b>${scoreTip(cur.chefs[mine].pts, cur.chefs[mine].likes, cur.chefs[mine].used, 'rd-score', cur.chefs[mine].posts)}` : '<b>-</b><span class="rd-sub">이번 주 자랑 없음</span>') : '<b>-</b><span class="rd-sub">로그인하면 보여요</span>'}</div>`;
}
document.addEventListener('click', e => { const d = e.target.closest('[data-board]'); if (d) $(`#my .tabs [data-tab="${d.dataset.board}"]`)?.click(); });
function renderMy() {
  const u = store.get('user', null);
  $('#my-name').innerHTML = (u ? esc(u.nick) : '로그인이 필요해요') + (u?.demo ? ' ' + demoTag({ demo: true }) : '');
  $('#my-sub').textContent = u ? (u.demo ? '' : u.loginId ? '@' + u.loginId : u.email || '') : '';
  $('#my-logout').hidden = !u; $('#my-login').hidden = !!u;
  syncTopLogin(u); syncDemoToggle();
  const myPosts = posts.filter(isMyPost).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const favs = recipes.filter(p => isFav(p.id));
  if ($('#fav-n')) $('#fav-n').textContent = favStoredCount(); // 즐겨찾기 총 개수 (LocalStorage ft_fav)
  $('#posts-n').textContent = myPosts.length; $('#mine-n').textContent = recipes.filter(isMyRecipe).length; // v0.9.58: 탭마다 개수
  navIds = favs.map(p => p.id);
  if (favSel) { const ok = new Set(favs.map(p => p.id)); favSel = new Set([...favSel].filter(id => ok.has(id))); }
  $('#fav-list').innerHTML = favBar(favs.length) + (favs.length ? withThumbs(favs.map(p => ({ p }))).map(({ p, t }) => favSel
      ? myCard(p, `<span class="fav-check${favSel.has(p.id) ? ' on' : ''}" aria-hidden="true">${favSel.has(p.id) ? uiIcon('check') : ''}</span>`, t, '', ` data-fav-pick="${p.id}" role="checkbox" aria-checked="${favSel.has(p.id)}" tabindex="0"`)
      : myCard(p, uiIcon('star', true), t)).join('')
    : emptyState({ title: '즐겨찾기가 없어요', hint: '', actions: [{ label: '레시피 보기', go: 'list', dark: true }] }));
  // 내 자랑: 요리 피드와 같은 카드(투표·점수). 책 아이콘 = 이 요리의 레시피로 이동 (내 레시피와 연결)
  const pq = norm($('#posts-q').value), shownPosts = pq ? myPosts.filter(p => norm((recipeOf(p)?.name || '') + ' ' + (p.text || '')).includes(pq)) : myPosts; // 내 자랑 검색: 요리 이름·후기
  $('#posts-list').innerHTML = shownPosts.length ? shownPosts.map(p => postCard(p, { mine: true })).join('')
    : pq ? `<p class="mu my-none">"${esc($('#posts-q').value.trim())}" 검색 결과가 없어요</p>`
    : emptyState({ title: u ? '자랑한 요리가 없어요' : '로그인이 필요해요', hint: '', actions: u ? [{ label: '레시피 보기', go: 'list', dark: true }] : [] });
  renderFridge(); renderReport(); syncLsCount(); // v0.9.57: 현황판(서머리) 삭제
  // 내 레시피 = 직접 등록한 레시피만. 내 자랑처럼 등록 날짜 표시, 오른쪽은 삭제만
  const mineAll = recipes.filter(isMyRecipe), mq = norm($('#mine-q').value);
  const mine = mq ? mineAll.filter(p => norm(p.name + ' ' + (p.ingredientsText || '')).includes(mq)) : mineAll; // 내 레시피 검색: 이름·재료
  $('#mine-list').innerHTML = mine.length
    ? withThumbs(mine.map(p => ({ p }))).map(({ p, t }) => myCard(p, iconChip('trash', '레시피 삭제', `data-del="${p.id}"`), t, dateKo(p.createdAt))).join('')
    : mq ? `<p class="mu my-none">"${esc($('#mine-q').value.trim())}" 검색 결과가 없어요</p>`
    : emptyState({ title: '등록한 레시피가 없어요', hint: '', actions: [] });
}
$('#mine-q').addEventListener('input', () => renderMy());
$('#posts-q').addEventListener('input', () => renderMy());
document.addEventListener('click', e => {
  const d = e.target.closest('[data-del]');
  if (d) { e.stopPropagation(); deleteUserRecipe(Number(d.dataset.del)); renderMy(); }
  const pd = e.target.closest('#posts-list [data-pdel]');
  if (pd) { e.stopPropagation(); deletePost(Number(pd.dataset.pdel)); renderMy(); }
}, true);

// ---------- 냉장고 재료 전체 삭제 (두 번 눌러야) — 기록(비움률)에는 남기지 않음 ----------
let frClearArmed = null, frClearBtn = '';
document.addEventListener('click', e => { // 마이페이지 냉장고 「재료 전체 삭제」 + 홈 히어로 「전체 삭제」 (같은 동작)
  const b = e.target.closest('#fr-clear, #mine-clear'); if (!b) return;
  const idle = () => '전체 삭제';
  if (!frClearArmed || frClearBtn !== b.id) { clearTimeout(frClearArmed); frClearBtn = b.id;
    frClearArmed = setTimeout(() => { frClearArmed = null; if (document.body.contains(b)) { b.classList.remove('armed'); b.querySelector('span').textContent = idle(); } }, 3000);
    b.classList.add('armed'); b.querySelector('span').textContent = `한 번 더 누르면 ${fridge().length}개 모두 삭제`; return; }
  clearTimeout(frClearArmed); frClearArmed = null; frOpen = null;
  setFridge([]); fridgeChanged(); renderMy();
});

// ---------- 이 브라우저 데이터 전체 초기화 (LocalStorage ft_ 키 전부) ----------
// 두 번 눌러야 지워짐(3초 안). Firebase 계정에 저장된 데이터는 그대로 두고, 로그인 상태만 이 브라우저에서 풀림
const lsKeys = () => { try { return Object.keys(localStorage).filter(k => k.startsWith('ft_')); } catch { return []; } };
function syncLsCount() { const el = $('#ls-count'); if (el) el.textContent = lsKeys().length + '개'; }
let lsArmed = null;
document.addEventListener('click', async e => {
  const b = e.target.closest('#ls-reset'); if (!b) return;
  const keys = lsKeys();
  if (!lsArmed) {
    lsArmed = setTimeout(() => { lsArmed = null; b.classList.remove('armed'); syncLsCount(); }, 3000);
    b.classList.add('armed'); $('#ls-count').textContent = `한 번 더 누르면 ${keys.length}개 삭제`; return;
  }
  clearTimeout(lsArmed); lsArmed = null;
  Object.values(privateTimers).forEach(clearTimeout); // 지우는 중에 계정으로 빈 값이 올라가지 않게
  try { if (window.fb && store.get('user', null)?.via === 'firebase') await window.fb.signOut(); } catch (err) { console.warn('[로그아웃]', err.message); }
  keys.forEach(k => { try { localStorage.removeItem(k); } catch {} });
  console.log('[LocalStorage] 전체 초기화 —', keys.length + '개 삭제:', keys.join(', '), '/ 남은 ft_ 키:', lsKeys().length);
  location.hash = '#home'; location.reload();
});

// ---------- 마이페이지 · 데이터 명세: 지금 불러온 데이터에서 바로 셈 ----------
function renderSpec() { renderDataSpecification(); renderApiSource(); syncLiveInfo(); }
// ---------- API 실시간 연동 (데이터 명세 화면) ----------
let apiLiveRunning = false;
function syncLiveInfo(msg) {
  const el = $('#api-live-status'); if (!el) return;
  const rows = store.get('api_responses', []), last = store.get('api_live_at', null);
  el.textContent = msg || (last ? `마지막 실시간 연동 ${new Date(last).toLocaleString('ko-KR')} · 저장된 응답 ${rows.length}건 (성공 ${rows.filter(r => r.status === 'success').length})` : '아직 실시간 연동을 하지 않았어요');
}
async function apiLiveSync() {
  if (apiLiveRunning) return; apiLiveRunning = true;
  const btn = $('#api-live'), bar = $('#api-live-bar'), targets = recipes.filter(apiTarget);
  btn.disabled = true; btn.textContent = '연동 중…';
  let done = 0, ok = 0, lastReason = '';
  for (let i = 0; i < targets.length; i += 4) { // 4건씩 동시에
    await Promise.all(targets.slice(i, i + 4).map(p => fetchApi(p, { force: true }).then(r => { done++; if (r.ok) ok++; else lastReason = r.reason || ''; })));
    bar.style.width = Math.round(done / targets.length * 100) + '%';
    syncLiveInfo(`${done} / ${targets.length}건 확인 중… (성공 ${ok})`);
  }
  store.set('api_live_at', new Date().toISOString());
  btn.disabled = false; btn.textContent = 'API 실시간 연동';
  apiLiveRunning = false;
  // 하나도 못 받았으면 포기 화면: 원인 + 저장 JSON 원본으로 계속
  const fail = $('#api-live-fail');
  if (fail) fail.remove();
  if (!ok) btn.insertAdjacentHTML('beforebegin', `<div class="api-fail" id="api-live-fail"><div><b>${apiFailText(lastReason)}</b><p class="mu">저장된 레시피(JSON 원본)로 계속 보여 드려요. <span class="api-why">(${esc(lastReason)})</span></p></div></div>`);
  syncLiveInfo(`연동 완료 ${new Date().toLocaleString('ko-KR')} · ${targets.length}건 중 성공 ${ok} · 실패 ${targets.length - ok} — 응답은 이 브라우저에 JSON으로 저장했어요`);
  if (typeof syncApiExportInfo === 'function') syncApiExportInfo();
}
document.addEventListener('click', e => { if (e.target.closest('#api-live')) apiLiveSync(); });
// API 연동 소스: 요청 주소(인증키는 가림) · 받아 오는 필드 · 적용 규칙 · 실제 호출 코드
function renderApiSource() {
  const el = $('#api-source'); if (!el) return;
  el.innerHTML = `<p class="mu">요청 주소 (인증키는 <code>js/config.js</code>의 <code>API_KEY</code>, 화면에는 가림)</p>
    <pre class="data-json">GET ${esc(API_BASE)}/{인증키}/${esc(API_SERVICE)}/json/1/5/RCP_NM={요리 이름}</pre>
    <p class="mu">받아 오는 값 → 우리 레시피 필드</p>
    <ul class="api-map">${Object.entries(API_FIELD_MAP).map(([k, v]) => `<li><code>${esc(v)}</code> → <code>${esc(k)}</code></li>`).join('')}</ul>
    <p class="mu">적용 규칙: 응답의 요리 이름과 번호(RCP_SEQ)가 원본과 둘 다 같을 때만 적용 · ${API_TIMEOUT / 1000}초 안에 응답이 없거나 실패하면 저장 JSON 원본 유지 · 결과는 성공·실패 모두 <code>ft_api_responses</code>에 기록</p>
    <p class="mu">호출 코드 (<code>js/app.js</code> fetchApi)</p>
    <pre class="data-json api-code">${esc(fetchApi.toString())}</pre>`;
}

// ---------- 마이페이지 · 냉장고: 재료 · 남은 양 · 보관 기한, 나갈 때 '먹음'/'버림' ----------
const ING_ICON = { 계란: '🥚', 달걀: '🥚', 양파: '🧅', 감자: '🥔', 고구마: '🍠', 토마토: '🍅', 당근: '🥕', 오이: '🥒', 가지: '🍆', 파프리카: '🫑', 피망: '🫑', 고추: '🌶️', 브로콜리: '🥦', 배추: '🥬', 상추: '🥬', 김치: '🥬', 시금치: '🥬',
  마늘: '🧄', 버섯: '🍄', 치즈: '🧀', 식빵: '🍞', 빵: '🍞', 베이컨: '🥓', 밥: '🍚', 쌀: '🍚', 우유: '🥛', 참치: '🥫', 캔: '🥫', 라면: '🍜', 면: '🍜', 새우: '🦐', 오징어: '🦑', 생선: '🐟', 고등어: '🐟', 버터: '🧈', 닭: '🍗', 고기: '🥩', 돼지: '🥩', 소고기: '🥩', 햄: '🥓', 소시지: '🌭',
  옥수수: '🌽', 레몬: '🍋', 사과: '🍎', 바나나: '🍌', 콩: '🫘', 파: '🌱', 부추: '🌱', 깻잎: '🍃', 애호박: '🥒', 호박: '🎃', 무: '🥕' };
// 아이콘은 표시용: 재료 사전의 표준 이름 → 이름에 들어 있는 낱말 순으로 찾고, 없으면 이름 첫 글자
function ingIcon(name) {
  const n = String(name || '').trim(), c = InventoryEngine.canonical(n, ingredientsDict);
  if (ING_ICON[c] || ING_ICON[n]) return ING_ICON[c] || ING_ICON[n];
  const k = Object.keys(ING_ICON).sort((a, b) => b.length - a.length).find(x => n.includes(x));
  return k ? ING_ICON[k] : `<i class="fr-letter">${esc(n.slice(0, 1))}</i>`;
}
let frOpen = null; // 펼쳐 놓은 재료 이름
let frReturnCook = false; // v0.9.74: 요리하기 ①에서 「보유 양 입력」으로 왔을 때 돌아가기 버튼
document.addEventListener('click', e => { if (e.target.closest('[data-back-cook]')) { frReturnCook = false; frOpen = null; go('cook'); } });
const frQ = ''; // v0.9.58: 냉장고 재료 검색 삭제
function renderFridge() {
  const all = [...fridge()].sort((a, b) => (dday(a.exp) ?? 999) - (dday(b.exp) ?? 999));
  const f = frQ ? all.filter(it => norm(it.name).includes(norm(frQ))) : all; // 냉장고 재료 검색
  if (!f.some(it => it.name === frOpen)) frOpen = null;
  const dShort = it => { const d = dday(it.exp); return d === null ? '' : d < 0 ? '지남' : d === 0 ? '오늘' : 'D-' + d; };
  // v0.9.58: 「+ 등록」은 내 레시피와 같은 버튼(위 오른쪽). 고른 재료의 현황은 타일 위에 뜸
  const tiles = f.map(it => { const st = isExpired(it) ? ' over' : isUrgent(it) ? ' urgent' : '';
    return `<button class="fr-tile${st}${it.name === frOpen ? ' on' : ''}" type="button" data-frt="${esc(it.name)}" aria-label="${esc(it.name)} ${dShort(it)}"><span class="fr-ico" aria-hidden="true">${ingIcon(it.name)}</span><span class="fr-nm">${esc(it.name)}</span>${st ? `<em class="fr-d">${dShort(it)}</em>` : ''}</button>`; }).join('')
    + (all.length ? `<button class="fr-clear" type="button" id="fr-clear">${uiIcon('trash')}<span>전체 삭제</span></button>` : '');
  const it = f.find(x => x.name === frOpen);
  const edit = it ? `<div class="fr-row${isUrgent(it) ? ' urgent' : isExpired(it) ? ' over' : ''}" data-fr="${esc(it.name)}">
      <div class="ff-h"><span class="fr-ico" aria-hidden="true">${ingIcon(it.name)}</span><b>${esc(it.name)}</b>${dTag(it)}${it.demo ? ' <span class="flag flag-D">D</span>' : ''}<button class="ff-x" type="button" data-frt="${esc(it.name)}" aria-label="${esc(it.name)} 현황 닫기">${uiIcon('close')}</button></div>
      <div class="ff-2"><div class="ff-f"><span>남은 양</span><input class="in fr-qty" value="${esc(it.qty || '')}" placeholder="남은 양 (예: 300g)" aria-label="${esc(it.name)} 남은 양"></div>
        <div class="ff-f"><span>보관 기한</span><input class="in fr-exp" type="date" value="${it.exp || ''}" aria-label="${esc(it.name)} 보관 기한"></div></div>
      <div class="fr-act fr-act2"><button class="fa-bin" type="button" data-fx="discard">${uiIcon('trash')}폐기</button><button class="fa-ok" type="button" data-fx="eaten">${uiIcon('check')}사용 완료</button></div></div>` : '';
  $('#fr-n').textContent = all.length;
  $('#fr-list').innerHTML = (frReturnCook ? `<button class="fr-back-cook" type="button" data-back-cook>${uiIcon('chevron-left')}요리하기로 돌아가기</button>` : '') + edit + (all.length ? `<div class="fr-grid">${tiles}</div>` : '<p class="mu my-none">아직 재료가 없어요. 이름을 적고 「넣기」를 눌러 보세요.</p>');
}
// 재료 등록의 단위: 사용자가 쓰지 않고 재료 이름에 맞춰 자동 선택 (숫자만 입력). 필요하면 목록에서 바꿀 수 있음
// 규칙은 팀이 정한 기본값 — 재료 사전의 표준 이름(달걀 → 계란)으로 찾고, 없으면 g
const UNIT_OF = { 두부: '모', 계란: '개', 양파: '개', 감자: '개', 애호박: '개', 토마토: '개', 당근: '개', 오이: '개', 가지: '개', 파프리카: '개', 청양고추: '개', 홍고추: '개', 브로콜리: '개', 양배추: '개',
  대파: '대', 마늘: '쪽', 깻잎: '장', 치즈: '장', 식빵: '장', 베이컨: '장', 어묵: '장', 밥: '공기', 배추: '포기', 우유: 'mL', 참치캔: '캔', 라면: '봉', 새우: '마리', 버터: 'g' };
function unitFor(name) { const c = InventoryEngine.canonical(String(name || '').trim(), ingredientsDict); return UNIT_OF[c] || UNIT_OF[String(name || '').trim()] || 'g'; }
function syncFrUnit(manual) {
  const sel = $('#fr-unit'); if (!sel) return;
  if (!sel.options || !sel.options.length) sel.innerHTML = InventoryEngine.UNITS.map(u => `<option>${u}</option>`).join('');
  const n = String($('#fr-name').value || '').trim();
  if (!manual) sel.value = unitFor(n);
  $('#fr-unit-hint').textContent = n ? `「${n}」 단위: ${sel.value}${manual ? ' (직접 바꿈)' : ' (자동 선택)'}` : '단위는 재료 이름에 맞춰 자동으로 골라요.';
}
$('#fr-name').addEventListener('input', () => syncFrUnit(false));
// v0.9.63: 재료 이름을 쓰면 양·단위·기한 줄을 보여 주고, 비우면 숨김 (등록 후에도 숨김)
const syncFrExtra = () => { const has = !!String($('#fr-name').value || '').trim(); const ex = $('#fr-extra'); if (ex) ex.hidden = !has; $('#fr-form .fr-input')?.classList.toggle('has', has); }; // v0.9.66: 이름을 쓰면 「넣기」가 진해짐
$('#fr-name').addEventListener('input', syncFrExtra);
$('#fr-unit').addEventListener('change', () => syncFrUnit(true));
function frQty() { // 숫자만 넣으면 자동 단위를 붙임. '150g'처럼 단위까지 쓴 값은 그대로 둠
  const raw = $('#fr-qty').value.trim(); if (!raw) return '';
  return /^[0-9]+([.,/][0-9]+)?$/.test(raw) ? raw.replace(',', '.') + $('#fr-unit').value : raw;
}
const frMsg = (t, err = false) => { const m = $('#fr-msg'); if (!m) return; m.textContent = t; m.classList.toggle('err', err); clearTimeout(frMsg.t); if (t) frMsg.t = setTimeout(() => { m.textContent = ''; }, 3500); };
$('#fr-add').addEventListener('click', () => { const n = $('#fr-name').value.trim(); if (!n) { frMsg('재료 이름을 적어 주세요', true); $('#fr-name').focus(); return; }
  const rawQ = $('#fr-qty').value.trim(); if (rawQ && (/^-/.test(rawQ) || (/^[0-9.,/]+$/.test(rawQ) && !(parseFloat(rawQ.replace(',', '.')) > 0)))) { frMsg('양은 0보다 큰 숫자로 적어 주세요', true); $('#fr-qty').focus(); return; }
  const dup = myIngredients().includes(n); frMsg(dup ? `「${n}」${josa(n, '은', '는')} 이미 있어서 양·기한만 바꿨어요` : `「${n}」 넣었어요`);
  const q = frQty(); if (myIngredients().includes(n)) { setFridge(fridge().map(it => it.name === n ? { ...it, exp: $('#fr-exp').value || it.exp, qty: q || it.qty, quantityOrigin: 'user' } : it)); fridgeChanged(); } else addIngredient(n, $('#fr-exp').value || null, q); $('#fr-name').value = ''; $('#fr-qty').value = ''; $('#fr-exp').value = ''; syncFrUnit(false); });
$('#fr-add').addEventListener('click', () => setTimeout(syncFrExtra, 0));
$('#fr-name').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#fr-add').click(); } });
$('#fr-list').addEventListener('change', e => {
  const row = e.target.closest('[data-fr]'); if (!row) return;
  setFridge(fridge().map(it => it.name === row.dataset.fr ? { ...it, qty: row.querySelector('.fr-qty').value.trim(), quantityOrigin: 'user', exp: row.querySelector('.fr-exp').value || null } : it)); fridgeChanged();
});
$('#fr-list').addEventListener('click', e => {
  const tl = e.target.closest('[data-frt]');
  if (tl) { frOpen = frOpen === tl.dataset.frt ? null : tl.dataset.frt; renderFridge();
    if (frOpen) $('#fr-list .fr-row')?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); return; }
  const b = e.target.closest('[data-fx]'); if (!b) return;
  const name = b.closest('[data-fr]').dataset.fr, it = fridge().find(x => x.name === name);
  flog(name, b.dataset.fx, { urgent: it ? isUrgent(it) : false, expired: it ? isExpired(it) : false });
  setFridge(fridge().filter(x => x.name !== name)); fridgeChanged();
});
// ---------- 마이페이지 · 5. 털이 리포트: 이번 달 냉장고 기록에서 계산 ----------
function renderReport() { // v0.9.59: 마이페이지 요약(탭 위) — 이번 달 비움률 한 줄 + 이번 주 내 순위·점수(누르면 계산식)
  const st = fridgeStats(), u = store.get('user', null);
  const cur = scorePosts(posts.filter(p => inWeek(p, weekRange(0)))), mine = u ? cur.chefs.findIndex(c => c.id === u.id) : -1, me = cur.chefs[mine];
  // v0.9.68: 아이콘 + 값(18) + 짧은 라벨(14). 아이콘만으로는 뜻이 안 보여서 라벨을 값 아래에 다시 둠
  const rankVal = u && me ? `${mine + 1}위 <small>${me.pts}점</small>` : '<span class="st-none">자랑 없음</span>';
  if (!u) { $('#report').innerHTML = '<p class="mu my-guest">로그인하면 비움률과 이번 주 순위가 보여요.</p>'; return; } // v0.9.70 예외: 로그인 전에는 「-」 두 칸 대신 안내 한 줄
  $('#report').innerHTML = `<div class="my-stats">
    <div class="stat st-fr" title="${st.month}월 비움률 = (활용 + 그냥 먹음) ÷ (활용 + 그냥 먹음 + 버림 + 지금 남은 재료) · 이번 달 냉장고 기록으로 계산">
      <span class="st-ico" aria-hidden="true">${uiIcon('fridge')}</span><span class="st-tx"><b class="st-val">${st.rate === null ? '<span class="st-none">기록 없음</span>' : st.rate + '%'}</b><span class="st-lb">${st.month}월 비움률</span></span></div>
    <div class="stat st-rk" title="이번 주 순위${u ? (me ? ' · ' : ' · ') : ' · '}${u ? (me ? `자랑 ${PT_POST}×${me.posts} + 투표 ${PT_LIKE}×${me.likes} + 재료 ${PT_USED}×${me.used}` : '이번 주 자랑 없음') : '로그인하면 보여요'}">
      <span class="st-ico" aria-hidden="true">${uiIcon('trophy')}</span><span class="st-tx"><b class="st-val">${rankVal}</b><span class="st-lb">이번 주 순위</span></span></div>
  </div>`;
}
document.addEventListener('click', e => { if (e.target.closest('#rep-go')) { $('#rec-q').value = ''; flt.mineOnly = true; flt.sort = 'match'; listShown = PAGE; go('list'); } });

function deleteUserRecipe(id) {
  if (!canDelRecipe(recipes.find(r => r.id === id))) return;
  if (cloudWrite() && !recipes.find(r => r.id === id)?.local) { window.fb.deleteRecipe(id).catch(err => { console.warn('[Firestore 삭제 실패]', err.code || err.message); cloudSync(); }); recipes = recipes.filter(r => r.id !== id);
    const f = favIds(); f.delete(id); store.set('fav', [...f]); return; }
  store.set('deleted_recipe_ids', [...new Set([...store.get('deleted_recipe_ids', []), id])]);
  if (!store.get('deleted_recipe_ids', []).includes(id)) return;
  store.set('recipes', store.get('recipes', []).filter(r => r.id !== id));
  recipes = recipes.filter(r => r.id !== id);
  posts = posts.filter(x => x.recipeId !== id); // 지운 레시피의 자랑 글도 화면에서 함께 정리
  const f = favIds(); f.delete(id); store.set('fav', [...f]);
}
// 레시피 등록 사진: 카메라·앨범 → 480px JPEG로 줄여 이 브라우저에 저장
let newPhoto = null;
function setNewPhoto(data) {
  newPhoto = data; const box = $('#n-preview');
  box.classList.toggle('has-img', !!data); // 요리 자랑하기와 같은 사진 상자
  box.innerHTML = data ? `<img src="${data}" alt="등록할 요리 사진">` : '';
  $('#n-photo-del').hidden = !data;
}
$('#n-photo').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  const img = new Image(); img.onload = () => {
    const k = Math.min(1, 480 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    setNewPhoto(c.toDataURL('image/jpeg', 0.7)); URL.revokeObjectURL(img.src); e.target.value = '';
  };
  img.onerror = () => { $('#n-msg').hidden = false; $('#n-msg').textContent = '이미지 파일을 읽지 못했어요. JPG·PNG를 골라 주세요.'; };
  img.src = URL.createObjectURL(f);
});
$('#n-photo-del').addEventListener('click', () => setNewPhoto(null));
// ---------- 레시피 등록 (U): recipes_existing.json과 같은 구조로 만들어 localStorage에 저장 ----------
const USER_ID_BASE = 100001; // 식약처(31~3577)·팀(90001~)과 겹치지 않는 범위
$('#new-form').addEventListener('submit', async e => {
  e.preventDefault();
  if (cloudWrite() && needCloudLogin('레시피를 등록')) return;
  const author = store.get('user', null);
  if (!author) { afterLogin = { to: 'new' }; go('login'); authMsg('레시피를 등록하려면 로그인해 주세요.', false); return; }
  const v = id => $(id).value.trim();
  const steps = v('#n-steps').split('\n').map(t => t.trim()).filter(Boolean);
  const miss = [];
  if (!v('#n-name')) miss.push('레시피 이름');
  if (!v('#n-category')) miss.push('분류');
  if (!v('#n-method')) miss.push('조리 방법');
  if (!v('#n-ing')) miss.push('재료');
  if (!steps.length) miss.push('조리 순서');
  const img = newPhoto; // 사진은 직접 찍거나 앨범에서 고른 것 (URL 입력 없음)
  const msg = $('#n-msg');
  if (miss.length) { msg.hidden = false; msg.textContent = `입력을 확인해 주세요: ${miss.join(', ')}`; return; }
  if (recipes.some(p => p.name === v('#n-name'))) { msg.hidden = false; msg.textContent = `"${v('#n-name')}"은 이미 있는 레시피예요. 이름을 바꾸거나 기존 레시피를 확인해 주세요.`; return; }
  msg.hidden = true;
  const ids = [...recipes.filter(p => isUser(p) && !p.demo).map(p => p.id), ...store.get('deleted_recipe_ids', []).filter(id => id < 800001)]; // 가상 레시피(800001~) 제외
  const time = v('#n-time') ? Number(v('#n-time')) : null, level = v('#n-level') || null, tip = v('#n-tip') || null;
  if (time !== null && (!Number.isInteger(time) || time < 1 || time > 600)) { msg.hidden=false; msg.textContent='조리 시간은 1~600분의 정수로 입력해 주세요.'; return; }
  if (!ALLOWED.category.includes(v('#n-category')) || !ALLOWED.method.includes(v('#n-method')) || (level && !ALLOWED.level.includes(level))) { msg.hidden=false; msg.textContent='분류·조리 방법·난이도를 확인해 주세요.'; return; }
  const servings = $('#n-servings').value ? Number($('#n-servings').value) : null;
  if (servings !== null && (!Number.isFinite(servings) || servings < 0.1 || servings > 100)) { msg.hidden = false; msg.textContent = '기준 인분은 0.1~100 범위로 입력해 주세요.'; return; }
  const optional = { time, level, tip, image: img || null, servings };
  const userFields = ['name', 'method', 'category', 'author', 'ingredientsText', 'steps', ...Object.keys(optional).filter(k => optional[k] !== null)];
  const p = {
    id: ids.length ? Math.max(...ids) + 1 : USER_ID_BASE, flag: 'U',
    name: v('#n-name'), method: v('#n-method'), category: v('#n-category'), author: nickname(), authorId: author.id,
    time, level, servings, weight: null, calories: null, carb: null, protein: null, fat: null, sodium: null,
    hashtag: '사용자등록', image: img || null, imageStep: null,
    ingredientsText: v('#n-ing'), steps: steps.map((text, i) => ({ text: `${i + 1}. ${text.replace(/^\d+\.\s*/, '')}`, image: null })),
    tip, createdAt: new Date().toISOString(),
    meta: { source: 'user', real: [], dummy: [], api: [], user: userFields,
            note: `사용자 ${nickname()}${josa(nickname(), '이', '가')} ${new Date().toLocaleDateString('ko-KR')} 등록 — 검증되지 않은 사용자 데이터` },
  };
  if (cloudWrite()) { p.id = Date.now(); p.meta.note = `사용자 ${nickname()}${josa(nickname(), '이', '가')} ${new Date().toLocaleDateString('ko-KR')} 등록 — Firestore에 저장, 검증되지 않은 사용자 데이터`; }
  Object.assign(p, normalizeStored('recipes', [p])[0]);
  if (cloudWrite()) {
    try { await window.fb.addRecipe(p); }
    catch (err) { console.warn('[Firestore 저장 실패]', err); msg.hidden = false; msg.textContent = AUTH_ERR[err.code] || '레시피를 서버에 저장하지 못했어요. 사진 크기와 연결을 확인해 주세요.'; return; }
  } else {
    store.set('recipes', [...store.get('recipes', []), p]);
    if (!store.get('recipes', []).some(r => r.id === p.id)) { msg.hidden=false; msg.textContent='레시피를 저장하지 못했어요. 저장 공간을 확인해 주세요.'; return; }
  }
  recipes = [...recipes, p];
  sheetLog('recipe', { id: p.id, name: p.name, author: p.author, category: p.category });
  e.target.reset(); setNewPhoto(null);
  navStack.length = 0; curScreen = 'my'; // 등록을 마친 뒤 뒤로(<)는 등록 양식이 아니라 마이페이지로
  openDetail(p.id); go('detail');
});

// =====================================================================
// =====================================================================
const API_BASE = 'https://openapi.foodsafetykorea.go.kr/api';          // http는 GitHub Pages(https)에서 혼합 콘텐츠로 차단
const API_SERVICE = 'COOKRCP01';                                        // 조리식품의 레시피 DB
const API_TIMEOUT = 5000;
// 응답 필드 → recipes_existing.json 필드 (meta.api에 적힌 7개)
const API_FIELD_MAP = { calories: 'INFO_ENG', carb: 'INFO_CAR', protein: 'INFO_PRO', fat: 'INFO_FAT', sodium: 'INFO_NA',
                        image: 'ATT_FILE_NO_MAIN', tip: 'RCP_NA_TIP' };
const apiCache = new Map(); // id → 결과. 같은 항목을 다시 열면 재요청하지 않음 (새로고침하면 사라짐)

// 요리명으로 검색해 { ok, vals, seq, count, at } 또는 { ok:false, reason, at } 반환. 실패해도 throw하지 않음
async function fetchApi(p, { force = false } = {}) {
  if (!force && apiCache.has(p.id)) return apiCache.get(p.id);
  // 실시간 연동으로 저장해 둔 응답(LocalStorage ft_api_responses)이 있으면 API를 다시 부르지 않고 저장본에서 가져옴
  const saved = !force && store.get('api_responses', []).find(r => r.recipeId === p.id && r.status === 'success' && r.vals);
  if (saved) { const r0 = { ok: true, vals: saved.vals, seq: saved.seq, count: saved.count, raw: saved.raw, at: new Date(saved.requestedAt), fromLocal: true }; apiCache.set(p.id, r0); return r0; }
  let result;
  if (typeof API_KEY === 'undefined' || !API_KEY || API_KEY.startsWith('YOUR_')) {
    result = { ok: false, reason: '인증키 없음 (js/config.js)' };
  } else {
    const url = `${API_BASE}/${API_KEY}/${API_SERVICE}/json/1/5/RCP_NM=${encodeURIComponent(p.name)}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json())[API_SERVICE] || {};
      const code = body.RESULT?.CODE || '';
      if (code.startsWith('ERROR')) throw new Error(`${code} ${body.RESULT?.MSG || ''}`.trim());
      const rows = body.row || [];
      const row = rows.find(r => String(r.RCP_SEQ) === String(p.id) && (r.RCP_NM || '').trim() === p.name) || null; // 부분 일치 결과 중 이름이 정확히 같은 건만
      if (!row) {
        result = { ok: false, reason: rows.length ? `"${p.name}"과 이름이 정확히 같은 레시피 없음 (유사 ${rows.length}건)` : `결과 없음 (${code || 'row 없음'})` };
      } else {
        const vals = {};
        Object.entries(API_FIELD_MAP).forEach(([k, src]) => {
          const v = String(row[src] ?? '').trim();
          if (v === '') { vals[k] = null; return; }
          vals[k] = (k === 'image' || k === 'tip') ? v : (!Number.isFinite(Number(v)) ? null : Number(v));
        });
        result = { ok: true, vals, seq: row.RCP_SEQ, count: rows.length, raw: row };
      }
    } catch (e) {
      result = { ok: false, reason: e.name === 'AbortError' ? `${API_TIMEOUT / 1000}초 타임아웃`
               : e instanceof TypeError ? '네트워크 오류 또는 CORS 차단 (브라우저 직접 호출 불가)' : e.message };
    } finally { clearTimeout(timer); }
  }
  result.at = new Date();
  apiCache.set(p.id, result);
  recordApiResponse(p, result);
  if (!result.ok) console.warn('[API 대체]', p.id, p.name, '—', result.reason);
  else console.log('[API]', p.id, p.name, '→ RCP_SEQ', result.seq, result.vals);
  return result;
}

// ---------- 스와이프 (포인터 이벤트: 터치·마우스 공통) ----------
function attachSwipe(el, { left, right, threshold = 50 }) {
  let x0 = null, y0 = null, moved = false;
  el.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; moved = false; });
  el.addEventListener('pointermove', e => { if (x0 !== null && Math.abs(e.clientX - x0) > 8) moved = true; });
  const end = e => {
    if (x0 === null) return;
    const dx = e.clientX - x0, dy = e.clientY - y0; x0 = y0 = null;
    if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.2) return; // 세로 스크롤과 구분
    (dx < 0 ? left : right)?.();
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', () => { x0 = y0 = null; });
  el.addEventListener('click', e => { if (moved) e.stopPropagation(); }, true); // 스와이프 뒤 클릭 오작동 방지
}

// ---------- 상세 화면 ----------
let detailId = null;
// 상세에서 좌우 스와이프 → 마지막으로 본 목록/검색 결과 순서대로 이전·다음 레시피
function detailStep(d) {
  const i = navIds.indexOf(detailId); if (i < 0) return;
  const j = i + d; if (j < 0 || j >= navIds.length) return;
  const sec = $('#detail'); sec.classList.add('swiping'); sec.style.transform = `translateX(${d < 0 ? 12 : -12}px)`;
  setTimeout(() => { sec.style.transform = ''; sec.classList.remove('swiping'); }, 200);
  openDetail(navIds[j]); window.scrollTo(0, 0);
}
function syncDetailNav() {
  const i = navIds.indexOf(detailId), n = navIds.length;
  $('#d-pos').textContent = ''; $('#d-pos').hidden = true; // 데이터 건수(1 / 76) 표시 안 함 — 좌우 화살표로 넘김
  $('#d-prev').disabled = !(i > 0); $('#d-next').disabled = !(i >= 0 && i < n - 1);
}
$('#d-prev').addEventListener('click', () => detailStep(-1));
$('#d-next').addEventListener('click', () => detailStep(1));
attachSwipe($('#detail'), { left: () => detailStep(1), right: () => detailStep(-1) }); // 응답이 늦게 와도 다른 레시피 화면에 덮어쓰지 않도록

function renderDetailTitle(p) {
  // 원본 레시피·내 레시피 모두 같은 자리: 제목 오른쪽 아이콘(즐겨찾기 · 내 레시피면 삭제), 하단은 「조리하기」 하나
  $('#d-title').innerHTML = `<span>${esc(p.name)}${lvlTag(p)} ${originChip(p)}</span><span class="d-icons"><button class="fav-star${isFav(p.id) ? ' on' : ''}" id="d-fav" type="button" aria-label="즐겨찾기">${uiIcon('star', isFav(p.id))}</button>${canDelRecipe(p) ? `<button class="fav-star d-del" id="d-del" type="button" aria-label="내 레시피 삭제" title="내 레시피 삭제">${uiIcon('trash')}</button>` : ''}</span>`;
  if ($('#d-fav')) syncDetailActions(p);
}
function openDetail(id) {
  const p = recipes.find(r => r.id === id);
  if (!p) { listNotice = '찾는 레시피가 없어요. 삭제됐거나 아직 불러오는 중이에요.'; go('list'); return false; }
  detailId = id;
  syncDetailNav();
  renderDetailTitle(p);
  $('#d-sub').innerHTML = `${p.time == null ? '<span class="na">시간 정보 없음</span>' : num(p.time, '분') + tagOf(p, 'time')} · ${info(p.method)}${tagOf(p, 'method')} · ${info(uiCategory(p.category))}${tagOf(p, 'category')}${p.level ? ` · 난이도 ${esc(p.level)}${tagOf(p, 'level')}` : ''}`;
  $('#d-author').innerHTML = `${authorLine(p)}${tagOf(p, 'author')}${p.createdAt ? ` · ${new Date(p.createdAt).toLocaleDateString('ko-KR')} 등록` : ''}`;
  $('#d-src').innerHTML = `출처 ${sourceChip(p)} ${isUser(p) ? '사용자가 등록한 레시피 (검증 없음, 이 브라우저에 저장)' : p.flag === 'D' ? 'AI(Claude)로 생성한 가상 레시피 — 실제 조리법·영양 정보가 아님' : isTeam(p) ? '팀이 직접 작성한 시연용 레시피' : '식품의약품안전처 조리식품 레시피 DB'} · ${metaSummary(p)}`;
  syncDetailActions(p);
  window.inventoryUI?.detail(p);
  renderReal(p);
  $('#d-ing').innerHTML = `${info(p.ingredientsText)}${tagOf(p, 'ingredientsText')}`;
  renderIngredients(p);
  $('#d-steps').innerHTML = p.steps.length
    ? p.steps.map(s => `<li>${esc(s.text)}${s.image ? `<div class="img has-img step-img"><img src="${esc(imgUrl(s.image))}" alt="" loading="lazy" onerror="this.parentNode.remove()"></div>` : ''}</li>`).join('') + `<li class="src-line">${tagOf(p, 'steps')}</li>`
    : '<li class="mu">조리 순서 정보 없음</li>';
  // 저장 JSON 값으로 먼저 다 그린 뒤, API 항목이면 응답이 오면 해당 필드만 갈아끼움 (화면이 비는 구간 없음)
  renderDetailApiFields(p, null);
  if (apiTarget(p)) {
    $('#d-api').innerHTML = `식약처 레시피 DB에 "${esc(p.name)}" API 요청 중… (응답 전에는 JSON 원본 표시)`;
    fetchApi(p).then(r => { if (detailId === id) { renderDetailApiFields(p, r); if (r.ok) renderDetailTitle(p); } });
  } else {
    $('#d-api').textContent = isUser(p) ? 'API 미연동 (사용자 등록 레시피 — 영양 정보는 입력받지 않음)' : 'API 미연동 (저장 JSON 항목)';
  }
}

const LV = ['쉬움', '보통', '어려움'];
function realStats(id) {
  const ps = posts.filter(x => x.recipeId === id);
  const lv = ps.filter(x => LV.includes(x.actualLevel)).map(x => LV.indexOf(x.actualLevel));
  const tm = ps.filter(x => Number(x.actualTime) > 0).map(x => Number(x.actualTime));
  return { n: ps.length, lvN: lv.length, lv: lv.length ? LV[Math.round(lv.reduce((a, b) => a + b, 0) / lv.length)] : null,
           tmN: tm.length, tm: tm.length ? Math.round(tm.reduce((a, b) => a + b, 0) / tm.length) : null };
}
function renderReal(p) {
  const st = realStats(p.id), box = $('#d-real');
  const parts = [st.tm ? `평균 ${st.tm}분` : '', st.lv ? `난이도 ${st.lv}` : ''].filter(Boolean);
  box.hidden = !parts.length;
  const hasDemo = posts.some(x => x.recipeId === p.id && x.demo);
  box.innerHTML = parts.length ? `<span class="lbl">만든 사람 ${st.n}명</span>${parts.join(' · ')}${hasDemo ? demoTag({ demo: true }) : ''}` : '';
  // 내 요리 기록 = 이 브라우저의 cooking_logs 중 로그인한 내가 '조리 완료'한 기록 (개인 데이터, 자랑 게시물과 별개)
  const me = store.get('user', null)?.id;
  const logs = me ? store.get('cooking_logs', []).filter(r => r.recipeId === p.id && r.actorId === me).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : [];
  const mine = $('#d-mine'); mine.hidden = !logs.length;
  if (logs.length) {
    mine.querySelector('summary').innerHTML = `<span class="lbl">나</span>내 요리 기록 보기 · ${logs.length}회`;
    mine.querySelector('ul').innerHTML = logs.map(r => `<li>${new Date(r.createdAt).toLocaleDateString('ko-KR')} · ${(r.uses || []).map(u => `${esc(u.name)} ${u.amount}${esc(u.unit || '')}`).join(', ') || '사용량 기록 없음'}${posts.some(x => x.cookingLogId === r.id) ? ' · 자랑함' : ''}</li>`).join('');
  }
}
// 필요한 재료: 냉장고와 비교해 '있음/없음' 표시, 없는 재료는 위에 알림 (양념은 비교에서 제외)
const SEASONING = ['소금', '설탕', '간장', '국간장', '저염간장', '진간장', '참기름', '들기름', '식용유', '올리브오일', '식물성기름', '후춧가루', '후추', '물', '고춧가루', '식초', '깨', '통깨', '참깨', '올리고당', '물엿', '맛술', '청주', '미림', '굴소스', '케첩', '마요네즈', '전분', '물전분', '밀가루', '다시마', '육수', '멸치육수', '매실청', '꿀', '버터'];
function parseIngredients(text) {
  return String(text || '').split(/[,\n]/).map(t => t.replace(/^[^:：]*[:：]/, '').trim()).filter(Boolean)
    .map(t => { const name = ((t.match(/^[가-힣A-Za-z ]+?(?=\s*[\d(]|$)/) || [t])[0].replace(/\s*(적당량|약간|조금|적량)$/, '').trim()) || t; return { text: t, name }; }); // '소금적당량' → 소금 (양념으로 분류)
}
// 레시피 재료를 냉장고와 비교한 줄 목록 (상세 「필요한 재료」와 홈 추천 정렬이 같이 씀)
function ingredientRows(p, stock = fridge()) {
  const items = parseIngredients(p.ingredientsText);
  const have = it => stock.some(s => alias(it.text).includes(alias(s.name)) || alias(s.name).includes(alias(it.name)));
  const isSeason = it => SEASONING.some(k => it.name.replace(/\s/g, '') === k || it.name.endsWith(k) && it.name.length <= k.length + 2);
  return items.map(it => ({ ...it, season: isSeason(it), ok: have(it) }));
}
const missingOf = (p, stock) => ingredientRows(p, stock).filter(r => !r.season && !r.ok); // 없는 재료 (양념 제외)
function renderIngredients(p) {
  const stock = fridge(), rows = ingredientRows(p, stock);
  const missing = rows.filter(r => !r.season && !r.ok);
  const tagOfRow = r => !stock.length ? '' : r.season ? '<em>양념</em>' : r.ok ? '<em>있음</em>' : '<em>없음</em>'; // 냉장고가 비어 있으면 표시 안 함
  $('#d-ing-list').innerHTML = rows.length ? rows.map(r => `<li class="${!stock.length ? '' : r.season ? 'season' : r.ok ? 'have' : 'miss'}"><span>${esc(r.text)}</span>${tagOfRow(r)}</li>`).join('')
    + `<li class="src-line">${tagOf(p, 'ingredientsText')}</li>` : `<li>${NA}</li>`;
  const alert = $('#ing-alert');
  alert.hidden = !rows.length || (!missing.length && stock.length > 0);
  alert.innerHTML = !stock.length ? `냉장고에 등록된 재료가 없어요. <button class="link-btn" type="button" data-open-fridge>재료 등록</button>`
    : missing.length ? `<b>없는 재료 ${missing.length}개</b> · ${missing.map(r => esc(r.name)).join(', ')}` : '';
}
function syncDetailActions(p) {
  const fav = $('#d-fav');
  fav.innerHTML = uiIcon('star', isFav(p.id));
  fav.setAttribute('aria-pressed', String(isFav(p.id)));
  fav.setAttribute('aria-label', isFav(p.id) ? '즐겨찾기 해제' : '즐겨찾기 추가');
  fav.classList.toggle('on', isFav(p.id));

}
document.addEventListener('click', e => { if (e.target.closest('#d-fav')) { const p = recipes.find(r => r.id === detailId); if (p) { toggleFav(p.id); syncDetailActions(p); } } });
document.addEventListener('click', e => { if (e.target.closest('#d-del') && detailId) { deleteUserRecipe(detailId); go('my'); } });

// 영양 정보·사진·조리 팁 영역 렌더링. r = null(아직 응답 전 또는 JSON 항목) / fetchApi 결과
function renderDetailApiFields(p, r) {
  const isApi = apiTarget(p);
  const got = r && r.ok;
  const val = f => got && r.vals[f] != null ? r.vals[f] : p[f];
  const tag = f => got && r.vals[f] != null ? typeTag('api') : tagOf(p, f) + (isApi && r ? '<span class="type-tag">JSON 원본 유지</span>' : '');
  const show = (f, unit) => num(val(f), unit);
  // 영양 정보: API 항목은 응답 전·실패여도 박스를 숨기지 않고 '정보 없음 [대체]'로 표시
  // 사용자 등록(U) 레시피는 영양 정보를 입력받지 않으므로 숨기지 않고 '정보 없음'으로 보여줌 (태그 없음)
  const hasNut = isApi || isUser(p) || ['calories', 'carb', 'protein', 'fat', 'sodium'].some(f => p[f] !== null);
  $('#d-nut-box').hidden = !hasNut;
  if (hasNut) $('#d-nut').innerHTML = [['열량', 'calories', ' kcal'], ['탄수화물', 'carb', ' g'], ['단백질', 'protein', ' g'],
    ['지방', 'fat', ' g'], ['나트륨', 'sodium', ' mg']]
    .map(([k, f, u]) => `<span>${k}</span><span>${show(f, u)}${tag(f)}</span>`).join('')
    + `<span>중량</span><span>${num(p.weight, ' g')}${tagOf(p, 'weight')}</span>`;
  // 사진
  const image = val('image');
  $('#d-image-source').innerHTML = `사진 출처: ${image ? tag('image') : '사진 정보 없음 · 대체 일러스트'}`;
  $('#d-img').outerHTML = imgBox({ image, name: p.name, id: p.id }, 'sq-img', isApi && !r ? '사진 요청 중…' : '요리 사진 (1:1)')
    .replace('class="img', 'id="d-img" class="img');
  // 조리 팁
  const tip = val('tip');
  $('#d-tip-box').hidden = !isApi && !tip;
  $('#d-tip').innerHTML = tip ? `${esc(tip)}${tag('tip')}` : `정보 없음${tag('tip')}`;
  renderApiFail(p, isApi ? r : null);
  if (isApi && r) {
    const at = r.at.toLocaleTimeString('ko-KR');
    $('#d-api').innerHTML = got
      ? `식약처 레시피 DB · ${r.fromLocal ? `실시간 연동 저장본(${r.at.toLocaleString('ko-KR')})에서 가져옴` : `요청 ${at}`} · "${esc(p.name)}" 검색 ${r.count}건 중 원본 ID·이름이 같은 1건 사용 (RCP_SEQ ${esc(r.seq)}) ${typeTag('api')}`
      : `식약처 레시피 DB · 요청 ${at} · ${esc(r.reason)} → API 응답 실패 · 저장 JSON 원본 유지 ${typeTag('real')}`;
  }
}

// 식약처 API 연결 실패 화면: 상세 위쪽에 안내 + 다시 시도. 화면은 저장 JSON 원본으로 그대로 보여 줌
function apiFailText(reason = '') {
  if (reason.includes('타임아웃')) return '식약처 서버 응답이 너무 늦어요';
  if (reason.includes('네트워크') || reason.includes('CORS')) return '식약처 서버에 연결하지 못했어요';
  if (reason.includes('인증키')) return 'API 인증키가 설정되지 않았어요';
  if (reason.includes('정확히 같은') || reason.includes('결과 없음')) return '식약처 DB에서 같은 레시피를 찾지 못했어요';
  if (reason.startsWith('HTTP') || reason.startsWith('ERROR')) return '식약처 API가 오류를 보냈어요';
  return '식약처 API에 연결하지 못했어요';
}
function renderApiFail(p, r) {
  const box = $('#d-api-fail'); if (!box) return;
  if (!r || r.ok) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = `<div><b>${apiFailText(r.reason)}</b><p class="mu" title="${esc(r.reason || '원인 모름')}">저장된 레시피(JSON 원본)로 보여 드려요.</p></div>
    <button class="btn sm" type="button" data-api-retry="${p.id}">다시 시도</button>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-api-retry]'); if (!b) return;
  const p = recipes.find(x => x.id === Number(b.dataset.apiRetry)); if (!p) return;
  apiCache.delete(p.id); b.disabled = true; b.textContent = '다시 연결 중…';
  fetchApi(p, { force: true }).then(r => { if (detailId === p.id) { renderDetailApiFields(p, r); if (r.ok) renderDetailTitle(p); } });
});

// =====================================================================
// 게시물 (사용자 데이터 U): posts_user.json + localStorage. 레시피와 같은 규칙 — flag U, meta.source "user"
// =====================================================================
const recipeOf = post => recipes.find(r => r.id === post.recipeId);
// 1. 털이 인증 표시: 사진·후기는 U, 활용한 재료는 냉장고 × 레시피 비교로 만든 '계산' 값
const usedOf = p => p.used || [];
const rescuedOf = p => usedOf(p).filter(x => x.urgent).length;
function usedLine(p) {
  const u = usedOf(p);
  return u.length ? `<p class="used-line">${uiIcon('fridge')} 활용한 재료: <b>${u.map(x => esc(x.name)).join(' · ')}</b>${typeTag('calc')}</p>`
    + (p.actualLevel || p.actualTime ? `<p class="mu">실제 ${p.actualLevel ? esc(p.actualLevel) : ''}${p.actualLevel && p.actualTime ? ' · ' : ''}${p.actualTime ? `${p.actualTime}분` : ''}${typeTag('meas')}</p>` : '')
    : `<p class="used-line mu">${uiIcon('fridge')} 활용한 재료 기록 없음</p>`;
}
const demoBase = (id, k) => posts.find(p => p.id === id && p.demo)?.[k] || 0; // 가상 게시물의 기본 좋아요·투표 수
// 좋아요는 삭제(피드백 반영) — 랭킹·인기는 투표(votes)로 통일
const postVotes = id => (cloud ? cloud.votes[id] || 0 : 0) + (cloudWrite() ? 0 : store.get('pvotes', {})[id] || 0) + demoBase(id, 'votes');
const postVotedByMe = id => cloudWrite() ? cloud.voted.has(id) : store.get('pvoted', []).includes(id);
function togglePostVote(id) {
  if (cloudWrite()) return cloudReact('votes', id);
  const votes = store.get('pvotes', {}), voted = new Set(store.get('pvoted', []));
  if (voted.has(id)) { voted.delete(id); votes[id] = Math.max(0, (votes[id] || 0) - 1); } else { voted.add(id); votes[id] = (votes[id] || 0) + 1; }
  store.set('pvotes', votes); store.set('pvoted', [...voted]);
}
const isMyPost = post => { const u = store.get('user', null); return !!u && post.authorId === u.id; };
const canDelPost = post => !!post && !post.demo && isMyPost(post); // 가상 게시물은 삭제하지 않음
const lvlTag = r => r && r.level ? `<span class="lvl">${esc(r.level)}</span>` : '';
const ago = iso => {
  const d = (Date.now() - new Date(iso)) / 60000;
  return d < 60 ? `${Math.max(1, Math.round(d))}분 전` : d < 1440 ? `${Math.round(d / 60)}시간 전` : `${Math.round(d / 1440)}일 전`;
};
function postImg(post, cls, label) { return imgBox({ image: post.image, name: post.recipeName, id: post.recipeId, category: recipeOf(post)?.category }, cls, label); }
// 게시물 카드가 '내 냉장고로 만들 수 있는' 글인지: 연결 레시피의 재료에 보유 재료가 들어 있는지
const postMakeable = post => { const r = recipeOf(post); return r ? matchCount(r, myIngredients()) : 0; };
const postBadge = post => { const r = recipeOf(post), hit = postMakeable(post), total = myIngredients().length;
  return !r ? '<span class="chip gr">레시피 삭제됨</span>' : hit && hit === total ? '<span class="bg a">내 냉장고로 바로 가능</span>' : hit ? `<span class="bg">내 재료 ${hit}종 포함</span>` : '<span class="chip gr">내 재료 없음</span>'; };

// ---------- 홈: 추천 재료 칩 · 인기 게시물 · 이번 주 많이 활용한 레시피 ----------
function renderSuggest() {} // 홈에 추천 재료 칩을 띄우지 않음
function renderHome() {
  renderSuggest(); renderHomeReco(); homeCount();
  syncTopLogin(store.get('user', null));
  const top = [...posts].sort((a, b) => postVotes(b.id) - postVotes(a.id) || b.createdAt.localeCompare(a.createdAt)).slice(0, 3); // 대표 3개
  $('#pop-track').innerHTML = top.length ? top.map((p, i) => { const r = recipeOf(p); return `<article class="pop" data-go="post" data-post="${p.id}">
      <div class="img pop-img ${p.image ? 'has-img' : 'no-img'}"><span class="rank">${i + 1}</span>${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.recipeName)} 사진">` : pic('t' + String(thumbOf({ id: p.recipeId, name: p.recipeName, category: recipeOf(p)?.category }) + 1).padStart(2, '0'))}</div>
      <div class="pop-body"><b>${esc(p.recipeName)}</b> ${p.demo ? demoTag(p) : '<span class="flag flag-U">U</span>'}<p class="mu">@${esc(p.author)}${r ? ` · ${esc(uiCategory(r.category || ''))}` : ''}</p><p class="likes">${uiIcon('trophy')} 투표 ${postVotes(p.id)}표</p></div></article>`; }).join('')
    : miniEmpty('아직 올라온 자랑이 없어요');
  $('#pop-track').scrollLeft = 0;
}

// 홈 인기 요리 자랑 가로 스크롤: 터치는 기본 스크롤, PC는 세로 휠 → 가로 이동 + 마우스로 끌기
['#home-pop', '#home-reco-wrap'].forEach(function (sel) {
  const el = $(sel); if (!el) return;
  el.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) {
    const max = el.scrollWidth - el.clientWidth, next = el.scrollLeft + e.deltaY;
    if ((e.deltaY < 0 && el.scrollLeft > 0) || (e.deltaY > 0 && el.scrollLeft < max)) { e.preventDefault(); el.scrollBy({ left: e.deltaY, behavior: 'smooth' }); } } }, { passive: false });
  let x0 = null, s0 = 0, moved = false;
  el.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; x0 = e.clientX; s0 = el.scrollLeft; moved = false; el.classList.add('dragging'); });
  addEventListener('pointermove', e => { if (x0 === null) return; const dx = e.clientX - x0; if (Math.abs(dx) > 5) moved = true; el.scrollLeft = s0 - dx; });
  addEventListener('pointerup', () => { if (x0 === null) return; x0 = null; el.classList.remove('dragging');
    const card = el.querySelector('.pop'); if (card) { const w = card.offsetWidth + 12; el.scrollTo({ left: Math.round(el.scrollLeft / w) * w, behavior: 'smooth' }); } });
  el.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true); // 끈 뒤 클릭으로 게시물이 열리지 않게
});

// ---------- 피드 ----------
let feedMineOnly = false, feedSortPop = false;
// 요리 자랑 카드: 요리 피드 · 마이페이지 「내 자랑」이 같은 카드·같은 아이콘(투표 트로피 · 점수 · 레시피 책 · 삭제)
// 날짜: 피드는 '3시간 전', 내 자랑은 올린 날짜(11. 30.)까지 같이
function postCard(p, { mine = false } = {}) {
  const pts = postPoints(p), voted = postVotedByMe(p.id), d = new Date(p.createdAt);
  const when = mine ? `${d.toLocaleDateString('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric' })} · ${ago(p.createdAt)}` : ago(p.createdAt);
  return `<div class="card fcard" data-go="post" data-post="${p.id}">
      ${postImg(p, '', '요리 사진')}
      <div>
        <b>${esc(p.recipeName)}</b> ${p.demo ? demoTag(p) : '<span class="flag flag-U">U</span>'}
        <p class="mu">@${esc(p.author)} · <time datetime="${esc(p.createdAt)}">${when}</time></p>
        <p class="fcard-text">${p.text ? esc(p.text) : '<span class="na">후기 없음</span>'}</p>
        ${usedOf(p).length ? `<span class="bg">재료 ${usedOf(p).length}종 활용</span>` : ''}
        <div class="fcard-act">
          <button class="vote${voted ? ' on' : ''}${isMyPost(p) ? ' mine' : ''}" type="button" data-pvote="${p.id}" aria-label="${isMyPost(p) ? '내 자랑 (투표 불가)' : '랭킹 투표'}" aria-pressed="${voted}"${isMyPost(p) ? ' aria-disabled="true" title="내 자랑에는 투표할 수 없어요"' : ''}>${uiIcon('trophy', voted)}<span>${postVotes(p.id)}</span></button>
          ${scoreTip(pts.total, pts.v, pts.u, 'fcard-pts')}
          ${recipes.some(r => r.id === p.recipeId) ? `<button class="more" type="button" data-go="detail" data-id="${p.recipeId}" aria-label="레시피 보기" title="레시피 보기">${uiIcon('book')}</button>` : ''}
          ${canDelPost(p) ? `<button class="more" type="button" data-pdel="${p.id}" aria-label="삭제">${uiIcon('trash')}</button>` : ''}
        </div>
      </div></div>`;
}
function renderFeed() {
  const u = store.get('user', null);
  const raw = $('#post-q').value.trim();
  let list = postHits(raw);

  list.sort((a, b) => feedSortPop ? (postVotes(b.id) - postVotes(a.id) || b.createdAt.localeCompare(a.createdAt)) : b.createdAt.localeCompare(a.createdAt));
  $('#feed-sort').innerHTML = `<span class="flabel">정렬</span>` + [['new', '최신순'], ['pop', '인기순']].map(([v, l]) =>
    `<button class="chip${(v === 'pop') === feedSortPop ? ' on' : ''}" type="button" data-fsort="${v}" aria-pressed="${(v === 'pop') === feedSortPop}">${l}</button>`).join('');
  $('#feed-count').textContent = list.length ? (raw ? `"${raw}" 검색 결과 ${list.length}건` : `요리 자랑 ${list.length}건`) : '';
  // 레시피 탭과 같은 카드: 왼쪽 썸네일 + 오른쪽 정보. 카드를 누르면 게시물 상세, 하트 = 좋아요, 트로피 = 랭킹 투표
  $('#feed-list').innerHTML = list.length ? list.map(p => postCard(p)).join('')
    : emptyState({
        title: raw ? `"${esc(raw)}"에 맞는 자랑이 없어요` : '아직 올라온 자랑이 없어요',
        hint: raw ? '요리 이름, 닉네임, 재료로 찾을 수 있어요.' : '레시피에서 조리 완료 후 "요리 자랑하기"로 첫 자랑을 올려 보세요.',
        actions: raw ? [{ label: '검색어 지우기', id: 'post-q-clear', dark: true }] : [{ label: '레시피 보기', go: 'list', dark: true }],
      }).replace(/<\/div>$/, raw ? suggestChips('post-q', topPostedDishes()) + '</div>' : '</div>');
}
$('#feed-sort').addEventListener('click', e => { const b = e.target.closest('[data-fsort]'); if (!b) return; feedSortPop = b.dataset.fsort === 'pop'; renderFeed(); });
document.addEventListener('click', e => {
  if (e.target.closest('#post-q-clear')) { $('#post-q').value = ''; renderFeed(); }
  if (e.target.closest('#feed-off')) { feedMineOnly = false; renderFeed(); }
  const vb = e.target.closest('[data-pvote]');
  if (vb) { // v0.9.72: 투표는 로그인 후에만, 내 자랑에는 투표 불가 (랭킹 점수에 들어가므로)
    const vp = posts.find(x => x.id === Number(vb.dataset.pvote));
    if (!loggedIn()) { afterLogin = { to: curScreen }; go('login'); authMsg('랭킹 투표를 하려면 로그인해 주세요', false); return; }
    if (vp && isMyPost(vp)) { vb.classList.add('shake'); vb.title = '내 자랑에는 투표할 수 없어요'; setTimeout(() => vb.classList.remove('shake'), 400); return; }
    togglePostVote(Number(vb.dataset.pvote)); renderFeed(); if ($('#my').classList.contains('on')) renderMy(); const nb = $(`[data-pvote="${vb.dataset.pvote}"]`); if (nb) nb.classList.add('heart-pop'); if ($('#post').classList.contains('on')) openPost(postId); }
  const d = e.target.closest('[data-pdel]');
  if (d) { deletePost(Number(d.dataset.pdel)); renderFeed(); renderHome(); }
});
function deletePost(id) {
  const target = posts.find(p => p.id === id) || {};
  if (!canDelPost(target)) return; // 가상 게시물·남의 글은 삭제하지 않음
  if (cloudWrite() && !target.local) { window.fb.deletePost(id).catch(err => { console.warn('[Firestore 삭제 실패]', err.code || err.message); cloudSync(); }); posts = posts.filter(p => p.id !== id); return; }
  store.set('deleted_post_ids', [...new Set([...store.get('deleted_post_ids', []), id])]);
  if (!store.get('deleted_post_ids', []).includes(id)) return;
  store.set('posts', store.get('posts', []).filter(p => p.id !== id));
  posts = posts.filter(p => p.id !== id);
}

// ---------- 게시물 검색 (피드 탭 · 검색 화면 게시물 탭 공용) ----------
let postSortPop = false;
function postHits(raw) {
  const q = norm(alias(raw));
  return posts.filter(p => !q || norm(p.recipeName).includes(q) || norm(p.author).includes(q) || norm(alias(recipeOf(p)?.ingredientsText)).includes(q) || norm(p.text).includes(q));
}
function searchPosts() { renderFeed(); } // 피드 상단 검색창이 목록을 바로 거름
$('#post-q').addEventListener('input', renderFeed);
// ---------- 게시물 상세 ----------
let postId = null;
function openPost(id) {
  const p = posts.find(x => x.id === id); if (!p) return;
  postId = id;
  const r = recipeOf(p);
  $('#p-img').outerHTML = postImg(p, 'sq-img', '요리 사진 (1:1)').replace('class="img', 'id="p-img" class="img');
  $('#p-author').innerHTML = `@${esc(p.author)} ${p.demo ? demoTag(p) : '<span class="flag flag-U">U</span>'}`;
  $('#p-sub').textContent = `${ago(p.createdAt)}${r ? ` · ${uiCategory(r.category || '')}` : ''}`;
  $('#p-title').textContent = p.recipeName;
  $('#p-text').innerHTML = p.text ? esc(p.text) : '<span class="na">후기 없음</span>';
  $('#p-ing').innerHTML = r ? `${info(r.ingredientsText)}` : '<span class="na">연결된 레시피가 삭제됨</span>';
  const pts = postPoints(p);
  // 털이 인증: 항목 이름(왼쪽) · 값(오른쪽) 같은 크기로 정렬. 기록이 없으면 박스를 숨김. 점수 계산식은 랭킹 '점수 기준'에서만 안내
  const u = usedOf(p), rows = [];
  $('#p-ing-box').hidden = !u.length;
  $('#p-ing-box').innerHTML = u.length ? `<b class="box-title">활용한 재료 ${u.length}종</b><ul class="p-ing-list">${u.map(x => `<li><span class="chip ing${x.urgent ? ' urgent' : ''}">${esc(x.name)}</span>${x.amount != null ? `<span class="mu">${x.amount}${esc(x.unit || '')}</span>` : ''}</li>`).join('')}</ul><p class="mu">조리 완료 기록에서 가져왔어요 ${typeTag('calc')}</p>` : '';
  if (p.actualLevel || p.actualTime) rows.push(['실제로 해 보니', `${[p.actualLevel ? esc(p.actualLevel) : '', p.actualTime ? `${p.actualTime}분` : ''].filter(Boolean).join(' · ')}${typeTag('user')}`]);
  $('#p-used').hidden = !rows.length;
  $('#p-used').innerHTML = `<b class="box-title">조리 기록</b><dl class="kv">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  renderNext(p);
  $('#p-vote').innerHTML = `${uiIcon('trophy', postVotedByMe(id))}랭킹 투표 ${postVotes(id)}표`; $('#p-vote').setAttribute('aria-label', `랭킹 투표 ${postVotes(id)}표`);
  $('#p-vote').setAttribute('aria-pressed', String(postVotedByMe(id))); $('#p-vote').classList.toggle('on-vote', postVotedByMe(id));
  $('#p-del').hidden = !canDelPost(p);
  $('#p-recipe').hidden = !r;
}
$('#p-vote').addEventListener('click', () => { togglePostVote(postId); openPost(postId); $('#p-vote').classList.add('heart-pop'); });
$('#p-del').addEventListener('click', () => { deletePost(postId); go('feed'); });
$('#p-recipe').addEventListener('click', () => { const p = posts.find(x => x.id === postId); if (p && recipeOf(p)) { openDetail(p.recipeId); go('detail'); } });

// 3. 남은 재료 이어 쓰기: 내 요리를 올린 직후, 냉장고에 남은 재료로 바로 만들 수 있는 레시피 (임박 재료 우선)
function renderNext(p) {
  const box = $('#p-next');
  if (!isMyPost(p)) { box.hidden = true; return; }
  const left = [...fridge()].sort((a, b) => (dday(a.exp) ?? 999) - (dday(b.exp) ?? 999));
  box.hidden = false;
  if (!left.length) { box.innerHTML = `<div class="real-h"><b>냉장고가 비었어요</b></div><p class="mu">남은 재료가 없어요. 장 본 재료를 넣으면 다음 요리를 추천해 드려요.</p><button class="btn" data-go="my" id="p-next-fr">냉장고 재료 등록</button>`; return; }
  const mine = left.map(it => it.name);
  const recs = recipes.filter(x => x.id !== p.recipeId).map(x => ({ p: x, hit: matchCount(x, mine), urgent: fridgeHits(x).filter(isUrgent).length }))
    .filter(x => x.hit > 0).sort((a, b) => b.urgent - a.urgent || b.hit - a.hit || (b.p.flag !== 'D') - (a.p.flag !== 'D')).slice(0, 3);
  box.innerHTML = `<div class="real-h"><b>남은 재료 이어 쓰기</b>${typeTag('calc')}</div>
    <p class="left-line">${left.slice(0, 6).map(it => `<span class="chip ing${isUrgent(it) ? ' urgent' : ''}">${esc(it.name)}${it.qty ? ` ${esc(it.qty)}` : ''}${dTag(it)}</span>`).join(' ')} 남았어요</p>
    ${recs.length ? `<p class="mu" style="margin-top:6px">다음 끼니에 활용할 레시피</p>` + withThumbs(recs).map(({ p: x, hit, urgent, t }) => miniCard(x, `<span class="bg">재료 ${hit}</span>`, t)).join('')
      : '<p class="mu" style="margin-top:6px">남은 재료를 포함한 레시피가 없어요. 재료를 하나 더 넣어 보세요.</p>'}`;
}
$('#p-next').addEventListener('click', e => { if (e.target.closest('#p-next-fr')) setTimeout(() => $('#my [data-tab="fr"]').click(), 0); });

// ---------- 게시물 작성 ----------
let writeRecipeId = null, writePhoto = null, writeLevel = null;
// 활용한 재료 후보 = 레시피 재료 중 내 냉장고에 있는 것 (자동 체크). '모두 사용'이면 냉장고에서 빠지고, 아니면 남은 양을 적음
const syncLevel = () => $$('#w-level .chip').forEach(c => c.classList.toggle('on', c.dataset.wl === writeLevel));
function renderWriteUsed() {
  syncLevel();
  window.inventoryUI?.renderPostCooking();
  const r = recipes.find(x => x.id === Number($('#w-recipe').value));
  $('#w-time-hint').textContent = r?.time ? `레시피 조리 시간 ${r.time}분` : '';
}
$('#w-level').addEventListener('click', e => { const c = e.target.closest('[data-wl]'); if (!c) return; writeLevel = writeLevel === c.dataset.wl ? null : c.dataset.wl; syncLevel(); });
function openWrite() {
  const u = store.get('user', null);
  if (!u) { afterLogin = { to: 'write', recipeId: writeRecipeId }; go('login'); authMsg('요리를 자랑하려면 먼저 로그인해 주세요.', false); return; }
  writePhoto=null; $('#w-photo').value=''; $('#w-text').value=''; $('#w-msg').hidden=true;
  $('#w-preview').innerHTML='사진 미리보기'; $('#w-preview').classList.remove('has-img'); $('#w-more').open = false;
  const sel = $('#w-recipe');
  sel.innerHTML = '<option value="">레시피 선택</option>' + [...recipes].sort((a, b) => a.name.localeCompare(b.name, 'ko')).map(r => `<option value="${r.id}">${esc(r.name)} (${r.flag})</option>`).join('');
  if (writeRecipeId) sel.value = String(writeRecipeId);
  $('#w-author').textContent = `작성자: ${u.nick}`;
  writeLevel = null; $('#w-time').value = '';
  renderWriteUsed(); syncWrite();
}
function syncWrite() {
  $('#w-len').textContent = $('#w-text').value.length;
  $('#w-go').disabled = !($('#w-recipe').value && writePhoto);
  $('#w-go').textContent = $('#w-go').disabled ? `요리 자랑하기 (${!$('#w-recipe').value ? '레시피' : '사진'} 필요)` : '요리 자랑하기';
}
$('#w-text').addEventListener('input', syncWrite);
$('#w-recipe').addEventListener('change', () => { renderWriteUsed(); syncWrite(); });
// 사진: 파일을 480px JPEG data URL로 줄여 저장 (localStorage 용량 보호). 서버 업로드는 없음
$('#w-photo').addEventListener('change', e => {
  const f = e.target.files[0]; writePhoto = null; syncWrite();
  if (!f) return;
  const img = new Image(); img.onload = () => {
    const max = 480, k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    writePhoto = c.toDataURL('image/jpeg', 0.7);
    $('#w-preview').innerHTML = `<img src="${writePhoto}" alt="미리보기">`; $('#w-preview').classList.add('has-img');
    URL.revokeObjectURL(img.src); syncWrite();
  };
  img.onerror = () => { $('#w-msg').hidden = false; $('#w-msg').textContent = '이미지 파일을 읽지 못했어요. JPG·PNG를 골라 주세요.'; };
  img.src = URL.createObjectURL(f);
});
$('#write-form').addEventListener('submit', async e => {
  e.preventDefault();
  if (cloudWrite() && needCloudLogin('요리를 올리')) return;
  const u = store.get('user', null); if (!u) return go('login');
  const r = recipes.find(x => x.id === Number($('#w-recipe').value));
  if (!r || !writePhoto) { $('#w-msg').hidden = false; $('#w-msg').textContent = '레시피와 사진은 필수예요.'; return; }
  const ids = [...posts.filter(p => !p.demo).map(p => p.id), ...store.get('deleted_post_ids', [])]; // 가상 게시물 id(900001~)는 제외
  // 활용한 재료: 체크된 행만. 냉장고 항목의 임박 여부를 올린 시점 기준으로 기록 (나중에 날짜가 지나도 점수 불변)
  let cookingRecord;
  try { cookingRecord = window.inventoryUI.postUsage(r.id); }
  catch (error) { $('#w-msg').hidden = false; $('#w-msg').textContent = error.message; return; }
  const used = cookingRecord.uses;
  const t = Number($('#w-time').value);
  if ($('#w-time').value && (!Number.isInteger(t) || t < 1 || t > 600)) { $('#w-msg').hidden=false; $('#w-msg').textContent='조리 시간은 1~600분의 정수로 입력해 주세요.'; return; }
  const post = { id: ids.length ? Math.max(...ids) + 1 : 1, flag: 'U', recipeId: r.id, recipeName: r.name,
    author: u.nick, authorId: u.id, text: $('#w-text').value.trim(), image: writePhoto, createdAt: new Date().toISOString(),
    cookingLogId: cookingRecord.id, used, actualLevel: writeLevel, actualTime: t > 0 ? t : null,
    meta: { source: 'user', real: [], dummy: [], api: [], user: ['recipeId', 'text', 'image', 'author', 'actualLevel', 'actualTime'], calc: ['used'],
            note: `사용자 ${u.nick} 요리 게시물 — 이 브라우저에 저장. used(활용한 재료)는 레시피 재료와 냉장고를 비교해 계산` } };
  if (cloudWrite()) { post.id = Date.now(); post.meta.note = `사용자 ${u.nick} 요리 게시물 — Firestore에 저장. used(활용한 재료)는 레시피 재료와 냉장고를 비교해 계산`; }
  Object.assign(post, normalizeStored('posts', [post])[0]);
  if (cloudWrite()) {
    const go2 = $('#w-go'); go2.disabled = true;
    try { await window.fb.addPost(post); }
    catch (err) { console.warn('[Firestore 저장 실패]', err); $('#w-msg').hidden = false; $('#w-msg').textContent = AUTH_ERR[err.code] || '서버에 올리지 못했어요. 사진 크기와 연결을 확인해 주세요.'; go2.disabled = false; return; }
  } else {
    try { store.set('posts', [...store.get('posts', []), post]); } catch {}
    if (!store.get('posts', []).some(p => p.id === post.id)) { $('#w-msg').hidden = false; $('#w-msg').textContent = '브라우저 저장 공간이 가득 찼어요. 오래된 게시물을 지우거나 작은 사진을 써 주세요.'; return; }
  }
  posts = [...posts, post];
  sheetLog('post', { id: post.id, recipeId: post.recipeId, recipeName: post.recipeName, author: post.author, text: post.text });
  writePhoto = null; writeRecipeId = null; e.target.reset(); $('#w-preview').innerHTML = '사진 미리보기'; $('#w-preview').classList.remove('has-img'); $('#w-msg').hidden = true;
  navStack.length = 0; curScreen = 'feed'; // 올린 뒤 뒤로(<)는 작성 양식·조리 화면이 아니라 요리 피드로
  openPost(post.id); go('post');
});


// =====================================================================
// 랭킹 (경진대회): 고른 달(1일 0시 ~ 말일 24시) 게시물로 점수 계산. 저장하지 않고 화면에서 셈
// v0.9.43: 임박 재료 점수 제외 — 냉장고 기한은 사용자가 마음대로 바꾸거나 지울 수 있어 점수 조작이 됨. 주간 → 월별 선택
// =====================================================================
const PT_POST = 10, PT_LIKE = 3, PT_USED = 2;
// 점수 기준표(랭킹 · 「점수 기준 보기」)는 위 상수에서 그림 → 화면 안내와 실제 계산(가상 게시물 포함 모든 게시물)이 항상 같음
function renderScoreGuide() {
  const el = $('#score-table'); if (!el) return;
  el.innerHTML = [['요리 자랑 1건 올리기', '', PT_POST], ['랭킹 투표 1표 받기', '다른 사람이 누른 투표', PT_LIKE], ['냉장고 재료 1종 활용', '자랑에 조리 완료 기록을 연결했을 때', PT_USED]]
    .map(([k, d, v]) => `<tr><td><b>${k}</b>${d ? `<span>${d}</span>` : ''}</td><td>+${v}점</td></tr>`).join('');
}
const postPoints = p => { const v = postVotes(p.id), u = usedOf(p).length, r = rescuedOf(p);
  return { v, u, r, total: PT_POST + PT_LIKE * v + PT_USED * u }; };
// 총점 툴팁: 점수를 누르거나(휴대폰) 마우스를 올리면 계산식이 뜸. n = 자랑 수(카드 한 장이면 1)
function scoreTip(total, v, u, cls = '', n = 1) {
  const f = `자랑 ${PT_POST}×${n} + 투표 ${PT_LIKE}×${v} + 재료 ${PT_USED}×${u} = 총 ${total}점`;
  return `<button type="button" class="score-tip ${cls}" data-tip="${f}" aria-label="${total}점, ${f}">${total}점</button>`;
}
document.addEventListener('click', e => {
  const t = e.target.closest('.score-tip');
  $$('.score-tip.show').forEach(x => x !== t && x.classList.remove('show'));
  if (t) { e.stopPropagation(); e.preventDefault(); t.classList.toggle('show'); }
}, true);
let rankWeek = ''; // 고른 주의 월요일 (YYYY-MM-DD). 빈 값 = 이번 주
const weekStartOf = d => { const x = new Date(d); return new Date(x.getFullYear(), x.getMonth(), x.getDate() - (x.getDay() + 6) % 7); };
const weekKey = d => ymd(weekStartOf(d));
const weekLabel = key => { const s = new Date(key + 'T00:00:00'), e = new Date(s); e.setDate(s.getDate() + 6); return `${s.getMonth() + 1}월 ${Math.ceil(s.getDate() / 7)}주차 (${fmtMD(s)}~${fmtMD(e)})`; };
function weekRange(offset = 0) { // offset 0 = 이번 주, -1 = 지난주
  const now = new Date(); const day = (now.getDay() + 6) % 7; // 월=0
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day + offset * 7);
  const end = new Date(start); end.setDate(start.getDate() + 7);
  return { start, end };
}
const inWeek = (p, w) => { const d = new Date(p.createdAt); return d >= w.start && d < w.end; }; // 홈·랭킹 공용
const fmtMD = d => `${d.getMonth() + 1}/${d.getDate()}`;
function scorePosts(list) {
  const byRecipe = Object.create(null), byChef = Object.create(null);
  list.forEach(p => {
    const pp = postPoints(p), pts = pp.total;
    const r = byRecipe[p.recipeId] ||= { id: p.recipeId, name: p.recipeName, posts: 0, likes: 0, used: 0, rescued: 0, pts: 0 };
    r.posts++; r.likes += pp.v; r.used += pp.u; r.rescued += pp.r; r.pts += pts;
    const c = byChef[p.authorId] ||= { id: p.authorId, demo: !!p.demo, nick: p.author, posts: 0, likes: 0, used: 0, rescued: 0, pts: 0, best: null };
    c.posts++; c.likes += pp.v; c.used += pp.u; c.rescued += pp.r; c.pts += pts; if (!c.best || postPoints(p).total > postPoints(c.best).total) c.best = p;
  });
  const sortF = (a, b) => b.pts - a.pts || b.likes - a.likes || b.posts - a.posts;
  const chefs = Object.values(byChef);
  return { recipes: Object.values(byRecipe).sort(sortF), chefs: [...chefs].sort(sortF),
           thieves: chefs.filter(c => c.used).sort((a, b) => b.used - a.used || b.pts - a.pts) };
}
function rankRow(i, html, pts, sub, attrs = '', cls = '', tip = '') {
  return `<div class="rank-row r${i + 1} ${cls}" ${attrs}><span class="medal">${i + 1}</span>${html}<div class="score">${tip || `<b>${pts}</b><span>${sub}</span>`}</div></div>`;
}
// 1~3위: 표 대신 시상대 카드 (가운데 1위가 가장 큼), 4위부터 목록
function podium(items) {
  return `<div class="podium">${[1, 0, 2].map(i => items[i]
    ? `<div class="pod pod${i + 1} ${items[i].cls || ''}" ${items[i].attrs}><span class="pod-medal">${i + 1}</span><span class="pod-pic">${items[i].pic}</span><b>${items[i].name}</b><span class="pod-score">${items[i].score}</span></div>`
    : `<div class="pod pod${i + 1} pod-empty" aria-hidden="true"><span class="pod-medal">${i + 1}</span><span class="pod-pic"></span><b>-</b><span class="pod-score"></span></div>`).join('')}</div>`;
}
function rankList(items, empty) {
  if (!items.length) return empty;
  return podium(items.slice(0, 3)) + items.slice(3).map((it, k) => rankRow(k + 3, it.row, 0, '', it.attrs, it.cls, it.score)).join('');
}
function renderRank() {
  renderScoreGuide();
  // 주 선택: 이번 주 + 자랑이 있었던 주 (최신순). 한 주 = 월요일 0시 ~ 일요일 자정
  const nowKey = weekKey(new Date());
  const weeks = [...new Set([nowKey, ...posts.map(p => weekKey(new Date(p.createdAt)))])].sort().reverse();
  if (!weeks.includes(rankWeek)) rankWeek = nowKey;
  $('#rank-week').innerHTML = weeks.map(k => `<option value="${k}"${k === rankWeek ? ' selected' : ''}>${k === nowKey ? '이번 주' : weekLabel(k)}</option>`).join('');
  const start = new Date(rankWeek + 'T00:00:00'), end = new Date(start); end.setDate(start.getDate() + 7);
  const isNow = rankWeek === nowKey;
  const list = posts.filter(p => { const d = new Date(p.createdAt); return d >= start && d < end; });
  const cur = scorePosts(list);
  const u = store.get('user', null);
  const leftMs = end - Date.now(), leftD = Math.floor(leftMs / 86400000), leftH = Math.floor((leftMs % 86400000) / 3600000);
  $('#rank-period').textContent = isNow ? '이번 주 랭킹' : `${start.getMonth() + 1}월 ${Math.ceil(start.getDate() / 7)}주차 랭킹`;
  $('#rank-left').textContent = `${fmtMD(start)} ~ ${fmtMD(new Date(end - 1))} · ${isNow ? `마감까지 ${leftD}일 ${leftH}시간` : '마감'}`;
  const emptyR = emptyState({ title: isNow ? '이번 주 자랑이 아직 없어요' : '이 주에는 자랑이 없어요', hint: isNow ? '첫 자랑을 올리면 바로 1위예요.' : '', actions: [] });
  const tag = c => c.demo ? demoTag(c) : '<span class="flag flag-U">U</span>';
  const ts = withThumbs(cur.recipes.map(r => ({ p: recipes.find(x => x.id === r.id) || { id: r.id, name: r.name } })));
  $('#rank-recipes').innerHTML = rankList(cur.recipes.map((r, i) => { const p = ts[i].p, t = ts[i].t;
    return { attrs: `data-go="detail" data-id="${r.id}"`, pic: imgBox(p, 'pod-img', '요리 사진', t), name: esc(r.name), score: scoreTip(r.pts, r.likes, r.used, '', r.posts),
      row: `${imgBox(p, '', '요리 사진', t)}<div class="body"><b>${esc(r.name)}</b>${lvlTag(p)} ${p.flag ? flagChip(p) : ''}<span class="mu">자랑 ${r.posts}건 · 투표 ${r.likes}표</span></div>` }; }), emptyR);
  const chefItem = (c, sub) => ({ attrs: c.best ? `data-go="post" data-post="${c.best.id}"` : '', cls: u && c.id === u.id ? 'me' : '',
    pic: '<span class="avatar pod-av" aria-hidden="true"></span>', name: `@${esc(c.nick)} ${tag(c)}`, score: scoreTip(c.pts, c.likes, c.used, '', c.posts),
    row: `<span class="avatar" aria-hidden="true"></span><div class="body"><b>@${esc(c.nick)} ${tag(c)}</b><span class="mu">${sub}</span></div>` });
  $('#rank-chefs').innerHTML = rankList(cur.chefs.map(c => chefItem(c, `자랑 ${c.posts}건 · 투표 ${c.likes}표`)), emptyR);
  $('#rank-thief').innerHTML = rankList(cur.thieves.map(c => ({ ...chefItem(c, `자랑 ${c.posts}건`), score: `<span class="pod-n">${c.used}종</span>` })),
    emptyState({ title: '아직 활용한 재료 기록이 없어요', hint: '조리 완료 기록을 연결해 자랑하면 집계돼요.', actions: [] }));
}
document.addEventListener('change', e => { if (e.target.id === 'rank-week') { rankWeek = e.target.value; renderRank(); } });
// 랭킹 상단 작은 필터 칩
document.addEventListener('click', e => {
  const c = e.target.closest('[data-rtab]'); if (!c) return;
  $$('#rank [data-rtab]').forEach(b => { b.classList.toggle('on', b === c); b.setAttribute('aria-selected', String(b === c)); });
  $$('#rank .rpane').forEach(p => p.classList.toggle('on', p.dataset.rpane === c.dataset.rtab));
});
const fromHash = () => { const h = location.hash.slice(1); return h in TAB_OF ? h : 'home'; };
let popSkipHash = false; // v0.9.76: 휴대폰 뒤로 가기(popstate) 처리 중에는 hashchange를 한 번 무시
addEventListener('hashchange', () => { if (popSkipHash) return; go(fromHash()); }); // 주소 직접 입력 대응
// v0.9.76 휴대폰·브라우저 뒤로 가기 = 앱 왼쪽 위 뒤로(<)와 같게. 전에는 기록이 한 칸뿐이라 뒤로 가면 사이트를 나가 버렸음.
// 방법: 기록에 '지킴이' 한 칸을 더 두고, 뒤로 가기가 오면 앱 안에서 한 화면 뒤로 간 다음 지킴이를 다시 넣음. 홈(첫 화면)에서는 그대로 나감.
if (typeof history.pushState === 'function') { history.replaceState({ ftBase: true }, '', location.hash || '#home'); history.pushState({ ftGuard: true }, '', location.hash || '#home'); }
addEventListener('popstate', e => {
  if (!e.state || !(e.state.ftBase || e.state.ftGuard)) return; // 주소창에 #화면 을 직접 입력한 경우 → hashchange가 처리
  popSkipHash = true; setTimeout(() => { popSkipHash = false; }, 80);
  if (curScreen === 'home' && !navStack.length) { history.back(); return; }
  const backBtn = [...document.querySelectorAll('.screen.on [data-back]')].find(b => b.offsetParent);
  if (backBtn) backBtn.click();
  else { let to = navStack.pop(); while (to && to === curScreen) to = navStack.pop(); navBack = true; go(to || 'home'); }
  if (typeof history.pushState === 'function') history.pushState({ ftGuard: true }, '', '#' + curScreen);
});
renderMine();
go(fromHash()); syncTopUrgent();
syncFind();
setAuthMode('in');
renderScoreGuide(); syncFrUnit(false);
loadData();

// 레시피 상세 하단 버튼(요리 자랑): 처음부터 띄우지 않고, 스크롤해서 「조리 순서」가 보이기 시작하면 나타남
function syncDetailBar() {
  const scr = $('#detail'), bar = scr && scr.querySelector ? scr.querySelector('.d-actions') : null, st = $('#d-steps');
  if (!bar || !st || !scr.classList.contains('on') || !st.getBoundingClientRect) return;
  bar.classList.toggle('show', st.getBoundingClientRect().top < window.innerHeight * 0.72);
}
window.addEventListener('scroll', syncDetailBar, { passive: true });
window.addEventListener('resize', syncDetailBar);

// 없는 재료 칩에 쓰는 이름 다듬기: 앞의 '재료 ', 괄호 속 분량을 떼고, 분량만 남은 조각('60g)')은 버림
function cleanIngNames(list) {
  return [...new Set((list || []).map(x => String(x).replace(/\([^)]*\)?/g, '').replace(/^(재료|주재료|부재료)\s+/, '').replace(/[)\s]+$/, '').trim())
    .filter(x => x && !/^[\d.,\/]+\s*[a-zA-Z가-힣]{0,3}$/.test(x)))];
}
// ---------- v0.9.56 고르기 상자(select)를 앱 디자인으로 ----------
// 원래 <select>는 그대로 두고(값·change 이벤트·폼 검사 그대로) 그 위에 버튼 + 목록을 얹는다. 나중에 그려지는 select도 자동 적용.
(function () {
  if (typeof MutationObserver === 'undefined' || typeof HTMLSelectElement === 'undefined') return;
  const P = HTMLSelectElement.prototype, dV = Object.getOwnPropertyDescriptor(P, 'value'), dI = Object.getOwnPropertyDescriptor(P, 'selectedIndex');
  if (!dV || !dI) return;
  let opened = null;
  const parts = w => [w.querySelector('select'), w.querySelector('.sel-btn'), w.querySelector('.sel-menu')];
  function sync(w) {
    const [s, btn] = parts(w); if (!s) return;
    const o = s.options[s.selectedIndex];
    btn.querySelector('.sel-lb').textContent = o ? o.textContent : '';
    btn.classList.toggle('empty', !o || o.value === '');
    btn.disabled = s.disabled;
  }
  function close() {
    if (!opened) return;
    const [, btn, menu] = parts(opened);
    opened.classList.remove('open', 'up'); btn.setAttribute('aria-expanded', 'false'); menu.hidden = true; opened = null;
  }
  function pick(w, i) {
    const [s] = parts(w);
    if (i < 0 || i >= s.options.length || s.options[i].disabled) return;
    if (i !== s.selectedIndex) { s.selectedIndex = i; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); }
    sync(w);
  }
  function open(w) {
    close();
    const [s, btn, menu] = parts(w);
    menu.innerHTML = [...s.options].map((o, i) => `<li role="option" data-i="${i}" aria-selected="${i === s.selectedIndex}" class="${i === s.selectedIndex ? 'on' : ''}${o.disabled ? ' dis' : ''}"><span>${esc(o.textContent)}</span>${i === s.selectedIndex ? uiIcon('check') : ''}</li>`).join('');
    menu.hidden = false; w.classList.add('open'); btn.setAttribute('aria-expanded', 'true'); opened = w;
    const r = menu.getBoundingClientRect(), tab = document.querySelector('.tabbar'), limit = tab ? tab.getBoundingClientRect().top : window.innerHeight;
    if (r.bottom > limit - 8 && btn.getBoundingClientRect().top - r.height > 60) w.classList.add('up'); // 아래 자리가 모자라면 위로 펼침
    menu.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }
  function enhance(s) {
    if (s.dataset.sel || s.multiple || !s.parentNode) return;
    s.dataset.sel = '1';
    const w = document.createElement('span');
    w.className = ['sel', ...[...s.classList].filter(c => c !== 'in')].join(' ');
    s.parentNode.insertBefore(w, s); w.appendChild(s); s.tabIndex = -1;
    const label = s.getAttribute('aria-label') || (s.id && document.querySelector(`label[for="${s.id}"]`)?.textContent.trim()) || '고르기';
    w.insertAdjacentHTML('beforeend', `<button type="button" class="sel-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(label)}"><span class="sel-lb"></span>${uiIcon('chevron-down')}</button><ul class="sel-menu" role="listbox" hidden></ul>`);
    // 코드에서 select.value = … 로 바꿔도 버튼 글자가 따라가게
    Object.defineProperty(s, 'value', { configurable: true, get() { return dV.get.call(this); }, set(v) { dV.set.call(this, v); sync(w); } });
    Object.defineProperty(s, 'selectedIndex', { configurable: true, get() { return dI.get.call(this); }, set(v) { dI.set.call(this, v); sync(w); } });
    sync(w);
  }
  document.addEventListener('click', e => {
    const li = e.target.closest('.sel-menu li');
    if (li) { const w = li.closest('.sel'); pick(w, Number(li.dataset.i)); close(); w.querySelector('.sel-btn').focus(); return; }
    const btn = e.target.closest('.sel-btn');
    if (btn) { const w = btn.closest('.sel'); if (opened === w) close(); else open(w); return; }
    close();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && opened) { const b = opened.querySelector('.sel-btn'); close(); b.focus(); return; }
    const btn = e.target.closest?.('.sel-btn'); if (!btn || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    const w = btn.closest('.sel'), [s] = parts(w);
    pick(w, s.selectedIndex + (e.key === 'ArrowDown' ? 1 : -1));
    if (opened === w) open(w);
  });
  document.addEventListener('change', e => { const w = e.target.closest?.('.sel'); if (w) sync(w); });
  document.addEventListener('reset', e => setTimeout(() => e.target.querySelectorAll('.sel').forEach(sync)));
  const scan = root => { if (root.matches?.('select')) enhance(root); root.querySelectorAll?.('select').forEach(enhance); };
  new MutationObserver(list => {
    const dirty = new Set();
    for (const m of list) {
      m.addedNodes.forEach(n => { if (n.nodeType === 1) scan(n); });
      const s = m.target.nodeType === 1 ? m.target.closest('select') : m.target.parentElement?.closest('select');
      if (s && s.dataset.sel) dirty.add(s.closest('.sel'));
    }
    dirty.forEach(w => w && sync(w));
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected'] });
  scan(document.body);
})();
