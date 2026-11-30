"""시연용 가상 사용자·요리 자랑 데이터(D) 생성 → demo/demo_users.json
- 실제 데이터(data/ JSON 18개)와 분리해 demo/ 에 둠. 화면에는 '예시' 표시, 내려받기·랭킹 집계 파일에는 포함하지 않음
- 로그인 전/후 모두 같은 가상 게시물이 보임 (게시물은 로그인과 무관하게 불러옴)
- loginUser: 체험 로그인(로그인 버튼만 누르기) 때 넣는 가상 사용자 1명의 냉장고·기록·즐겨찾기 등
- 게시물의 레시피·재료는 data/recipes_existing.json, data/recipe_ingredients_links.json 의 실제 연결에서 고름
- 결정적: 같은 입력이면 같은 결과 (random.seed 고정)
사용: python3 tools/make_demo_users.py"""
import json, os, random
from collections import defaultdict

random.seed(20261122)
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
J = lambda *p: os.path.join(ROOT, *p)
recipes = {r['id']: r for r in json.load(open(J('data', 'recipes_existing.json'), encoding='utf-8'))}
links = defaultdict(list)
for l in json.load(open(J('data', 'recipe_ingredients_links.json'), encoding='utf-8')):
    if l['ingredient'] not in links[l['recipe_id']]:
        links[l['recipe_id']].append(l['ingredient'])
old = json.load(open(J('demo', 'demo_users.json'), encoding='utf-8'))
PANTRY = {'마늘', '생강', '고추장', '된장'}  # 털어낸 재료로 세지 않는 양념류
POST_META = {'source': 'dummy', 'note': "시연용 가상 게시물. 실제 사용자가 작성한 글이 아님. 화면에 '예시' 표시, 내려받기·랭킹 집계 파일에는 포함하지 않음"}

# ---------- 가상 사용자 (기존 5명 유지 + 10명 추가 + 체험 로그인 1명) ----------
personas = old['personas'][:5] + [
    {'id': 'demo-me', 'nick': '냉털자취생', 'name': '한지우', 'age': 21, 'profile': '자취 1년 차 대학생. 체험 로그인 계정 — 로그인 버튼만 누르면 이 사용자로 로그인', 'style': '임박 재료부터 털기', 'loginUser': True},
    {'id': 'demo-taeyang', 'nick': '태양이혼밥', 'name': '오태양', 'age': 25, 'profile': '야간 편의점 알바 후 새벽에 한 끼', 'style': '15분 안에 끝나는 요리'},
    {'id': 'demo-yerin', 'nick': '예린의냉장고', 'name': '윤예린', 'age': 22, 'profile': '간호학과 실습생, 주말에 몰아서 장보기', 'style': '주말 장보기 → 평일 털기'},
    {'id': 'demo-minsu', 'nick': '민수자취일기', 'name': '강민수', 'age': 23, 'profile': '복학생, 요리 영상 보고 따라 하는 중', 'style': '레시피 그대로 따라 하기'},
    {'id': 'demo-jiwon', 'nick': '지원냠냠', 'name': '서지원', 'age': 21, 'profile': '디자인과 2학년, 예쁘게 담는 걸 좋아함', 'style': '플레이팅 신경 쓰기'},
    {'id': 'demo-hyunwoo', 'nick': '현우요리중', 'name': '조현우', 'age': 27, 'profile': '재택근무 개발자, 점심을 직접 해 먹음', 'style': '한 번에 2끼 분량'},
    {'id': 'demo-chaeyoung', 'nick': '채영집밥', 'name': '문채영', 'age': 24, 'profile': '대학원생, 연구실 늦게 끝나는 날이 많음', 'style': '국물 요리로 든든하게'},
    {'id': 'demo-gunwoo', 'nick': '건우헬스식', 'name': '배건우', 'age': 26, 'profile': '운동하는 직장인, 단백질 챙기기', 'style': '닭고기·계란·두부'},
    {'id': 'demo-nari', 'nick': '나리의도시락', 'name': '임나리', 'age': 23, 'profile': '교생 실습 중, 아침에 도시락 싸기', 'style': '전날 남은 재료로 도시락'},
    {'id': 'demo-jinho', 'nick': '진호야식', 'name': '신진호', 'age': 22, 'profile': '시험 기간 밤샘 중', 'style': '라면 업그레이드'},
    {'id': 'demo-bora', 'nick': '보라채식', 'name': '홍보라', 'age': 24, 'profile': '고기를 줄이는 중인 직장인', 'style': '채소·버섯 위주'},
]
nick = {p['id']: p['nick'] for p in personas}

