"""냉장고 털이 — 전체 통합 테스트 (브라우저로 실제 화면을 눌러 보는 테스트)

실행: 이 폴더에서
  python3 -m http.server 8792 &          # 사이트 띄우기
  pip install playwright && playwright install chromium
  python3 tools/test_integration.py      # 결과: 항목별 PASS/FAIL + tools/test_integration_result.json

- 실제 Firebase 대신 tools/mock_firebase.js(같은 권한 규칙을 흉내 낸 가짜 DB)를 넣어서 회원가입·DB 저장·관리자까지 확인
- 외부 사이트(식약처 API·사진·글꼴)는 막아 둠 → 'API 연결 실패 화면'도 같이 확인
- 결과는 pages/TEST_HISTORY.md에 회차별로 옮겨 적음
"""
import asyncio, json, os, re, struct, sys, zlib
from datetime import datetime
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = os.environ.get('TEST_URL', 'http://localhost:8792/index.html')
MOCK = open(os.path.join(ROOT, 'tools', 'mock_firebase.js'), encoding='utf-8').read()
CHROME = os.environ.get('CHROME')  # 없으면 Playwright 기본 Chromium

def tiny_png():  # 요리 사진 대신 쓸 작은 PNG (외부 파일 없이 만듦)
    raw = b''.join(b'\x00' + b'\xd0\x80\x40' * 8 for _ in range(8))
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 8, 8, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')

DEVICES = ['iPhone SE', 'iPhone 12 Mini', 'iPhone 15', 'iPhone 15 Pro Max', 'Galaxy S8', 'Galaxy S24', 'Galaxy A55', 'Galaxy Z Fold 7 Cover',
           'Galaxy Z Flip 7', 'Pixel 7', 'iPad Mini', 'Galaxy Tab S9', 'iPhone 15 landscape', 'Galaxy S24 landscape', 'Desktop 1366x768']
DEVICE_PROBE = '''(async () => { const H = innerHeight, bar = () => document.querySelector('.tabbar').getBoundingClientRect();
  const t = bar(), btns = [...document.querySelectorAll('.tabbar button')].filter(x => { const r = x.getBoundingClientRect(); return r.width > 20 && r.bottom <= H + 1 && r.top >= 0; }).length;
  const scrollable = document.documentElement.scrollHeight > H + 10;
  scrollTo(0, 1e6); await new Promise(r => setTimeout(r, 200)); const sy = scrollY, t2 = bar();
  const els = [...document.querySelectorAll('.screen.on *')].filter(e => e.offsetParent && e.getBoundingClientRect().height > 0);
  const last = Math.max(...els.map(e => e.getBoundingClientRect().bottom)); scrollTo(0, 0);
  return { bar: t.bottom <= H + 1 && t.top < H && t.height > 40 && Math.abs(t2.bottom - H) <= 1, buttons: btns, scrolled: !scrollable || sy > 0,
           hidden: Math.round(last - t2.top), wide: document.documentElement.scrollWidth > innerWidth + 1, H }; })()'''

