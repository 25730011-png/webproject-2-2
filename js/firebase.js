// 심화 트랙: Firebase 로그인 / 회원가입 — 아이디 + 닉네임 + 비밀번호 (이메일 받지 않음)
// - 아이디는 Firebase에 '아이디@fridge-raid.app'으로 넘김 (진짜 메일 주소 아님, 메일도 안 감)
// - 가입하면 Firestore users/{uid} = { loginId, nickname }, nicknames/{닉네임} = { uid } (닉네임 중복 방지)
// - 공개: posts(요리 자랑) · recipes(사용자 레시피) · votes(랭킹 투표) / 비공개: users/{uid}/private(냉장고 · 이력 · 조리 기록 · 식사 계획)
// - 설계 전체: pages/DATABASE.md
// - js/config.js의 FIREBASE_CONFIG가 비어 있으면 아무것도 불러오지 않고, app.js는 LocalStorage 로그인으로 동작
const V = '10.12.2';
const cfg = typeof FIREBASE_CONFIG === 'object' ? FIREBASE_CONFIG : {};

if (!cfg.apiKey) {
  console.info('[Firebase] js/config.js의 FIREBASE_CONFIG가 비어 있어 LocalStorage 로그인으로 동작해요');
} else {
  try {
    const [{ initializeApp }, A, F] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
    ]);
    const app = initializeApp(cfg);
    const auth = A.getAuth(app), db = F.getFirestore(app);
    const key = n => n.toLowerCase();
    const mail = id => `${id}@fridge-raid.app`;
    const profile = async u => {
      const snap = await F.getDoc(F.doc(db, 'users', u.uid));
      return snap.exists() ? { uid: u.uid, loginId: snap.data().loginId, nickname: snap.data().nickname } : null;
    };

    window.fb = {
      // 회원가입: 닉네임 먼저 확인 → 계정 만들기 → 닉네임·회원 정보 저장 (저장 실패하면 만든 계정 지움)
      async signUp(loginId, nickname, pw) {
        const nickRef = F.doc(db, 'nicknames', key(nickname));
        if ((await F.getDoc(nickRef)).exists()) throw { code: 'nick-taken' };
        const { user } = await A.createUserWithEmailAndPassword(auth, mail(loginId), pw);
        try {
          await F.runTransaction(db, async t => {
            if ((await t.get(nickRef)).exists()) throw { code: 'nick-taken' };
            t.set(nickRef, { uid: user.uid });
            t.set(F.doc(db, 'users', user.uid), { loginId, nickname, createdAt: Date.now() });
          });
        } catch (e) { await user.delete().catch(() => {}); throw e; }
        console.log('[Firebase] 회원가입', loginId, nickname, user.uid);
        return { uid: user.uid, loginId, nickname };
      },
      // 로그인: 아이디·비밀번호 확인 → Firestore에서 닉네임 가져오기
      async signIn(loginId, pw) {
        const { user } = await A.signInWithEmailAndPassword(auth, mail(loginId), pw);
        const p = await profile(user);
        console.log('[Firebase] 로그인', loginId, user.uid);
        return p || { uid: user.uid, loginId, nickname: loginId };
      },
      signOut: () => A.signOut(auth),
      // 새로고침 후 로그인 상태 복원용
      async current() { return auth.currentUser ? profile(auth.currentUser) : null; },

      // ----- 공유 데이터 (Firestore): 요리 자랑 · 사용자 레시피 · 좋아요 · 랭킹 투표 -----
      // 즐겨찾기·냉장고·조리 기록·식사 계획은 개인 데이터라 LocalStorage에 그대로 둠
      async loadShared() {
        const [ps, rs, vs] = await Promise.all(['posts', 'recipes', 'votes'].map(c => F.getDocs(F.collection(db, c))));
        const me = auth.currentUser?.uid;
        const tally = snap => { const count = {}, mine = new Set();
          snap.forEach(d => { const x = d.data(); count[x.postId] = (count[x.postId] || 0) + 1; if (x.uid === me) mine.add(x.postId); });
          return { count, mine }; };
        return { posts: ps.docs.map(d => d.data()), recipes: rs.docs.map(d => d.data()), votes: tally(vs) };
      },
      // undefined 값은 Firestore가 거부해서 JSON으로 한 번 정리해서 저장
      addPost: p => F.setDoc(F.doc(db, 'posts', String(p.id)), JSON.parse(JSON.stringify(p))),
      deletePost: id => F.deleteDoc(F.doc(db, 'posts', String(id))),
      addRecipe: r => F.setDoc(F.doc(db, 'recipes', String(r.id)), JSON.parse(JSON.stringify(r))),
      deleteRecipe: id => F.deleteDoc(F.doc(db, 'recipes', String(id))),
      // 로그인 기록 (Firebase는 '최종 로그인 날짜' 하나만 남겨서 따로 쌓음). 실패해도 로그인은 그대로
      logLogin: (kind, loginId, nickname) => auth.currentUser ? F.addDoc(F.collection(db, 'logins'), { uid: auth.currentUser.uid, loginId, nickname, kind, at: Date.now() }) : Promise.resolve(),
      // ----- 비공개 개인 데이터: users/{uid}/private/{키} — 본인만 읽고 씀 (냉장고 · 냉장고 이력 · 조리 기록 · 식사 계획) -----
      // 값은 JSON 문자열로 저장 (배열 안 배열·undefined 같은 Firestore 제한을 피함)
      async loadPrivate() {
        const uid = auth.currentUser?.uid; if (!uid) return null;
        const snap = await F.getDocs(F.collection(db, 'users', uid, 'private'));
        const out = {}; snap.forEach(d => { try { out[d.id] = JSON.parse(d.data().json); } catch {} }); return out;
      },
      async savePrivate(key, value) {
        const uid = auth.currentUser?.uid; if (!uid) return;
        await F.setDoc(F.doc(db, 'users', uid, 'private', key), { json: JSON.stringify(value), at: Date.now() });
      },
      // 투표: 문서 이름 = 게시물id_uid → 한 사람이 한 게시물에 한 번만 (규칙에서도 막음)
      async react(kind, postId, on) {
        const uid = auth.currentUser?.uid; if (!uid) throw { code: 'need-login' };
        const ref = F.doc(db, kind, `${postId}_${uid}`);
        if (on) await F.setDoc(ref, { postId, uid, at: Date.now() }); else await F.deleteDoc(ref);
      },
    };
    A.onAuthStateChanged(auth, () => window.dispatchEvent(new Event('fb-ready')));
  } catch (e) {
    console.warn('[Firebase] 불러오기 실패 → LocalStorage 로그인으로 동작', e.message);
    window.fb = null;
  }
}
