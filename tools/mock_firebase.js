// 통합 테스트용 가짜 Firebase (tools/test_integration.py가 js/firebase.js 대신 넣음)
// - 실제 Firebase 대신 브라우저 localStorage 'MOCKDB'에 저장 → 같은 브라우저 안에서 여러 사용자를 번갈아 테스트
// - tools/firestore.rules와 같은 권한을 흉내 냄: 본인 글만 삭제, 관리자(admin@fridge-raid.app)는 모두 삭제, 로그인 기록은 관리자만 읽기
// - 관리자 계정은 실제처럼 '콘솔에서 미리 만든 상태'로 시작 (아이디 admin, 테스트 전용 비밀번호)
const EMPTY = { posts: {}, recipes: {}, votes: {}, auth: { admin: { uid: 'fb_admin', nick: null, pw: 'admin-test-pw' } }, users: {}, private: {}, logins: [] };
const load = () => JSON.parse(localStorage.getItem('MOCKDB') || JSON.stringify(EMPTY));
const save = d => localStorage.setItem('MOCKDB', JSON.stringify(d));
let cur = JSON.parse(localStorage.getItem('MOCKCUR') || 'null');
const setCur = u => { cur = u; localStorage.setItem('MOCKCUR', JSON.stringify(u)); window.dispatchEvent(new Event('fb-ready')); };
const deny = () => { throw { code: 'permission-denied' }; };
const admin = () => !!cur && cur.loginId === 'admin';
window.fb = {
  async signUp(id, nick, pw) {
    const d = load(); if (d.auth[id]) throw { code: 'auth/email-already-in-use' };
    if (Object.values(d.users).some(u => u.nickname.toLowerCase() === nick.toLowerCase())) throw { code: 'nick-taken' };
    const uid = 'fb_' + id; d.auth[id] = { uid, nick, pw }; d.users[uid] = { loginId: id, nickname: nick, createdAt: Date.now() }; save(d);
    setCur({ uid, loginId: id, nickname: nick }); return { uid, loginId: id, nickname: nick };
  },
  async signIn(id, pw) {
    const d = load(), a = d.auth[id]; if (!a || a.pw !== pw) throw { code: 'auth/invalid-credential' };
    const p = d.users[a.uid]; const r = p ? { uid: a.uid, loginId: id, nickname: p.nickname } : { uid: a.uid, loginId: id, nickname: id };
    setCur(r); return r;
  },
  async signOut() { setCur(null); }, async current() { return cur; },
  async loadShared() {
    const d = load(); const tally = o => { const count = {}, mine = new Set(); Object.values(o).forEach(x => { count[x.postId] = (count[x.postId] || 0) + 1; if (cur && x.uid === cur.uid) mine.add(x.postId); }); return { count, mine }; };
    return { posts: Object.values(d.posts), recipes: Object.values(d.recipes), votes: tally(d.votes) };
  },
  async loadPrivate() { if (!cur) return null; const d = load(); const o = {}; Object.entries(d.private[cur.uid] || {}).forEach(([k, v]) => o[k] = JSON.parse(v.json)); return o; },
  async savePrivate(k, v) { if (!cur) return; const d = load(); (d.private[cur.uid] ||= {})[k] = { json: JSON.stringify(v) }; save(d); },
  async addPost(p) { if (!cur || p.authorId !== cur.uid || typeof p.image !== 'string') deny(); const d = load(); d.posts[p.id] = JSON.parse(JSON.stringify(p)); save(d); },
  async deletePost(id) { const d = load(); if (!cur || (d.posts[id]?.authorId !== cur.uid && !admin())) deny(); delete d.posts[id]; save(d); },
  async addRecipe(r) { if (!cur || r.authorId !== cur.uid) deny(); const d = load(); d.recipes[r.id] = JSON.parse(JSON.stringify(r)); save(d); },
  async deleteRecipe(id) { const d = load(); if (!cur || (d.recipes[id]?.authorId !== cur.uid && !admin())) deny(); delete d.recipes[id]; save(d); },
  async react(kind, postId, on) { if (!cur) throw { code: 'need-login' }; const d = load(); const k = postId + '_' + cur.uid; if (on) d[kind][k] = { postId, uid: cur.uid }; else delete d[kind][k]; save(d); },
  async logLogin(kind, loginId, nickname) { if (!cur) deny(); const d = load(); d.logins.push({ uid: cur.uid, loginId, nickname, kind, at: Date.now() }); save(d); },
  async loadLogins(n = 30) { if (!admin()) deny(); return load().logins.slice().sort((a, b) => b.at - a.at).slice(0, n); },
  async countUsers() { return Object.keys(load().users).length; },
  async deleteVotesOf(postId) { if (!admin()) deny(); const d = load(); Object.keys(d.votes).forEach(k => { if (d.votes[k].postId === postId) delete d.votes[k]; }); save(d); },
};
console.log('[mock fb] ready'); setTimeout(() => window.dispatchEvent(new Event('fb-ready')), 50);