# 사람마다 자주 만드는 레시피 후보 (실제 76건 안에서, 성향에 맞게)
PREF = {
    'demo-taeyang': [311, 982, 1073, 127, 834, 1047],
    'demo-yerin': [629, 993, 3067, 674, 579, 3364],
    'demo-minsu': [340, 651, 1012, 394, 3575, 229],
    'demo-jiwon': [441, 1030, 628, 31, 3015, 3174],
    'demo-hyunwoo': [459, 1064, 673, 384, 510, 482],
    'demo-chaeyoung': [272, 3067, 674, 3007, 937, 2967],
    'demo-gunwoo': [618, 512, 1030, 834, 1039, 988],
    'demo-nari': [1006, 3291, 695, 229, 1065, 127],
    'demo-jinho': [311, 127, 340, 1073, 982, 748],
    'demo-bora': [628, 674, 480, 1047, 3364, 349],
}
COUNT = {'demo-taeyang': 3, 'demo-yerin': 4, 'demo-minsu': 3, 'demo-jiwon': 3, 'demo-hyunwoo': 3,
         'demo-chaeyoung': 4, 'demo-gunwoo': 3, 'demo-nari': 4, 'demo-jinho': 3, 'demo-bora': 3}

# 문장 틀: U = 임박 재료가 있을 때만, B = 재료가 2개 이상일 때만, 나머지는 언제나
TEXTS = [
    ('U', '{u} 기한이 내일까지라 급하게 {r}! 생각보다 훨씬 맛있었어요'),
    ('U', '{u} 버릴 뻔했는데 {r}{r_ro} 구출 성공'),
    ('U', '{u} 임박 재료 처리 겸 {r}. 털이 점수 챙겼어요'),
    ('U', '{u}{u_r} 기한 지나기 전에 털어서 뿌듯. {r}'),
    ('U', '오늘까지인 {u} 살리기 프로젝트: {r}'),
    ('B', '{a}{a_j} {b}만 있어서 {r} 해 먹었어요. 냉장고가 조금 비었다'),
    ('B', '오늘 냉장고 털이: {a}·{b}. {r} 만들고 남은 건 내일 도시락으로'),
    ('B', '{r} 플레이팅에 힘 좀 줬어요. {b}{b_j} 색감 담당'),
    ('B', '{r} 하다가 {b} 대신 있는 재료로 바꿨는데도 괜찮았어요'),
    ('', '이번 주 최고작 {r}. {a} 넣으니 확실히 맛이 살아요'),
    ('', '퇴근하고 20분 만에 {r} 완성. 설거지도 적어서 좋음'),
    ('', '레시피 그대로 했더니 진짜 식당 맛 나요. {r} 추천합니다'),
    ('', '{r} 두 번째 도전! 이번엔 {a}{a_r} 더 넣어 봤어요'),
    ('', '{r} 생각보다 쉬워요. 요리 초보도 성공!'),
    ('', '비 오는 날엔 역시 {r}. {a} 듬뿍'),
    ('', '시험 기간 버티는 중… {r}{r_ro} 힘내기'),
    ('', '양 조절 실패해서 두 끼 먹었어요 ㅋㅋ {r}'),
    ('', '주말에 산 {a}{a_r} 드디어 다 썼다. {r} 맛있게 먹었습니다'),
    ('', '든든하게 {r}. {a} 덕분에 배불러요'),
    ('', '간을 조금 싱겁게 해서 건강하게 {r}'),
    ('', '혼밥이지만 대충 안 먹기. 오늘은 {r}'),
]

def josa(word, a, b):  # 받침 유무에 따른 조사 (이랑/랑, 이/가, 을/를)
    if not word: return b
    c = ord(word[-1]) - 0xAC00
    return a if 0 <= c <= 11171 and c % 28 else b

