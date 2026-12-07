"""냉장고 털이 — 유저 플로우 점검 (플로우 그림의 화살표 하나하나를 실제 화면에서 눌러 확인)
실행: 이 폴더에서  python3 -m http.server 8793 &  →  python3 tools/test_userflow.py
결과: 항목별 PASS/FAIL + tools/test_userflow_result.json (플로우 그림: asset/userflow.png)
Firebase는 tools/mock_firebase.js(가짜 DB)로 바꿔 끼우고, 외부 사이트는 막음.
"""
import asyncio, json, struct, sys, zlib, os
from playwright.async_api import async_playwright

APP = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = 'http://localhost:8793/index.html'
MOCK = open(os.path.join(APP, 'tools', 'mock_firebase.js'), encoding='utf-8').read()
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(APP, 'tools')

def tiny_png():
    raw = b''.join(b'\x00' + b'\xd0\x80\x40' * 8 for _ in range(8))
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', 8, 8, 8, 2, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw)) + ch(b'IEND', b'')

res = []
def check(fid, name, ok, detail=''):
    res.append({'id': fid, 'name': name, 'ok': bool(ok), 'detail': str(detail)[:400]})
    print('PASS' if ok else 'FAIL', fid, name, '' if ok else f'— {detail}')

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
        await ctx.route('**/js/firebase.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
        await ctx.route('https://**', lambda r: r.abort())
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        E = pg.evaluate
        async def wait(ms=400): await pg.wait_for_timeout(ms)
        scr = lambda: E("curScreen")
        async def add_ing(name, qty):
            if await E("document.querySelector('#fr-form').hidden"): await pg.click('[data-fr-add]')
            await pg.fill('#fr-name', name); await wait(150); await pg.fill('#fr-qty', str(qty)); await pg.click('#fr-add'); await wait(700)
        async def open_recipe(js_pick):  # 레시피 목록 → 카드 눌러 상세
            rid = await E(js_pick)
            await E(f"openDetail({rid}); go('detail')"); await wait(400); return rid
        async def show_bar():  # 상세 하단 버튼은 「조리 순서」가 보일 때 나타남 → 실제로 스크롤
            await E("document.querySelector('#d-steps').scrollIntoView({block:'center'})"); await wait(500)
            return await E("document.querySelector('#detail .d-actions').classList.contains('show')")

        await pg.goto(URL); await E("localStorage.clear()"); await pg.reload(); await wait(2000)

        # ───────── A. 시작 → 홈 (로그인 전) ─────────
        steps = await E("[...document.querySelectorAll('#home-flow button')].map(b => b.innerText.replace(/\\s+/g,' ').trim() + (b.classList.contains('next') ? ' [다음]' : '') + (b.classList.contains('done') ? ' [완료]' : ''))")
        check('F01', '시작 → 홈: 로그인 전 화면, 이용 순서 4단계 표시(1단계가 다음 할 일)', await scr() == 'home' and await E("store.get('user',null)") is None and len(steps) == 4 and '[다음]' in steps[0], steps)

        # 판단: 냉장고에 재료 있음? — 아니오 → 재료 등록
        await pg.click('#home-flow button >> nth=0'); await wait(500)
        check('F02', '홈 1단계(냉장고 재료 등록) → 마이페이지 냉장고 탭 + 등록 칸 열림', await scr() == 'my' and await E("document.querySelector('#my .tabs .on').dataset.tab") == 'fr' and not await E("document.querySelector('#fr-form').hidden"))
        await add_ing('두부', 1); await add_ing('김치', 300); await add_ing('계란', 4)
        fr = await E("fridge().map(x => x.name + ' ' + x.qty)")
        check('F03', '재료 등록(로그인 없이): 두부·김치·계란 → 단위 자동, 냉장고 타일 표시', len(fr) == 3 and await E("document.querySelectorAll('#fr-list .fr-tile:not(.add)').length") == 3, fr)

        # 홈으로 → 예 분기
        await pg.click('.tabbar [data-go="home"]'); await wait(500)
        chips = await E("document.querySelectorAll('#mine [data-ing]').length"); reco = await E("document.querySelectorAll('#home-reco [data-go=\"detail\"]').length")
        steps = await E("[...document.querySelectorAll('#home-flow button')].map(b => (b.classList.contains('done') ? '완료' : b.classList.contains('next') ? '다음' : '-'))")
        check('F04', '홈으로 복귀: 재료 칩 3개 · 만들 수 있는 레시피 추천 · 1~2단계 완료/3단계가 다음', chips == 3 and reco > 0 and steps[:3] == ['완료', '완료', '다음'], f'chips={chips} reco={reco} steps={steps}')

        # 홈 → 레시피 목록 (검색)
        await pg.fill('#ing-q', '두부'); await pg.click('#ing-search'); await wait(500)
        n = await E("document.querySelectorAll('#list [data-go=\"detail\"]').length")
        check('F05', '홈 검색(두부) → 레시피 목록에 결과', await scr() == 'list' and n > 0 and await E("document.querySelector('#rec-q').value") == '두부', f'cards={n}')

        # 목록 → 상세 → 뒤로
        await E("scrollTo(0, 400)"); await wait(200)
        await pg.click('#list [data-go="detail"] >> nth=2'); await wait(500)
        on_detail = await scr() == 'detail'; title = await pg.inner_text('#d-title') if await pg.query_selector('#d-title') else await E("document.querySelector('#detail h2')?.innerText")
        await pg.click('#detail [data-back]'); await wait(500)
        check('F06', '목록 카드 → 레시피 상세 → 뒤로(<) → 목록의 보던 위치로', on_detail and await scr() == 'list' and await E("scrollY") > 200, f'detail={on_detail} title={title} scrollY={await E("scrollY")}')

        # 재료가 하나도 안 맞는 레시피 → 선택 창
        await open_recipe("(() => { const m = myIngredients(); return recipes.filter(x => !x.demo && x.flag === 'J').find(x => matchCount(x, m) === 0).id; })()")
        await show_bar(); await pg.click('#detail-cook'); await wait(400)
        sheet = not await E("document.querySelector('#cook-choice').hidden")
        await pg.click('#cc-fridge'); await wait(400)
        to_fr = await scr() == 'my' and await E("document.querySelector('#my .tabs .on').dataset.tab") == 'fr'
        check('F12', '냉장고에 그 레시피 재료가 없을 때: 선택 창(재료 등록하러 가기 / 재료 없이 바로 자랑하기) → 재료 등록 → 냉장고 탭', sheet and to_fr, f'sheet={sheet} to_fr={to_fr}')
        await open_recipe("(() => { const m = myIngredients(); return recipes.filter(x => !x.demo && x.flag === 'J').find(x => matchCount(x, m) === 0).id; })()")
        await show_bar(); await pg.click('#detail-cook'); await wait(300); await pg.click('#cc-write'); await wait(400)
        check('F13', '선택 창 「재료 없이 바로 자랑하기」(로그인 전) → 로그인 화면', await scr() == 'login', await scr())
        await pg.click('#login [data-back]'); await wait(400)  # 로그인하지 않고 뒤로 나감
        check('F13b', '로그인 화면 뒤로 가기(<) → 직전 화면(레시피 상세)으로', await scr() == 'detail', await scr())

        # 상세: 버튼은 스크롤해야 나타남
        rid = await open_recipe("(() => { const m = myIngredients(); return recipes.filter(x => !x.demo && x.flag === 'J').map(x => [matchCount(x, m), x]).sort((a, b) => b[0] - a[0])[0][1].id; })()")
        top_hidden = not await E("document.querySelector('#detail .d-actions').classList.contains('show')")
        shown = await show_bar()
        check('F07', '레시피 상세: 「조리하기」 버튼은 처음엔 숨김 → 조리 순서까지 내리면 나타남', top_hidden and shown, f'top_hidden={top_hidden} shown={shown}')

        # 상세 → 요리하기 ① 사용량 확인
        await pg.click('#detail-cook'); await wait(600)
        rows = await E("[...document.querySelectorAll('#cook-rows .cook-row')].map(r => r.innerText.replace(/\\s+/g,' ').trim() + ' = ' + (r.querySelector('.cook-amount')?.value ?? '칸 없음'))")
        widths = await E("[...new Set([...document.querySelectorAll('#cook-rows .cook-amount')].map(i => Math.round(i.getBoundingClientRect().width) + '/' + Math.round(i.getBoundingClientRect().left)))]")
        check('F08', '상세 「조리하기」 → ①사용량 확인: 냉장고 재료별 기본 사용량, 숫자 칸 위치·너비 같음', await scr() == 'cook' and len(rows) > 0 and all('= ' in r and not r.endswith('= ') for r in rows) and len(widths) == 1, f'{rows} widths={widths}')

        # ① → ② → 뒤로 → ② → ③
        before = await E("JSON.stringify(fridge().map(x => x.name + ' ' + x.qty))")
        await pg.click('#cook-go'); await wait(400)
        s2 = not await E("document.querySelector('#cook-step2').hidden") and await E("document.querySelectorAll('#cook-recipe-steps li').length") > 0
        await pg.click('#cook-back'); await wait(300)
        s1 = not await E("document.querySelector('#cook-step1').hidden")
        await pg.click('#cook-go'); await wait(300)
        check('F09', '①「조리하기」 → ②조리하기(쓸 양 + 조리 순서) → 뒤로 가기(<) → ①로 돌아옴', s2 and s1, f's2={s2} s1={s1}')
        await pg.click('#cook-submit'); await wait(900)
        after = await E("JSON.stringify(fridge().map(x => x.name + ' ' + x.qty))")
        done = not await E("document.querySelector('#cook-done').hidden")
        logs = await E("store.get('cooking_logs',[]).length")
        check('F10', '②조리 완료 → ③완료 화면: 냉장고에서 사용량만큼 차감 + 조리 기록 1건 저장', done and before != after and logs == 1, f'before={before} after={after} logs={logs}')

        # 판단: 로그인 상태? — 아니오
        label = await pg.inner_text('#cook-post')
        await pg.click('#cook-post'); await wait(500)
        msg = await pg.inner_text('#auth-msg')
        check('F11', '③에서 로그인 전: 버튼이 「로그인하고 요리 자랑하기」 → 로그인 화면 + 안내 문구', '로그인' in label and await scr() == 'login' and '로그인' in msg, f'label={label} msg={msg}')

        # ───────── B. 로그인(회원가입) → 이어서 ─────────
        guest_fr = await E("fridge().length"); guest_logs = await E("store.get('cooking_logs',[]).length")
        await E("setAuthMode('up')"); await pg.fill('#a-id', 'yujin'); await pg.fill('#a-nick', '유진'); await pg.fill('#a-pw', 'abcdef12'); await pg.fill('#a-pw2', 'abcdef12')
        await pg.click('#auth-go'); await wait(1800)
        u = await E("store.get('user',null)")
        land = await scr()
        check('F14', '회원가입 → 로그인 상태 + 하려던 화면(요리 자랑 작성)으로 돌아옴', bool(u) and u.get('via') == 'firebase' and land == 'write' and await E("Number(document.querySelector('#w-recipe').value)") == rid, f'user={u} screen={land}')
        m_fr = await E("fridge().length"); m_logs = await E("store.get('cooking_logs',[]).filter(r => r.actorId === (store.get('user',null)||{}).id).length")
        picked0 = await E("document.querySelector('#w-cooking-record')?.value || ''")
        check('F15', '로그인 전에 넣은 냉장고·조리 기록이 로그인 후에도 이어져, 작성 화면에 활용 재료가 자동 연결', m_fr == guest_fr and m_logs == guest_logs and bool(picked0), f'로그인 전 냉장고 {guest_fr}개·조리 기록 {guest_logs}건 → 로그인 후 냉장고 {m_fr}개·내 조리 기록 {m_logs}건 · 연결된 기록={picked0!r}')
        await pg.set_input_files('#w-photo', files=[{'name': 'dish.png', 'mimeType': 'image/png', 'buffer': tiny_png()}]); await wait(500)
        await pg.fill('#w-text', '로그인 전에 만든 요리'); await pg.click('#w-go'); await wait(1300)
        check('F15b', '로그인 전 조리 → 로그인 → 바로 자랑 올리기 → 게시물 화면(활용한 재료 표시)', await scr() == 'post' and len((await pg.inner_text('#p-used')).strip()) > 0, f'screen={await scr()} msg={await pg.inner_text("#w-msg")}')
        await pg.click('.tabbar [data-go="home"]'); await wait(300)

        # 회원: 재료 등록 → DB
        await pg.click('.tabbar [data-go="my"]'); await wait(400)
        if await E("document.querySelector('#my .tabs .on').dataset.tab") != 'fr': await pg.click('#my [data-tab="fr"]')
        for nm, q in [('두부', 2), ('김치', 400), ('돼지고기', 300), ('대파', 2), ('양파', 2), ('계란', 6), ('밥', 3)]:
            if not await E(f"fridge().some(x => x.name === '{nm}')"): await add_ing(nm, q)
        await wait(600)
        db = json.loads(await E("localStorage.MOCKDB"))
        cloud_fr = json.dumps(db, ensure_ascii=False)
        check('F16', '회원 재료 등록 → 냉장고 표시 + DB(모의 Firestore)에 저장', await E("fridge().length") >= 7 and '돼지고기' in cloud_fr, f'fridge={await E("fridge().length")} db_keys={list(db.keys())}')

        # 회원: 상세 → 요리하기 → 완료 → 요리 자랑 작성 → 게시물
        rid = await open_recipe("(() => { const m = myIngredients(); return recipes.filter(x => !x.demo && x.flag === 'J').map(x => [matchCount(x, m), x]).sort((a, b) => b[0] - a[0])[0][1].id; })()")
        rname = await E(f"recipes.find(r => r.id === {rid}).name")
        await show_bar(); await pg.click('#detail-cook'); await wait(500)
        await pg.click('#cook-go'); await wait(300); await pg.click('#cook-submit'); await wait(900)
        label = await pg.inner_text('#cook-post')
        icons = await E("[...document.querySelectorAll('#cook-done .next-ico')].map(b => b.getAttribute('aria-label'))")
        check('F17', '회원 조리하기 ①→②→③: 완료 화면에 요리 자랑하기 + 냉장고·식사 계획·홈 아이콘, 뒤로 가기는 왼쪽 위 <', not await E("document.querySelector('#cook-done').hidden") and label == '요리 자랑하기' and icons == ['냉장고', '식사 계획', '홈'] and await E("!!document.querySelector('#cook #cook-back')"), f'label={label} icons={icons}')
        await pg.click('#cook-post'); await wait(600)
        picked = await E("document.querySelector('#w-cooking-record')?.value || ''"); used_prev = await pg.inner_text('#w-used-list')
        check('F18', '요리 자랑하기 → 작성 화면: 레시피 선택됨 + 방금 조리 기록의 활용 재료 자동 연결', await scr() == 'write' and await E("Number(document.querySelector('#w-recipe').value)") == rid and bool(picked) and len(used_prev.strip()) > 0, f'picked={picked} used={used_prev!r}')
        need_photo = '사진' if await E("document.querySelector('#w-go').disabled") else await pg.inner_text('#w-msg')
        await pg.set_input_files('#w-photo', files=[{'name': 'dish.png', 'mimeType': 'image/png', 'buffer': tiny_png()}]); await wait(500)
        await pg.fill('#w-text', '플로우 점검 자랑'); await pg.click('#w-go'); await wait(1300)
        ptitle = await pg.inner_text('#p-title'); pused = await pg.inner_text('#p-used')
        check('F19', '사진을 넣기 전에는 올리기 버튼이 꺼져 있음 → 사진·후기 넣고 올리기 → 게시물 화면(활용한 재료 표시)', '사진' in need_photo and await scr() == 'post' and rname in ptitle and len(pused.strip()) > 0, f'need={need_photo} screen={await scr()} title={ptitle} used={pused!r}')
        await pg.click('#post [data-back]'); await wait(400)
        check('F19b', '올린 뒤 게시물에서 뒤로(<) → 작성 양식이 아니라 요리 피드', await scr() == 'feed', await scr())
        db = json.loads(await E("localStorage.MOCKDB"))
        check('F20', '게시물이 DB(모의 Firestore) posts에 저장', any(v.get('authorId') == u['id'] for v in db.get('posts', {}).values()), list(db.get('posts', {}).keys()))

        # 게시물 → 요리 피드
        await pg.click('.tabbar [data-go="feed"]'); await wait(500)
        first = await E("document.querySelector('#feed-list .fcard b')?.innerText")
        mine_in_feed = await E(f"[...document.querySelectorAll('#feed-list .fcard')].some(c => c.innerText.includes('플로우 점검 자랑'))")
        check('F21', '요리 피드에 내 자랑 표시', await scr() == 'feed' and mine_in_feed, f'first={first}')
        # 투표
        v0 = await E("(() => { const b = [...document.querySelectorAll('#feed-list [data-pvote]')].find(x => !posts.find(p => p.id == x.dataset.pvote)?.authorId?.startsWith('fb_')); window.__vp = Number(b.dataset.pvote); return postVotes(window.__vp); })()")
        await pg.click(f"#feed-list [data-pvote=\"{await E('window.__vp')}\"]"); await wait(600)
        v1 = await E("postVotes(window.__vp)")
        check('F22', '요리 피드에서 다른 사람 자랑에 랭킹 투표 → 표 수 +1', v1 == v0 + 1, f'{v0} → {v1}')

        # 피드 → 랭킹
        await pg.click('.tabbar [data-go="rank"]'); await wait(600)
        await pg.click('#rank [data-rtab="rc"]'); await wait(300)
        in_rank = await E("document.querySelector('#rank-chefs').innerText.includes('유진')")
        check('F23', '랭킹 → 요리사 탭: 내 닉네임이 순위에 반영, 상단 요약(현황판) 없음', await scr() == 'rank' and in_rank and not await E("document.querySelector('#rank .rd-tile')"), f'in_rank={in_rank}')

        # 마이페이지: 현황판 · 내 자랑 ↔ 레시피
        await pg.click('.tabbar [data-go="my"]'); await wait(500)
        board = await E("[...document.querySelectorAll('#my-board .rd-tile')].map(t => t.innerText.replace(/\\s+/g,' ').trim())")
        await pg.click('#my-board .rd-tile >> nth=3'); await wait(300)
        tab = await E("document.querySelector('#my .tabs .on').dataset.tab")
        cards = await E("document.querySelectorAll('#posts-list .fcard').length")
        check('F24', '마이페이지 현황판(재료·비움률·내 레시피·내 자랑·내 순위) → 「내 자랑」 타일 → 내 자랑 탭에 2건', len(board) == 5 and '2건' in board[3] and '위' in board[4] and tab == 'posts' and cards == 2, board)
        await pg.click('#posts-list [data-go="detail"]'); await wait(500)
        check('F25', '내 자랑 카드의 책 아이콘 → 그 레시피 상세', await scr() == 'detail' and rname in await E("document.querySelector('#detail').innerText"), await scr())

        # 홈 이용 순서 4단계 모두 완료
        await pg.click('.tabbar [data-go="home"]'); await wait(500)
        steps = await E("[...document.querySelectorAll('#home-flow button')].map(b => b.classList.contains('done'))")
        check('F26', '홈 이용 순서: 재료 등록 · 레시피 고르기 · 조리 완료 · 요리 자랑 4단계 모두 완료 표시', steps == [True] * 4, steps)

        # ───────── C. 식사 계획 곁가지 ─────────
        await pg.click('.plan-banner'); await wait(500)
        await pg.click('#plan-generate'); await wait(1200)
        meals = await E("document.querySelectorAll('#plan-results [data-plan-cook]').length")
        btns = await E("[...document.querySelectorAll('#plan-results article')][0] ? [...document.querySelectorAll('#plan-results article')][0].querySelectorAll('button').length : 0")
        check('F27', '홈 → 식사 계획 → 계획 만들기: 끼니 카드(누르면 레시피) + 「조리하기」 + 이전·다음 화살표', await scr() == 'plan' and meals >= 1 and btns == 3, f'meals={meals} btns={btns} status={await pg.inner_text("#plan-status")}')
        cards = await E("document.querySelectorAll('#plan-results > article').length")
        nm = "document.querySelector('#plan-results > article .meal-top b').textContent"
        n0 = await E(nm); await pg.click('#plan-results [data-plan-replace] >> nth=0'); await wait(600)
        n1 = await E(nm); await pg.click('#plan-results [data-plan-prev] >> nth=0'); await wait(500)
        n2 = await E(nm); await pg.click('#plan-results [data-plan-replace] >> nth=0'); await wait(500)
        n3 = await E(nm); await pg.click('#plan-results [data-plan-prev] >> nth=0'); await wait(500)
        check('F28b', '식사 계획: › 다른 요리 → ‹ 이전 요리로 복귀 → › 같은 요리로 다시', n1 != n0 and n2 == n0 and n3 == n1 and await E(nm) == n0, f'{n0} > {n1} < {n2} > {n3}')
        second = await E("(() => { const a = document.querySelectorAll('#plan-results > article')[1]; return a ? [!!a.querySelector('[data-plan-cook]'), a.querySelectorAll('.meal-nav button').length] : null; })()")
        check('F28', '식사 계획: 「조리하기」는 지금 만들 1번째 끼니에만 — 뒤 끼니는 이전·다음 화살표만', cards >= 2 and second == [False, 2], f'cards={cards} second={second}')
        if meals >= 1:
            await pg.click('#plan-results [data-plan-cook] >> nth=0'); await wait(600)
            on_cook = await scr() == 'cook'
            await pg.click('#cook-go'); await wait(300); await pg.click('#cook-submit'); await wait(900)
            ok_done = not await E("document.querySelector('#cook-done').hidden")
            await pg.click('#cook-done [data-go="plan"]'); await wait(600)
            st = await E("document.querySelector('#plan-results .plan-done')?.textContent || ''")
            first = await E("document.querySelector('#plan-results > article .meal-top p')?.innerText || ''")
            check('F29', '식사 계획 「조리하기」 → 요리하기 ①②③ → 식사 계획 아이콘 → 조리한 끼니는 아래 「조리 완료」로, 남은 끼니가 다시 1번째부터', on_cook and ok_done and await scr() == 'plan' and '조리 완료 1끼' in st and first.startswith('1번째'), f'cook={on_cook} done={ok_done} screen={await scr()} card={st[:80]!r} status={await pg.inner_text("#cook-status")}')

        # 완료 화면 아이콘들
        rid2 = await open_recipe("(() => { const m = myIngredients(); return recipes.filter(x => !x.demo && x.flag === 'J').map(x => [matchCount(x, m), x]).sort((a, b) => b[0] - a[0])[0][1].id; })()")
        await show_bar(); await pg.click('#detail-cook'); await wait(500)
        if await scr() == 'cook':
            await pg.click('#cook-go'); await wait(300); await pg.click('#cook-submit'); await wait(900)
            await pg.click('#cook-done [data-open-fridge]'); await wait(400); a1 = await scr() == 'my'
            await E("navBack = true; go('cook')"); await wait(200)
            await pg.click('#cook-done [data-go="home"]'); await wait(400); a2 = await scr() == 'home'
            check('F30', '완료 화면 아이콘: 냉장고 → 마이페이지 냉장고, 홈 → 홈', a1 and a2, f'fridge={a1} home={a2}')
        else:
            check('F30', '완료 화면 아이콘: 냉장고 → 마이페이지 냉장고, 홈 → 홈', False, f'요리하기 화면으로 못 감: {await scr()}')
        rid3 = await open_recipe("(() => { const m = myIngredients(); return recipes.filter(x => !x.demo && x.flag === 'J').map(x => [matchCount(x, m), x]).sort((a, b) => b[0] - a[0])[0][1].id; })()")
        await show_bar(); await pg.click('#detail-cook'); await wait(500)
        if await scr() == 'cook':
            await pg.click('#cook-go'); await wait(300); await pg.click('#cook-submit'); await wait(900)
            await pg.click('#cook-back'); await wait(500)
            check('F31', '완료 화면에서 뒤로(<) → 들어온 화면(레시피 상세)', await scr() == 'detail', await scr())
        else:
            check('F31', '완료 화면 「뒤로 가기」 → 직전 화면(레시피 상세)', False, f'요리하기 화면으로 못 감(냉장고 재료 소진?): {await scr()}')

        # ───────── D. 보조 흐름 ─────────
        # 레시피 등록 → 내 레시피
        await pg.click('.tabbar [data-go="my"]'); await wait(400); await pg.click('#my [data-tab="mine"]'); await wait(300)
        await pg.click('#mine-list [data-go="new"]'); await wait(400)
        await pg.fill('#n-name', '플로우 점검 볶음밥'); await pg.fill('#n-ing', '밥 1공기, 계란 1개, 대파 1대'); await pg.fill('#n-steps', '대파를 썬다\n계란을 볶는다\n밥을 넣고 볶는다')
        if await pg.query_selector('#n-time'): await pg.fill('#n-time', '10')
        for sid in ['#n-category', '#n-method', '#n-level']:
            if await E(f"document.querySelector('{sid}')?.tagName") == 'SELECT': await E(f"(() => {{ const s = document.querySelector('{sid}'); const o = [...s.options].find(x => x.value); if (o) {{ s.value = o.value; s.dispatchEvent(new Event('change', {{bubbles:true}})); }} }})()")
        if await E("document.querySelector('#n-servings')?.tagName") == 'INPUT': await pg.fill('#n-servings', '1')
        await pg.click('#new-form button[type="submit"]'); await wait(1200)
        nmsg = await pg.inner_text('#n-msg') if await E("!document.querySelector('#n-msg').hidden") else ''
        after_new = await scr()
        await pg.click('#detail [data-back]'); await wait(400); back_new = await scr()
        check('F32b', '등록한 뒤 상세에서 뒤로(<) → 등록 양식이 아니라 마이페이지', back_new == 'my', back_new)
        await E("go('my')"); await wait(300); await pg.click('#my [data-tab="mine"]'); await wait(300)
        card = await E("document.querySelector('#mine-list .my-card')?.innerText.replace(/\\s+/g,' ') || ''")
        check('F32', '내 레시피 「등록」 → 레시피 등록 → 등록한 레시피 상세로 이동 → 내 레시피에 날짜와 함께 표시(카메라 아이콘 없음)', after_new == 'detail' and '플로우 점검 볶음밥' in card and '2026.' in card and not await E("document.querySelector('#mine-list use[href=\"#ui-camera\"]')"), f'after={after_new} msg={nmsg} card={card!r}')
        await pg.click('#mine-list .my-card'); await wait(400); await show_bar()
        check('F33', '내 레시피 카드 → 상세: 「조리하기」 + 삭제 버튼', await scr() == 'detail' and await E("!!document.querySelector('#detail-cook')") and not await E("document.querySelector('#d-del').hidden"), await scr())

        # 즐겨찾기
        await E("go('list')"); await wait(300)
        for i in range(3): await pg.click(f'#list [data-fav] >> nth={i}'); await wait(120)
        await E("go('my')"); await pg.click('#my [data-tab="fav"]'); await wait(300)
        n_f = await E("document.querySelectorAll('#fav-list .my-card').length")
        await pg.click('#fav-edit'); await pg.click('#fav-list [data-fav-pick] >> nth=0'); await wait(150)
        stay = await scr() == 'my'
        await pg.click('#fav-del'); await wait(150); asked = await E("!!document.querySelector('.fav-ask')")
        await pg.click('#fav-ok'); await wait(300)
        check('F34', '즐겨찾기: 목록에서 별 3개 → 마이페이지 즐겨찾기 3개 → 휴지통 → 1개 선택 → 다시 확인 → 2개 남음', n_f == 3 and stay and asked and await E("document.querySelectorAll('#fav-list .my-card').length") == 2, f'before={n_f} asked={asked}')

        # 홈 히어로 전체 삭제는 마지막에 (냉장고 비움)
        # 하단 탭 5개
        tabs = []
        for t in ['home', 'list', 'feed', 'rank', 'my']:
            await pg.click(f'.tabbar [data-go="{t}"]'); await wait(300); tabs.append(await scr())
        check('F35', '하단 탭 5개(홈·레시피·요리 피드·랭킹·마이페이지) 이동', tabs == ['home', 'list', 'feed', 'rank', 'my'], tabs)

        # 로그아웃 → 재로그인
        fr_n = await E("fridge().length")
        await pg.click('#my-logout'); await wait(900)
        out = await E("store.get('user',null)") is None; local_fr = await E("localStorage.getItem('ft_fridge')")
        check('F36', '로그아웃(문 아이콘) → 로그인 전 화면, 이 브라우저의 내 냉장고는 비움', out and local_fr in (None, '[]'), f'user_none={out} ft_fridge={local_fr}')
        await E("go('login'); setAuthMode('in')"); await pg.fill('#a-id', 'yujin'); await pg.fill('#a-pw', 'abcdef12'); await pg.click('#auth-go'); await wait(1600)
        check('F37', '다시 로그인 → 홈 + 냉장고·내 자랑이 DB에서 복원', await scr() == 'home' and await E("fridge().length") == fr_n and await E("posts.filter(isMyPost).length") == 2, f'screen={await scr()} fridge={await E("fridge().length")}/{fr_n} myPosts={await E("posts.filter(isMyPost).length")}')

        # 홈 히어로 전체 삭제
        await E("scrollTo(0,0)"); await pg.click('#mine-clear'); await wait(150); armed = await pg.inner_text('#mine-clear')
        await pg.click('#mine-clear'); await wait(500)
        check('F38', '홈 히어로 「전체 삭제」: 한 번 누르면 확인 문구, 두 번 누르면 냉장고 비움 → 1단계가 다시 다음 할 일', '한 번 더' in armed and await E("fridge().length") == 0 and await E("document.querySelector('#home-flow button').classList.contains('next')"), armed)

        # 관리자
        await E("go('my')"); await wait(200); await pg.click('#my-logout'); await wait(800)
        await E("go('login'); setAuthMode('in')"); await pg.fill('#a-id', 'admin'); await pg.fill('#a-pw', '1234'); await pg.click('#auth-go'); await wait(1500)
        ua = await E("store.get('user',null)")
        ok_admin = bool(ua) and ua.get('via') == 'demo' and await scr() == 'home' and await E("fridge().length") > 0
        await pg.reload(); await wait(2000)
        check('F39', '관리자 admin/1234 → 예시 사용자 화면(홈) → 새로 열면 로그인 전 화면', ok_admin and await E("store.get('user',null)") is None, f'admin={ok_admin}')

        missing = []
        for s in ['detail', 'cook', 'plan', 'write', 'new', 'post', 'login', 'spec']:
            if not await E(f"!!document.querySelector('#{s} .back-bar [data-back]')"): missing.append(s)
        check('F41', '하위 화면 8개 모두 왼쪽 위에 뒤로(<) 하나: 상세·조리하기·식사 계획·작성·등록·게시물·로그인·데이터 명세', not missing and not await E("[...document.querySelectorAll('button')].some(b => b.textContent.trim() === '취소' && b.closest('#write, #new'))"), missing)
        check('F40', '점검 중 자바스크립트 오류 없음', not errs, errs[:3])
        json.dump(res, open(os.path.join(OUT, 'test_userflow_result.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(f"\n{sum(r['ok'] for r in res)}/{len(res)} 통과")
        await b.close()

asyncio.run(main())