results = []
def check(tid, name, ok, detail=''):
    results.append({'id': tid, 'name': name, 'ok': bool(ok), 'detail': str(detail)[:300]})
    print(('PASS' if ok else 'FAIL'), tid, name, '' if ok else f'— {detail}')

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**({'executable_path': CHROME} if CHROME else {}), args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)
        await ctx.route('**/js/firebase.js', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
        await ctx.route('https://**', lambda r: r.abort())   # 외부 연결 차단 (식약처 API·사진·글꼴)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        E = pg.evaluate
        async def wait(ms=500): await pg.wait_for_timeout(ms)
        async def overflow(): return await E("document.documentElement.scrollWidth > innerWidth + 1")

        await pg.goto(URL); await E("localStorage.clear()"); await pg.reload(); await wait(1800)

        # T01 첫 화면 · 데이터
        n = await E("recipes.filter(r=>r.flag==='J').length")
        check('T01', '첫 화면: 식약처 레시피 76건·예시 자랑 로드', n == 76 and await E("posts.length") > 0, f'J={n}')

        # T02 레시피 검색 결과 없음 화면
        await E("go('list')"); await pg.fill('#rec-q', '없는요리zz'); await wait(300)
        html = await pg.inner_html('#list-state') if await pg.query_selector('#list-state') else await pg.content()
        has_empty = await E("!!document.querySelector('#list .empty')") and '없는요리zz' in await pg.inner_text('#list')
        chips = await E("document.querySelectorAll('#list [data-suggest]').length")
        check('T02', '레시피 검색 결과 없음 화면 + 추천 검색어', has_empty and chips > 0, f'empty={has_empty} chips={chips}')
        if chips:
            await pg.click('#list [data-suggest] >> nth=0'); await wait(300)
            cnt = await E("document.querySelectorAll('#list [data-go=\"detail\"]').length")
            check('T03', '추천 검색어 누르면 결과가 나옴', cnt > 0, f'cards={cnt}')
        await pg.fill('#rec-q', ''); await wait(200)

        # T04 피드 검색 결과 없음 + 검색어 지우기
        await E("go('feed')"); await pg.fill('#post-q', '없는자랑zz'); await wait(300)
        fe = await E("!!document.querySelector('#feed-list .empty')")
        clr = await pg.query_selector('#post-q-clear')
        if clr: await clr.click(); await wait(300)
        back = await E("document.querySelectorAll('#feed-list .fcard').length")
        check('T04', '피드 검색 결과 없음 화면 + 검색어 지우기', fe and clr and back > 0, f'empty={fe} clear={bool(clr)} cards={back}')

        # T05 관리자 아이디로 회원가입 막힘
        async def signup(i, nick, pw='abcdef12'):
            await E("go('login'); setAuthMode('up')")
            await pg.fill('#a-id', i); await pg.fill('#a-nick', nick); await pg.fill('#a-pw', pw); await pg.fill('#a-pw2', pw)
            await pg.click('#auth-go'); await wait(900)
        await signup('admin', '가짜관리자')
        msg = await pg.inner_text('#auth-msg')
        check('T05', '앱 회원가입에서 관리자 아이디(admin) 막힘', '사용할 수 없는' in msg and await E("store.get('user',null)") is None, msg)

        # T06 회원가입 → Firebase(모의) 회원 · 로그인 기록
        await signup('yujin', '유진')
        u = await E("store.get('user',null)")
        db = await E("JSON.parse(localStorage.MOCKDB)")
        check('T06', '회원가입 → DB 회원 정보 + 로그인 기록(signup)', u and u['via'] == 'firebase' and 'fb_yujin' in db['users'] and any(l['kind'] == 'signup' for l in db['logins']), u)

        # T07 냉장고 재료 등록 → 비공개 저장
        await E("go('my')"); await pg.click('#my .tabs [data-tab=\"fr\"]'); await wait(200)
        await pg.click('[data-fr-add]'); await pg.fill('#fr-name', '두부'); await pg.fill('#fr-qty', '1'); await pg.click('#fr-add'); await wait(900)
        db = await E("JSON.parse(localStorage.MOCKDB)")
        fr = json.loads(db['private'].get('fb_yujin', {}).get('fridge', {}).get('json', '[]'))
        check('T07', '냉장고 재료 등록 → 본인 비공개 저장', any(x['name'] == '두부' for x in fr), fr)

        # T08 레시피 상세 → API 실패 화면 + 다시 시도
        rid = await E("recipes.find(r=>r.flag==='J' && apiTarget(r)).id")
        await E(f"openDetail({rid}); go('detail')"); await wait(1500)
        vis = await E("!$('#d-api-fail').hidden")
        txt = await pg.inner_text('#d-api-fail') if vis else ''
        retry = await pg.query_selector('[data-api-retry]')
        if retry: await retry.click(); await wait(1500)
        still = await E("!$('#d-api-fail').hidden && !!$('[data-api-retry]')")
        check('T08', 'API 연결 실패 화면(안내 + 다시 시도) · 원본 JSON 유지', vis and retry and still and 'JSON 원본' in txt, txt)

        # T09 API 응답 JSON 내려받기 (날짜·시간)
        await E("go('spec')"); await wait(1200)
        async with pg.expect_download() as dl:
            await pg.click('#api-export')
        d = await dl.value; path = await d.path(); data = json.load(open(path, encoding='utf-8'))
        info = await pg.inner_text('#api-export-info')
        ok = re.match(r'api_responses_\d{8}_\d{6}\.json$', d.suggested_filename) and data.get('downloadedAt') and data['total'] >= 1 and '마지막으로 내려받은 시각' in info
        check('T09', 'API 응답 JSON 내려받기 — 파일 이름·내용에 날짜·시간, 화면에 마지막 시각', ok, f'{d.suggested_filename} total={data.get("total")} / {info}')

        # T10 요리 자랑 올리기 → DB 저장 · 피드 표시
        await E(f"writeRecipeId={rid}; go('write')"); await wait(400)
        await pg.set_input_files('#w-photo', files=[{'name': 'dish.png', 'mimeType': 'image/png', 'buffer': tiny_png()}]); await wait(600)
        await pg.fill('#w-text', '통합 테스트 자랑'); await pg.click('#w-go'); await wait(1200)
        db = await E("JSON.parse(localStorage.MOCKDB)")
        mine = [x for x in db['posts'].values() if x['authorId'] == 'fb_yujin']
        check('T10', '요리 자랑 → DB posts 저장 + 피드 표시', len(mine) == 1 and await E("posts.some(p=>p.authorId==='fb_yujin')"), f'posts={len(mine)} msg={await pg.inner_text("#w-msg") if await pg.query_selector("#w-msg") else ""}')
        my_pid = mine[0]['id'] if mine else None

        # T11 투표 1인 1회
        await E("go('feed')"); await wait(300)
        if my_pid:
            await E(f"togglePostVote({my_pid})"); await wait(300)
            db = await E("JSON.parse(localStorage.MOCKDB)")
            check('T11', '랭킹 투표 → DB votes (문서 이름 게시물_uid)', f'{my_pid}_fb_yujin' in db['votes'], list(db['votes']))

        # T12 즐겨찾기 초기화
        await E("go('list')"); await wait(300)
        for i in range(2): await pg.click(f'#list [data-fav] >> nth={i}'); await wait(150)
        before = await E("JSON.parse(localStorage.ft_fav||'[]').length")
        await E("go('my')"); await pg.click('#my .tabs [data-tab=\"fav\"]'); await wait(200)
        await pg.click('#fav-edit'); await wait(150); await pg.click('#fav-all'); await wait(150); await pg.click('#fav-del'); await wait(150)
        asked = await E("!!document.querySelector('#fav-ask, .fav-ask')") and await E("JSON.parse(localStorage.ft_fav||'[]').length") == 2  # 확인을 묻는 동안은 아직 안 지워짐
        await pg.click('#fav-ok'); await wait(300)
        check('T12', '즐겨찾기 선택 삭제: 휴지통 → 전체 선택 → 선택 삭제 → 다시 확인 → ft_fav 삭제', before == 2 and asked and await E("localStorage.getItem('ft_fav')") is None, f'before={before} asked={asked}')

        # T13 다른 사용자는 남의 글 삭제 버튼 없음
        await pg.click('#my-logout'); await wait(800)
        priv_after_logout = await E("localStorage.getItem('ft_fridge')")
        check('T13', '로그아웃 → 브라우저의 내 냉장고 지움(계정엔 남음)', priv_after_logout in (None, '[]'), priv_after_logout)
        await signup('minhee', '민희')
        if my_pid:
            await E("go('feed')"); await wait(400)
            btn = await E(f"!!document.querySelector('#feed-list [data-pdel=\"{my_pid}\"]')")
            check('T14', '일반 사용자: 남의 자랑에 삭제 버튼 없음', not btn, btn)
            await E(f"togglePostVote({my_pid})"); await wait(300)
        await pg.click('#my-logout') if await E("$('#my').classList.contains('on')") else None
        await E("go('my')"); await wait(200); await pg.click('#my-logout'); await wait(800)

        # T15 관리자(시연용) 로그인 admin / 1234 → 체험 사용자 화면, DB에는 아무것도 안 씀
        await E("go('login'); setAuthMode('in')"); await pg.fill('#a-id', 'admin'); await pg.fill('#a-pw', '1234'); await pg.click('#auth-go'); await wait(1500)
        u = await E("store.get('user',null)")
        db_before = await E("localStorage.MOCKDB")
        check('T15', '관리자(시연용) admin/1234 → 체험 사용자(냉털자취생) 화면', u and u.get('via') == 'demo' and await E("fridge().length") > 0, u)
        check('T16', '관리자(시연용) 로그인은 DB에 쓰지 않음', await E("localStorage.MOCKDB") == db_before)
        await E("go('my')"); await wait(300)
        check('T17', '마이페이지: 요약(비움률 + 전체 누적)이 탭 위 · 탭마다 개수 · 냉장고 「+ 등록」 버튼 (7회차 요청)', await E("(() => { const r=document.querySelector('#my #report'), tabs=document.querySelector('#my .tabs'); return !!r.querySelector('.report-mini') && r.querySelectorAll('.rm-nums').length === 2 && (r.compareDocumentPosition(tabs) & 4) > 0 && [...tabs.querySelectorAll('.tab-n')].length === 4 && $('#fr-n').textContent === String(fridge().length) && !!document.querySelector('#my [data-pane=fr] .my-tools [data-fr-add]') && !document.querySelector('#fr-list .fr-tile.add'); })()"))
        await E("go('my')"); await wait(200); await pg.click('#my-logout'); await wait(600)

        # T18 식사 계획 화면에 「홈으로」 버튼 없음 (교수님 피드백)
        await E("go('plan')"); await wait(300)
        home_btns = await E("[...document.querySelectorAll('#plan button')].filter(b=>b.textContent.includes('홈으로')).length")
        check('T18', '식사 계획 화면 「홈으로」 버튼 없음 (피드백: 돌아가기·홈 삭제)', home_btns == 0, f'{home_btns}개')

        # T19 홈 「내 재료로 만들 수 있는 레시피」 첫 카드 = 없는 재료가 가장 적은 레시피 (v0.9.57부터 로그인해야 보임)
        await E("go('login'); setAuthMode('in')"); await pg.fill('#a-id', 'admin'); await pg.fill('#a-pw', '1234'); await pg.click('#auth-go'); await wait(1200)
        await E("setFridge([{name:'두부',qty:'1모',exp:null},{name:'계란',qty:'4개',exp:null},{name:'양파',qty:'2개',exp:null},{name:'대파',qty:'1대',exp:null},{name:'김치',qty:'300g',exp:null}]); fridgeChanged(); go('home')"); await wait(500)
        miss = await E("""(() => { const ids=[...document.querySelectorAll('#home-reco [data-id]')].map(x=>+x.dataset.id);
            const m = id => { const p=recipes.find(r=>r.id===id); return typeof missingOf==='function' ? missingOf(p).length : null; };
            return ids.slice(0,3).map(m); })()""")
        check('T19', '홈 추천 첫 카드가 없는 재료가 적은 순', miss and miss[0] is not None and miss == sorted(miss), miss)
        await E("go('my')"); await wait(200); await pg.click('#my-logout'); await wait(600)

        # T23 '소금적당량'·'흰 후춧가루 적당량' 같은 양념을 없는 재료로 세지 않음
        miss_names = await E("missingOf(recipes.find(r=>r.name==='감자 주먹밥')).map(r=>r.name)")
        check('T23', '양념(…적당량)은 없는 재료에서 제외', not any(('소금' in m or '후춧가루' in m) for m in miss_names), miss_names)

        # T20 화면 가로 넘침 없음 (390px)
        bad = []
        for s in ['home', 'list', 'feed', 'rank', 'my', 'plan', 'login', 'spec']:
            await E(f"go('{s}')"); await wait(250)
            if await overflow(): bad.append(s)
        check('T20', '모든 화면 가로 넘침 없음 (390px)', not bad, bad)


        # ===== 5회차 추가 (v0.9.43) =====
        # T25 로그인하면 홈으로
        await signup('seoyeon', '서연')
        check('T25', '로그인(가입)하면 메인(홈)으로 이동', await E("curScreen") == 'home', await E("curScreen"))

        # T26 상단 임박 아이콘 배지
        await E("setFridge([{name:'두부',qty:'300g',exp:new Date(Date.now()+86400000).toISOString().slice(0,10)},{name:'계란',qty:'4개',exp:new Date(Date.now()+86400000).toISOString().slice(0,10)},{name:'양파',qty:'2개',exp:null}]); fridgeChanged()"); await wait(300)
        badge = await E("$('#top-urgent-n').hidden ? null : $('#top-urgent-n').textContent")
        await pg.click('#top-urgent'); await wait(400)
        check('T26', '상단 임박 아이콘 = 임박 재료 수, 누르면 마이페이지 냉장고', badge == '2' and await E("curScreen") == 'my', f'badge={badge} screen={await E("curScreen")}')

        # T28 식사 계획 카드형 배너
        await E("go('home')"); await wait(300)
        banner = await pg.query_selector('.plan-banner')
        desc = await pg.inner_text('.plan-banner') if banner else ''
        if banner: await banner.click(); await wait(300)
        check('T28', '홈 식사 계획 카드형 배너(설명 포함) → 식사 계획', banner and '끼' in desc and await E("curScreen") == 'plan', desc)
        await E("go('home')"); await wait(200)
        sel = await E("(() => { const s = document.querySelector('#rank-week'), w = s.closest('.sel'); return [!!w, w ? w.querySelector('.sel-lb').textContent : '', s.options.length]; })()")
        check('T29', '홈 이용 순서 띠 없음 · 고르기 상자는 앱 디자인(버튼+목록)', not await E("!!document.querySelector('#home-flow')") and sel[0], sel)

        # T30 재료가 없는 레시피에서 요리 자랑 → 두 가지 선택
        none_id = await E("recipes.find(r=>r.flag==='J' && !/두부|계란|양파|달걀/.test(r.ingredientsText)).id")
        await E(f"openDetail({none_id}); go('detail')"); await wait(400)
        await E("$('#detail-cook').click()"); await wait(300)
        sheet = await E("!$('#cook-choice').hidden")
        await pg.click('#cc-write'); await wait(400)
        to_write = await E("curScreen")
        await E(f"openDetail({none_id}); go('detail')"); await wait(300); await E("$('#detail-cook').click()"); await wait(300)
        await pg.click('#cc-fridge'); await wait(400)
        check('T30', '재료 없을 때 요리 자랑 → 「재료 등록하러 가기」/「재료 없이 바로 자랑하기」', sheet and to_write == 'write' and await E("curScreen") == 'my', f'sheet={sheet} write={to_write}')

        # T31 요리하기 3단계: 사용량 확인(기본값·수정) → 조리하기 → 조리 완료(차감) → 다음 행동
        tofu = await E("recipes.find(r=>r.name==='두부 달걀전').id")
        await E(f"openDetail({tofu}); go('detail')"); await wait(400); await E("$('#detail-cook').click()"); await wait(500)
        defaults = await E("[...document.querySelectorAll('#cook-rows .cook-amount')].map(i=>i.value)")
        miss_txt = await E("$('#cook-missing').innerText")
        step1 = await E("!$('#cook-step1').hidden && $('#cook-step2').hidden")
        await E("document.querySelectorAll('#cook-rows .cook-amount')[0].value='50'")
        await pg.click('#cook-go'); await wait(300)
        step2 = await E("!$('#cook-step2').hidden && document.querySelectorAll('#cook-recipe-steps li').length>0")
        await pg.click('#cook-submit'); await wait(800)
        tofu_qty = await E("fridge().find(x=>x.name==='두부')?.qty")
        done = await E("!$('#cook-done').hidden && document.querySelectorAll('#cook-diff li').length>0")
        layout = await E("(() => { const m=$('#cook-post').getBoundingClientRect(), s=[...document.querySelectorAll('.next-side .btn')], r=s.map(b=>b.getBoundingClientRect()), back=document.querySelector('#cook #cook-back'); return s.length===3 && s.every(b=>b.querySelector('svg') && !b.textContent.trim() && b.getAttribute('aria-label')) && r.every(x=>x.left>m.right-1 && x.right<=innerWidth) && !!back && !document.querySelector('#cook-done [data-back]') && m.height<=60; })()")
        check('T31', '요리하기: 기본값 표시·수정 → 조리하기 → 조리 완료 시 냉장고 차감', all(v != '' for v in defaults) and step1 and step2 and tofu_qty == '250g' and done, f'defaults={defaults} step2={step2} tofu={tofu_qty} done={done}')
        check('T40', '요리하기 「냉장고에 없는 재료」에 양념·설명 글이 섞이지 않음', not any(w in miss_txt for w in ['후춧가루', '식용유', '소스소개', '설탕', '0.5g']), miss_txt)
        check('T32', '조리 완료 다음 행동: 요리 자랑하기 + 냉장고·식사 계획·홈 아이콘 한 줄 (뒤로 가기는 왼쪽 위 <)', layout)

        # T33 요리 자랑: 활용한 재료 자동으로 가져오기 → 게시물 활용 재료 섹션 → 내 자랑 날짜
        await pg.click('#cook-post'); await wait(500)
        picked = await E("$('#w-cooking-record')?.value || ''")
        preview = await pg.inner_text('#w-used-list')
        await pg.set_input_files('#w-photo', files=[{'name': 'dish.png', 'mimeType': 'image/png', 'buffer': tiny_png()}]); await wait(500)
        await pg.click('#w-go'); await wait(1000)
        sec = await E("!$('#p-ing-box').hidden ? $('#p-ing-box').innerText : ''")
        check('T33', '요리 자랑: 조리 기록의 활용 재료 자동 가져오기 → 게시물 「활용한 재료」 섹션', picked and '두부' in preview and '두부' in sec and '50g' in sec, f'picked={bool(picked)} preview={preview} sec={sec[:60]}')
        await E("go('my')"); await pg.click('#my .tabs [data-tab=\"posts\"]'); await wait(300)
        my_card = await E("(() => { const c=document.querySelector('#posts-list .fcard'); return c ? {date: !!c.querySelector('time') && /\\d+\\. \\d+\\. \\d+\\./.test(c.querySelector('time').textContent), icons: [...c.querySelectorAll('.fcard-act > *')].map(x=>x.className.split(' ')[0])} : null })()")
        await E("go('feed')"); await wait(300)
        feed_icons = await E("[...document.querySelector('#feed-list .fcard .fcard-act').children].map(x=>x.className.split(' ')[0])")
        check('T34', '내 자랑 카드에 날짜 + 요리 피드와 같은 아이콘', my_card and my_card['date'] and set(feed_icons) <= set(my_card['icons']) and 'vote' in feed_icons, f'my={my_card} feed={feed_icons}')

        # T35 원본·내 레시피 버튼 같은 자리
        await E(f"openDetail({tofu}); go('detail')"); await wait(300)
        j_btns = await E("[document.querySelectorAll('.d-icons #d-fav').length, [...document.querySelectorAll('.d-actions .btn')].filter(b=>!b.hidden).map(b=>b.id)]")
        check('T35', '원본 레시피: 제목 옆 즐겨찾기, 하단은 「조리하기」 하나 (내 레시피도 같은 자리에 삭제)', j_btns[0] == 1 and j_btns[1] == ['detail-cook'], j_btns)

        # T36 즐겨찾기 총 개수
        await E("go('list')"); await wait(200)
        for i in range(3): await pg.click(f'#list [data-fav] >> nth={i}'); await wait(120)
        await E("go('my')"); await wait(200)
        check('T36', '즐겨찾기 탭에 총 개수', await E("$('#fav-n').textContent") == '3', await E("$('#fav-n').textContent"))

        # T37 랭킹: 월 선택 · 임박 점수 없음 · 현황판 · 시상대 · 총점 툴팁
        await E("go('rank')"); await wait(400)
        months = await E("[...$('#rank-week').options].map(o=>o.textContent)")
        guide = await E("$('#score-table').innerText")
        tiles = await E("document.querySelectorAll('#rank .rd-tile').length")
        pod = await E("document.querySelectorAll('#rank-recipes .podium .pod').length")
        tip = await pg.query_selector('#rank-recipes .score-tip')
        if tip: await tip.click(); await wait(150)
        tip_ok = await E("(() => { const t=document.querySelector('#rank-recipes .score-tip.show'); return t ? t.dataset.tip : '' })()")
        check('T37', '랭킹: 월 선택 + 임박 재료 점수 없음 + 상단 현황판 없음 + 1~3위 카드 + 총점 툴팁', months and '임박' not in guide and tiles == 0 and pod == 3 and '총' in tip_ok, f'months={months} tiles={tiles} pod={pod} tip={tip_ok}')

        # T38 API 연동 소스 (인증키 가림)
        await E("go('spec')"); await wait(800)
        await pg.click('.api-src summary'); await wait(200)
        src = await pg.inner_text('#api-source')
        key = await E("API_KEY")
        check('T38', 'API 연동 소스: 요청 주소·필드·코드 표시, 인증키는 가림', '{인증키}' in src and 'fetchApi' in src and key not in src, src[:80])

        # T39 API 실시간 연동 (실패: 외부 차단) → 포기 화면
        await pg.click('#api-live'); await pg.wait_for_function("!$('#api-live').disabled", timeout=60000); await wait(300)
        failbox = await E("!!document.querySelector('#api-live-fail')")
        status = await pg.inner_text('#api-live-status')
        check('T39', 'API 실시간 연동 — 연결 안 되면 실패 안내 + JSON 원본 유지', failbox and '성공 0' in status, status)


        # ===== 6회차 추가 (v0.9.57) =====
        await E("go('my')"); await wait(200)
        if await E("!$('#my-logout').hidden"): await pg.click('#my-logout'); await wait(600)
        await E("go('home')"); await wait(400)
        # T42 비로그인: 「내 재료로 만들 수 있는 레시피」 숨김 + 「냉장고 재료 등록」 카드 → 로그인 → 냉장고(등록 칸 열림)
        hidden = await E("$('#home-reco-sec').hidden && !$('#home-fridge-cta').hidden && $('#mine').innerHTML===''")
        await pg.click('#home-fridge-go'); await wait(400)
        on_login = await E("curScreen") == 'login'
        await pg.fill('#a-id', 'admin'); await pg.fill('#a-pw', '1234'); await pg.click('#auth-go'); await wait(1500)
        after = await E("[curScreen, document.querySelector('#my .tabs .on').dataset.tab, !$('#fr-form').hidden]")
        check('T42', '비로그인: 홈 추천 숨김 + 「냉장고 재료 등록」 → 로그인 → 마이페이지 냉장고 등록 칸', hidden and on_login and after == ['my', 'fr', True], f'hidden={hidden} login={on_login} after={after}')
        # T43 로그인: 레시피 찾기에 냉장고 재료 칩(등록·삭제 없음), 누르면 그 재료 레시피 + 상태 플래그
        await E("go('home')"); await wait(400)
        chips = await E("[...document.querySelectorAll('#mine [data-ing]')].map(b=>b.textContent.trim())")
        extra = await E("!!document.querySelector('#mine .add-ing, #mine #mine-clear, #mine [data-open-fridge]')")
        await pg.click('#mine [data-ing] >> nth=0'); await wait(500)
        q = await E("[curScreen, $('#rec-q').value]")
        flags = await E("[...document.querySelectorAll('#list .card')].slice(0,8).map(c=>{const f=c.querySelector('.sflag'); const p=recipes.find(r=>r.id===+c.dataset.id); return [f?f.textContent:'', missingOf(p).length]; })")
        ok_flags = flags and all((f == '바로 가능' and m == 0) or (f == '1개 부족' and m == 1) or (f == f'{m}개 부족' and m >= 2) for f, m in flags)
        check('T43', '레시피 찾기: 냉장고 재료 칩만(등록·삭제 없음) → 누르면 그 재료 레시피', chips and not extra and q == ['list', chips[0]], f'chips={chips[:4]} extra={extra} q={q}')
        check('T44', '레시피 카드 상태 플래그 = 없는 재료 수 기준(바로 가능 / 1개 부족 / n개 부족)', ok_flags, flags[:5])
        # T45 냉장고 재료 검색
        await E("go('my')"); await pg.click('#my .tabs [data-tab=\"fr\"]'); await wait(200)
        total = await E("document.querySelectorAll('#fr-list [data-frt]').length")
        await pg.click('#fr-list .fr-tile >> nth=0'); await wait(300)
        panel = await E("(() => { const r=document.querySelector('#fr-list .fr-row'), g=document.querySelector('#fr-list .fr-grid'); return !!r && (r.compareDocumentPosition(g) & 4) > 0 && !!r.querySelector('.fr-qty') && r.querySelectorAll('[data-fx]').length === 2; })()")
        await pg.click('#fr-list .fr-row .ff-x'); await wait(200)
        await pg.click('#my .tabs [data-tab=\"mine\"]'); await wait(200)
        n_all = await E("document.querySelectorAll('#mine-list .my-card').length")
        await pg.fill('#mine-q', '두부'); await wait(200)
        found = await E("[...document.querySelectorAll('#mine-list .my-card b')].map(b=>b.textContent)")
        await pg.fill('#mine-q', ''); await wait(200)
        check('T45', '냉장고: 검색 없음 · 재료를 누르면 현황이 타일 위에 / 내 레시피 검색', total >= 1 and not await E("!!document.querySelector('#fr-q')") and panel and n_all > len(found) >= 1, f'fridge={total} panel={panel} recipes={n_all} → {found}')
        # T46 식사 계획: 「더 보기」 없음 → 시작 날짜 칩 7개, 고른 날짜로 계획
        await E("go('plan')"); await wait(400)
        no_more = await E("!document.querySelector('#plan details.plan-opt')")
        days = await E("document.querySelectorAll('#plan-days [data-day]').length")
        pick = await E("document.querySelectorAll('#plan-days [data-day]')[2].dataset.day")
        await pg.click('#plan-days [data-day] >> nth=2'); await wait(200)
        await pg.click('#plan-generate'); await wait(1200)
        first = await E("(store.get(Object.keys(localStorage).find(k=>k.startsWith('ft_meal_plan'))?.slice(3), null)||{}).start")
        check('T46', '식사 계획: 「더 보기」 대신 시작 날짜 7일 칩 → 고른 날짜로 계획', no_more and days == 7 and first == pick, f'more={not no_more} days={days} pick={pick} start={first}')
        await E("go('my')"); await wait(200); await pg.click('#my-logout'); await wait(600)

        # T24 전 기종: 하단 바가 화면 아래에 붙어 보이고, 스크롤해도 마지막 내용이 바에 가리지 않음
        dev_bad = []
        for name in DEVICES:
            opts = {k: v for k, v in (p.devices[name] if name in p.devices else {'viewport': {'width': 1366, 'height': 768}}).items() if k != 'default_browser_type'}
            dctx = await b.new_context(**opts); await dctx.route('https://**', lambda r: r.abort())
            dp = await dctx.new_page(); await dp.goto(URL); await dp.wait_for_timeout(1200)
            for s_ in ['home', 'list', 'feed', 'my']:
                await dp.evaluate(f"go('{s_}')"); await dp.wait_for_timeout(200)
                x = await dp.evaluate(DEVICE_PROBE)
                if not (x['bar'] and x['buttons'] == 5 and x['scrolled'] and x['hidden'] <= 0 and not x['wide']): dev_bad.append(f"{name}/{s_}: {x}")
            await dctx.close()
        check('T24', f'전 기종 {len(DEVICES)}개 — 하단 바 표시·스크롤·마지막 내용 안 가림', not dev_bad, dev_bad[:3])

        # T21 전체 초기화 (두 번 눌러야 삭제)
        await E("go('my')"); await wait(200)
        keys_before = await E("Object.keys(localStorage).filter(k=>k.startsWith('ft_')).length")
        await pg.click('#ls-reset'); await wait(200)
        once = await E("Object.keys(localStorage).filter(k=>k.startsWith('ft_')).length")
        await pg.click('#ls-reset'); await wait(2000)
        after = await E("Object.keys(localStorage).filter(k=>k.startsWith('ft_')).length")
        check('T21', '전체 초기화: 한 번 누르면 확인, 두 번 누르면 ft_ 키 모두 삭제', once == keys_before and after == 0 and keys_before > 0, f'{keys_before}→{once}→{after}')

        # T41 API 실시간 연동 성공 (식약처 API를 가짜 응답으로 대신) → 이 브라우저에 JSON 저장 → 상세는 저장본에서 가져옴
        rec = json.load(open(os.path.join(ROOT, 'data', 'recipes_existing.json'), encoding='utf-8'))
        by_name = {r['name']: r['id'] for r in rec}
        async def fake_api(route):
            from urllib.parse import unquote
            name = unquote(route.request.url.split('RCP_NM=')[-1])
            rows = [{'RCP_SEQ': str(by_name[name]), 'RCP_NM': name, 'INFO_ENG': '321', 'INFO_CAR': '40', 'INFO_PRO': '20', 'INFO_FAT': '9', 'INFO_NA': '500', 'ATT_FILE_NO_MAIN': '', 'RCP_NA_TIP': '테스트 팁'}] if name in by_name else []
            await route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps({'COOKRCP01': {'RESULT': {'CODE': 'INFO-000'}, 'row': rows}}, ensure_ascii=False))
        actx = await b.new_context(viewport={'width': 390, 'height': 844})
        await actx.route('https://**', lambda r: r.abort())
        await actx.route('https://openapi.foodsafetykorea.go.kr/**', fake_api)
        ap = await actx.new_page(); await ap.goto(URL); await ap.wait_for_timeout(1500)
        await ap.evaluate("go('spec')"); await ap.wait_for_timeout(600)
        await ap.click('#api-live'); await ap.wait_for_function("!$('#api-live').disabled", timeout=60000)
        st = await ap.inner_text('#api-live-status')
        saved = await ap.evaluate("JSON.parse(localStorage.ft_api_responses||'[]').filter(r=>r.status==='success').length")
        await ap.reload(); await ap.wait_for_timeout(1500)
        await ap.evaluate("openDetail(recipes.find(r=>r.flag==='J').id); go('detail')"); await ap.wait_for_timeout(800)
        d_api = await ap.evaluate("$('#d-api').textContent")
        await actx.close()
        check('T41', 'API 실시간 연동 성공 → 76건 JSON 저장 → 새로고침 후 상세는 저장본에서 가져옴', saved == 76 and '저장본' in d_api and '성공 76' in st, f'saved={saved} / {st} / {d_api[:60]}')
        check('T22', '테스트 중 자바스크립트 오류 없음', not errs, errs[:3])
        await b.close()

    passed = sum(r['ok'] for r in results)
    out = {'ranAt': datetime.now().isoformat(timespec='seconds'), 'passed': passed, 'total': len(results), 'results': results}
    json.dump(out, open(os.path.join(ROOT, 'tools', 'test_integration_result.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    print(f'\n{passed}/{len(results)} 통과')
    sys.exit(0 if passed == len(results) else 1)

asyncio.run(main())