def ro(word):  # 로/으로: 받침 없거나 ㄹ받침이면 '로', 그 밖의 받침이면 '으로'
    c = ord(word[-1]) - 0xAC00
    return '으로' if 0 <= c <= 11171 and c % 28 not in (0, 8) else '로'

def make_text(rname, used):
    names = [u['name'] for u in used] or ['재료']
    a = names[0]; b = names[1] if len(names) > 1 else names[0]
    urg = next((u['name'] for u in used if u['urgent']), None)
    ok = [t for tag, t in TEXTS if (tag != 'U' or urg) and (tag != 'B' or len(names) > 1)]
    if urg and random.random() < 0.6: ok = [t for tag, t in TEXTS if tag == 'U']  # 임박 재료가 있으면 그 얘기를 주로
    t = random.choice(ok)
    return t.format(r=rname, a=a, b=b, u=urg or a, r_ro=ro(rname), a_j=josa(a, '이랑', '랑'), b_j=josa(b, '이', '가'), a_r=josa(a, '을', '를'), u_r=josa(urg or a, '을', '를'))

LEVEL_TIME = {'국&찌개': (20, 40), '반찬': (10, 30), '밥': (10, 25), '일품': (15, 35)}

# ---------- 체험 로그인 사용자(냉털자취생)가 직접 등록한 레시피 (U, 가상) ----------
# 「내 자랑」의 음식이 「내 레시피」에 있도록, 이 사용자의 자랑은 모두 본인이 등록한 레시피로 만든 요리.
# 다른 사용자가 등록한 레시피처럼 로그인 전에도 레시피 목록에 보이고(작성자 냉털자취생), 로그인하면 '내 레시피'가 됨. id 800001~
MY_RECIPES = [
    {'id': 800001, 'name': '자취생 토마토 계란볶음밥', 'method': '볶기', 'category': '밥', 'time': 15, 'level': '쉬움', 'servings': 1,
     'ingredientsText': '밥 1공기, 계란 2개, 토마토 1개, 대파 1/3대, 간장 1큰술, 식용유 1큰술',
     'steps': ['대파를 송송 썰어 기름에 볶아 파기름을 낸다', '계란을 넣어 스크램블한 뒤 한쪽으로 민다', '깍둑 썬 토마토를 넣고 1분 볶는다', '밥과 간장을 넣고 고루 볶는다'],
     'tip': '토마토는 마지막에 넣어야 물이 덜 생겨요'},
    {'id': 800002, 'name': '대파 듬뿍 김치볶음밥', 'method': '볶기', 'category': '밥', 'time': 15, 'level': '쉬움', 'servings': 1,
     'ingredientsText': '밥 1공기, 김치 100g, 대파 1/2대, 계란 1개, 참기름 1작은술, 식용유 1큰술',
     'steps': ['대파를 기름에 볶아 향을 낸다', '잘게 썬 김치를 넣고 2분 볶는다', '밥을 넣고 고루 섞어 볶는다', '참기름을 두르고 계란프라이를 올린다'],
     'tip': '김치 국물을 한 숟갈 넣으면 색이 고와요'},
    {'id': 800003, 'name': '두부 애호박 된장찌개', 'method': '끓이기', 'category': '국&찌개', 'time': 25, 'level': '보통', 'servings': 1,
     'ingredientsText': '두부 1/2모, 애호박 1/3개, 양파 1/4개, 대파 1/3대, 된장 1큰술, 물 400mL',
     'steps': ['물에 된장을 풀고 끓인다', '양파와 애호박을 넣고 5분 끓인다', '두부를 넣고 3분 더 끓인다', '대파를 넣고 불을 끈다'],
     'tip': '쌀뜨물을 쓰면 국물이 더 구수해요'},
    {'id': 800004, 'name': '치즈 감자구이', 'method': '굽기', 'category': '반찬', 'time': 20, 'level': '쉬움', 'servings': 1,
     'ingredientsText': '감자 2개, 치즈 2장, 우유 50mL, 소금 약간',
     'steps': ['감자를 얇게 썰어 전자레인지에 3분 익힌다', '팬에 감자를 깔고 우유와 소금을 넣는다', '치즈를 올리고 뚜껑을 덮어 녹인다'],
     'tip': '감자를 먼저 익혀야 속까지 부드러워요'},
    {'id': 800005, 'name': '돼지고기 김치 두부조림', 'method': '끓이기', 'category': '반찬', 'time': 25, 'level': '보통', 'servings': 1,
     'ingredientsText': '돼지고기 150g, 김치 150g, 두부 1/2모, 양파 1/4개, 대파 1/3대, 물 100mL',
     'steps': ['돼지고기와 김치를 볶는다', '물과 양파를 넣고 5분 끓인다', '두부를 올리고 국물을 끼얹으며 졸인다', '대파를 올려 마무리한다'],
     'tip': None},
]
ME_POSTS = [  # (레시피 id, 주, 후기, 활용 재료[(이름, 임박)], 실제 난이도, 실제 시간, 좋아요, 투표)
    (800003, 'this', '두부 기한이 내일까지라 된장찌개로! 애호박까지 같이 털었어요', [('두부', True), ('애호박', False), ('양파', False)], '보통', 25, 21, 9),
    (800001, 'this', '토마토 넣은 계란볶음밥, 15분이면 끝나요. 제 레시피 중 제일 자주 해 먹어요', [('계란', False), ('토마토', False), ('밥', True)], '쉬움', 15, 17, 7),
    (800002, 'this', '대파 한 대 남은 거 전부 넣었더니 향이 좋아요', [('김치', False), ('대파', True), ('밥', False)], '쉬움', 15, 12, 5),
    (800004, 'last', '감자 싹 나기 전에 치즈 올려서 구웠어요', [('감자', False), ('치즈', False)], '쉬움', 20, 9, 0),
]

posts = list(old['posts'][:12])  # 기존 12건 유지 (id 900001~900012)
next_id = 900013
me_fracs = iter([0.93, 0.61, 0.27])
for rid, week, text, used, lv, tm, likes, votes in ME_POSTS:
    posts.append({'id': next_id, 'flag': 'D', 'recipeId': rid, 'recipeName': next(r['name'] for r in MY_RECIPES if r['id'] == rid), 'author': nick['demo-me'], 'authorId': 'demo-me',
                  'text': text, 'image': None, 'week': week, 'weekFraction': next(me_fracs) if week == 'this' else None,
                  'used': [{'name': n, 'urgent': u} for n, u in used], 'actualLevel': lv, 'actualTime': tm, 'likes': likes, 'votes': votes, 'meta': POST_META})
    next_id += 1
plan = []
for pid, n in COUNT.items():
    picks = random.sample(PREF[pid], n)
    for k, rid in enumerate(picks):
        week = 'last' if k == n - 1 and n >= 3 else 'this'
        plan.append((pid, rid, week))
random.shuffle(plan)
fractions = sorted(random.sample(range(4, 97), sum(1 for p in plan if p[2] == 'this')), reverse=True)
fi = 0
for pid, rid, week in plan:
    r = recipes[rid]
    cand = [x for x in links[rid] if x not in PANTRY] or links[rid]
    used_names = random.sample(cand, min(len(cand), random.randint(2, 4)))
    urgent_one = random.choice(used_names) if random.random() < 0.45 else None
    used = [{'name': x, 'urgent': x == urgent_one} for x in used_names]
    lo, hi = LEVEL_TIME.get(r['category'], (15, 30))
    likes = random.randint(2, 34)
    post = {'id': next_id, 'flag': 'D', 'recipeId': rid, 'recipeName': r['name'], 'author': nick[pid], 'authorId': pid,
            'text': make_text(r['name'], used), 'image': None, 'week': week,
            'weekFraction': round(fractions[fi] / 100, 2) if week == 'this' else None,
            'used': used, 'actualLevel': random.choices(['쉬움', '보통', '어려움'], [5, 4, 1])[0],
            'actualTime': random.randrange(lo, hi + 1, 5), 'likes': likes, 'votes': random.randint(0, max(1, likes // 2)) if week == 'this' else 0,
            'meta': POST_META}
    if week == 'this': fi += 1
    posts.append(post); next_id += 1

# ---------- 체험 로그인 사용자의 데이터 (로그인할 때 이 브라우저에 넣고, 로그아웃하면 원래 데이터로 되돌림) ----------
my_posts = [p['id'] for p in posts if p['authorId'] == 'demo-me']
others = [p['id'] for p in posts if p['authorId'] != 'demo-me']
login_user = {
    'personaId': 'demo-me',
    'note': '체험 로그인 때 냉장고·기록·즐겨찾기·좋아요·투표를 이 값으로 채움. expInDays·daysAgo는 오늘 기준 상대 날짜. 직접 등록한 레시피는 최상위 recipes(작성자 demo-me)',
    'fridge': [
        {'name': '두부', 'qty': '1모', 'expInDays': 1}, {'name': '돼지고기', 'qty': '300g', 'expInDays': 0},
        {'name': '대파', 'qty': '1대', 'expInDays': 2}, {'name': '애호박', 'qty': '1개', 'expInDays': 3},
        {'name': '토마토', 'qty': '3개', 'expInDays': 4}, {'name': '우유', 'qty': '500mL', 'expInDays': 5},
        {'name': '계란', 'qty': '6개', 'expInDays': 9}, {'name': '치즈', 'qty': '4장', 'expInDays': 10},
        {'name': '감자', 'qty': '3개', 'expInDays': 12}, {'name': '양파', 'qty': '2개', 'expInDays': 14},
        {'name': '김치', 'qty': '400g', 'expInDays': 20}, {'name': '밥', 'qty': '2공기', 'expInDays': 1},
    ],
    'history': [
        {'daysAgo': 18, 'name': '시금치', 'kind': 'used', 'urgent': True}, {'daysAgo': 17, 'name': '계란', 'kind': 'used', 'urgent': False},
        {'daysAgo': 15, 'name': '콩나물', 'kind': 'discard'}, {'daysAgo': 14, 'name': '두부', 'kind': 'used', 'urgent': True},
        {'daysAgo': 12, 'name': '양파', 'kind': 'used', 'urgent': False}, {'daysAgo': 11, 'name': '우유', 'kind': 'eaten'},
        {'daysAgo': 9, 'name': '김치', 'kind': 'used', 'urgent': False}, {'daysAgo': 8, 'name': '애호박', 'kind': 'used', 'urgent': True},
        {'daysAgo': 7, 'name': '부추', 'kind': 'discard'}, {'daysAgo': 5, 'name': '돼지고기', 'kind': 'used', 'urgent': True},
        {'daysAgo': 4, 'name': '토마토', 'kind': 'used', 'urgent': False}, {'daysAgo': 3, 'name': '바나나', 'kind': 'eaten'},
        {'daysAgo': 2, 'name': '계란', 'kind': 'used', 'urgent': False}, {'daysAgo': 1, 'name': '대파', 'kind': 'used', 'urgent': True},
    ],
    'favorites': [137, 311, 834, 982, 272, 127],
    'likedPosts': random.sample(others, 12),
    'votedPosts': random.sample(others, 6),
    'myPostIds': my_posts,
}

out = {
    'flag': 'D', 'title': '시연용 가상 사용자·요리 자랑',
    'note': "로그인 전·후 모두 피드·홈·랭킹이 비어 보이지 않도록 만든 가상 데이터(D). data/ 의 실제 JSON 18개와 분리해 demo/ 에 둠. "
            "작성 시각은 열 때마다 '이번 주(월요일~지금)' 안으로 계산됨(weekFraction), 사진은 없어서 그림으로 표시. "
            "loginUser는 체험 로그인 사용자(냉털자취생)의 냉장고·기록. 생성: tools/make_demo_users.py",
    'personas': personas, 'recipes': [{**r, 'authorId': 'demo-me'} for r in MY_RECIPES], 'posts': posts, 'loginUser': login_user, 'meta': {'source': 'dummy'},
}
json.dump(out, open(J('demo', 'demo_users.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
this = sum(1 for p in posts if p['week'] == 'this')
print(f"가상 사용자 {len(personas)}명 · 가상 등록 레시피 {len(MY_RECIPES)}건 · 요리 자랑 {len(posts)}건 (이번 주 {this} · 지난주 {len(posts) - this}) · 체험 사용자 게시물 {len(my_posts)}건")
