"""그림 모음 한 파일 생성 → asset/sprite.svg (<symbol> 38개)
- t01~t36: 사진 없는 레시피용 일러스트 (분류별 상차림 4종: 찌개 냄비·덮밥·면 요리 접시·반찬 세 접시 × 색 9종). 실제 사진이 아니므로 화면에 '그림' 표식
- fridge: 결과 없음 화면의 빈 냉장고 / noimage: 사진 링크 깨짐용 접시 / hero: 홈 히어로 그림
화면에서는 <svg><use href="asset/sprite.svg#t01"></use></svg> 로 꺼내 씀 (파일 1개, 요청 1번)
사용: python tools/make_thumbs.py"""
import os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'asset', 'sprite.svg')
# v0.9.47: 일러스트를 다시 그림 — 납작한 도형 3~4개에서, 그릇·음식·고명·김·수저가 있는 한 상 차림으로.
# 색 9종: 배경(bg)·배경 무늬(blob)·그릇(ware)·그릇 그늘(ware2)·음식 주색(food)·음식 보조색(food2)
PAL = [dict(bg='#F6E7D4', blob='#FBF3E6', ware='#8C5A3C', ware2='#6E4329', food='#D9512C', food2='#F2A65A'),
       dict(bg='#DDEEDF', blob='#EEF7EE', ware='#FFFFFF', ware2='#D7E2DA', food='#5E9E57', food2='#B9D87A'),
       dict(bg='#FBE3CF', blob='#FDF1E4', ware='#2F4A6B', ware2='#213650', food='#E88A2A', food2='#F7C873'),
       dict(bg='#E4E6F2', blob='#F1F2F9', ware='#FFFFFF', ware2='#D5D8E6', food='#9A6B3F', food2='#D9B382'),
       dict(bg='#F8DFE8', blob='#FCEFF4', ware='#7C3F62', ware2='#5E2D4A', food='#F3E3B5', food2='#E9B95E'),
       dict(bg='#F4EDC9', blob='#FAF6E2', ware='#6F7A3A', ware2='#565F2A', food='#C9422E', food2='#F0B04B'),
       dict(bg='#D9EEF1', blob='#ECF7F8', ware='#2E7F8C', ware2='#21636E', food='#E0603A', food2='#F6C06B'),
       dict(bg='#EFE2D3', blob='#F8F0E6', ware='#FFFFFF', ware2='#DCCFBF', food='#E9B441', food2='#F7DE8D'),
       dict(bg='#E6E6E2', blob='#F3F3F0', ware='#3F4347', ware2='#2B2E31', food='#E27A3F', food2='#F4C27A')]
LEAF, LEAF2, WHITE, CREAM, RED, YOLK, INK = '#4E9A5B', '#8CC97A', '#FFFFFF', '#FFF6E3', '#D8432F', '#F6B72E', '#3A3A36'
def base(c):          # 배경: 큰 원 무늬 + 식탁 매트
    return (f'<rect width="160" height="160" fill="{c["bg"]}"/><circle cx="126" cy="34" r="46" fill="{c["blob"]}"/><circle cx="20" cy="138" r="38" fill="{c["blob"]}"/>'
            f'<rect x="10" y="44" width="140" height="84" rx="16" fill="{WHITE}" opacity=".45"/>')
def steam(x, y):
    return ''.join(f'<path d="M{x + d} {y} q7 -9 0 -18 q-7 -9 0 -18" stroke="{WHITE}" stroke-width="3.5" fill="none" stroke-linecap="round" opacity=".85"/>' for d in (-16, 0, 16))
def scallion(x, y, r=4.2):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{LEAF}"/><circle cx="{x}" cy="{y}" r="{r * .45:.1f}" fill="{LEAF2}"/>'
def tofu(x, y, rot):
    return f'<rect x="{x - 7}" y="{y - 5}" width="14" height="10" rx="2.5" fill="{CREAM}" stroke="#E9DDC3" stroke-width="1" transform="rotate({rot} {x} {y})"/>'
def stew(c):          # 국&찌개: 김이 오르는 냄비 (두부·대파·고추)
    return (base(c) + steam(80, 60) + f'<ellipse cx="80" cy="126" rx="56" ry="8" fill="{INK}" opacity=".12"/>'
        f'<rect x="12" y="82" width="18" height="9" rx="4.5" fill="{c["ware2"]}"/><rect x="130" y="82" width="18" height="9" rx="4.5" fill="{c["ware2"]}"/>'
        f'<path d="M26 82 h108 q-2 42 -54 42 q-52 0 -54 -42z" fill="{c["ware"]}" stroke="{c["ware2"]}" stroke-width="1.5"/><path d="M34 100 q46 16 92 0" stroke="{c["ware2"]}" stroke-width="3" fill="none" opacity=".55" stroke-linecap="round"/>'
        f'<ellipse cx="80" cy="82" rx="54" ry="14" fill="{c["ware2"]}"/><ellipse cx="80" cy="82" rx="47" ry="10.5" fill="{c["food"]}"/><ellipse cx="68" cy="79" rx="24" ry="4" fill="{c["food2"]}" opacity=".55"/>'
        + tofu(62, 82, -12) + tofu(94, 85, 14) + tofu(80, 77, 4) + scallion(48, 83) + scallion(108, 79) + scallion(74, 88, 3.6)
        + f'<ellipse cx="100" cy="76" rx="5" ry="2.4" fill="{RED}" transform="rotate(-20 100 76)"/><ellipse cx="54" cy="77" rx="4.5" ry="2.2" fill="{RED}" transform="rotate(25 54 77)"/>')
def ricebowl(c):      # 밥: 달걀 프라이를 올린 덮밥 + 젓가락
    return (base(c) + f'<ellipse cx="80" cy="126" rx="52" ry="8" fill="{INK}" opacity=".12"/>'
        f'<path d="M112 34 l32 46" stroke="{c["ware2"]}" stroke-width="4" stroke-linecap="round"/><path d="M122 30 l30 44" stroke="{c["ware2"]}" stroke-width="4" stroke-linecap="round"/>'
        f'<path d="M34 84 q46 -52 92 0z" fill="{WHITE}"/><path d="M40 82 q40 -42 80 0" stroke="#EFE7D6" stroke-width="2" fill="none"/>'
        f'<path d="M44 76 q10 -14 26 -20 q-4 14 -12 22z" fill="{c["food"]}"/><path d="M96 58 q14 6 20 20 l-18 0z" fill="{LEAF}"/><path d="M98 64 q8 4 12 12" stroke="{LEAF2}" stroke-width="2.5" fill="none" stroke-linecap="round"/>'
        f'<path d="M60 70 q2 -14 20 -14 q18 0 20 12 q2 12 -14 14 q-10 2 -18 -2 q-8 -4 -8 -10z" fill="{WHITE}" stroke="#EFE7D6" stroke-width="1.2"/><circle cx="80" cy="68" r="7.5" fill="{YOLK}"/><circle cx="77.5" cy="65.5" r="2.2" fill="{WHITE}" opacity=".7"/>'
        f'<circle cx="52" cy="80" r="1.4" fill="{INK}" opacity=".5"/><circle cx="110" cy="80" r="1.4" fill="{INK}" opacity=".5"/><circle cx="70" cy="56" r="1.3" fill="{INK}" opacity=".45"/>'
        f'<path d="M28 84 h104 q-2 40 -52 40 q-50 0 -52 -40z" fill="{c["ware"]}" stroke="{c["ware2"]}" stroke-width="1.5"/><path d="M32 96 h96" stroke="{c["ware2"]}" stroke-width="5" opacity=".6"/><rect x="62" y="122" width="36" height="6" rx="3" fill="{c["ware2"]}"/>')
def plate(c):         # 일품: 위에서 본 접시 — 면 요리 + 토마토·바질 + 포크
    return (base(c) + f'<g transform="translate(9 9.5) scale(.9)"><circle cx="84" cy="88" r="52" fill="{INK}" opacity=".10"/><circle cx="82" cy="84" r="52" fill="{c["ware"]}" stroke="{c["ware2"]}" stroke-width="1.5"/><circle cx="82" cy="84" r="40" fill="none" stroke="{c["ware2"]}" stroke-width="2.5"/>'
        f'<circle cx="82" cy="84" r="30" fill="{c["food2"]}"/>'
        + ''.join(f'<path d="M{82 - r} 84 a{r} {r * .8:.1f} {rot} 1 1 {2 * r} 0 a{r} {r * .8:.1f} {rot} 1 1 -{2 * r} 0" fill="none" stroke="{c["food"]}" stroke-width="3.2" opacity=".9"/>' for r, rot in ((24, 0), (17, 30), (10, -20)))
        + f'<circle cx="66" cy="74" r="6.5" fill="{RED}"/><circle cx="66" cy="74" r="3" fill="#F28B6B"/><circle cx="98" cy="96" r="5.5" fill="{RED}"/><circle cx="98" cy="96" r="2.5" fill="#F28B6B"/>'
        f'<path d="M88 66 q10 -8 18 0 q-8 8 -18 0z" fill="{LEAF}"/><path d="M66 98 q8 -8 16 0 q-8 8 -16 0z" fill="{LEAF2}"/><circle cx="84" cy="82" r="2" fill="{WHITE}" opacity=".8"/><circle cx="76" cy="90" r="1.6" fill="{WHITE}" opacity=".8"/></g>'
        f'<g stroke="{c["ware2"]}" stroke-width="3.2" stroke-linecap="round" fill="none"><path d="M18 60 v52"/><path d="M12 44 v14 q0 6 6 6 q6 0 6 -6 v-14"/><path d="M18 44 v14"/></g>')
def sides(c):         # 반찬: 작은 접시 세 개 (김치·나물·달걀말이) + 젓가락
    def dish(x, y, r): return f'<circle cx="{x + 1.5}" cy="{y + 3}" r="{r}" fill="{INK}" opacity=".10"/><circle cx="{x}" cy="{y}" r="{r}" fill="{c["ware"]}" stroke="{c["ware2"]}" stroke-width="1.2"/><circle cx="{x}" cy="{y}" r="{r - 6}" fill="{c["ware2"]}" opacity=".35"/>'
    return (base(c) + dish(52, 84, 32) + dish(114, 62, 23) + dish(112, 110, 20)
        + f'<path d="M34 84 q8 -16 22 -12 q14 -4 16 10 q2 14 -14 16 q-18 4 -24 -14z" fill="{c["food"]}"/><path d="M42 82 q8 -8 16 -2 M48 92 q10 -4 16 -10" stroke="{c["food2"]}" stroke-width="3" fill="none" stroke-linecap="round"/>' + scallion(60, 92, 3.2)
        + f'<path d="M102 62 q6 -12 14 -4 q10 -6 10 6 q0 10 -12 10 q-10 0 -12 -12z" fill="{LEAF}"/><path d="M106 60 q8 2 14 8 M112 54 q2 8 0 14" stroke="{LEAF2}" stroke-width="2.4" fill="none" stroke-linecap="round"/><circle cx="118" cy="60" r="1.3" fill="{CREAM}"/><circle cx="108" cy="66" r="1.3" fill="{CREAM}"/>'
        + f'<rect x="100" y="103" width="11" height="14" rx="4" fill="{YOLK}"/><rect x="113" y="103" width="11" height="14" rx="4" fill="{YOLK}"/><path d="M103 110 q2.5 -4 5 0 M116 110 q2.5 -4 5 0" stroke="#D99A1C" stroke-width="1.6" fill="none" stroke-linecap="round"/>'
        + f'<path d="M20 34 l24 14" stroke="{c["ware2"] if c["ware"] == "#FFFFFF" else c["ware"]}" stroke-width="3.6" stroke-linecap="round"/><path d="M14 42 l24 14" stroke="{c["ware2"] if c["ware"] == "#FFFFFF" else c["ware"]}" stroke-width="3.6" stroke-linecap="round"/>')
SHAPES = [('bowl', stew), ('plate', ricebowl), ('pan', plate), ('side', sides)]   # 순서는 app.js THUMB_SHAPE(국&찌개 0, 밥 1, 일품 2, 반찬 3)와 같아야 함
FRIDGE = """<rect x="22" y="8" width="116" height="180" rx="10" fill="#f6f6f3" stroke="#222" stroke-width="3"/><rect x="34" y="20" width="92" height="156" rx="4" fill="#e9eef1" stroke="#222" stroke-width="2"/><line x1="34" y1="66" x2="126" y2="66" stroke="#222" stroke-width="2"/><line x1="40" y1="104" x2="120" y2="104" stroke="#9aa5ad" stroke-width="2" stroke-dasharray="4 3"/><line x1="40" y1="140" x2="120" y2="140" stroke="#9aa5ad" stroke-width="2" stroke-dasharray="4 3"/><rect x="40" y="26" width="80" height="12" rx="2" fill="#dfe5e9" stroke="#9aa5ad" stroke-width="1.5"/><rect x="128" y="34" width="6" height="22" rx="3" fill="#222"/><rect x="128" y="80" width="6" height="40" rx="3" fill="#222"/><path d="M58 86 q6 -8 12 0 q6 8 12 0 q6 -8 12 0" fill="none" stroke="#9aa5ad" stroke-width="2" stroke-linecap="round"/><line x1="30" y1="194" x2="130" y2="194" stroke="#222" stroke-width="3" stroke-linecap="round"/>"""
HERO = """<rect width="220" height="160" fill="none"/><rect x="18" y="14" width="78" height="130" rx="8" fill="#f6f6f3" stroke="#fff" stroke-width="3"/><rect x="26" y="22" width="62" height="114" rx="4" fill="#e9eef1"/><line x1="26" y1="58" x2="88" y2="58" stroke="#9aa5ad" stroke-width="2"/><line x1="26" y1="98" x2="88" y2="98" stroke="#9aa5ad" stroke-width="2"/><ellipse cx="44" cy="52" rx="9" ry="7" fill="#f2b6a0"/><rect x="58" y="42" width="12" height="14" rx="2" fill="#a8d5b5"/><circle cx="78" cy="50" r="6" fill="#f6c36a"/><rect x="34" y="78" width="18" height="18" rx="3" fill="#dcd27a"/><ellipse cx="68" cy="88" rx="12" ry="8" fill="#c0392b"/><rect x="34" y="112" width="40" height="10" rx="2" fill="#b9c6e6"/><rect x="90" y="34" width="5" height="18" rx="2.5" fill="#fff"/><rect x="90" y="70" width="5" height="30" rx="2.5" fill="#fff"/><ellipse cx="160" cy="118" rx="48" ry="20" fill="#f1f1ec" stroke="#fff" stroke-width="3"/><ellipse cx="160" cy="114" rx="36" ry="14" fill="#fbeede"/><path d="M132 112 q28 -36 56 0z" fill="#d9822b"/><circle cx="150" cy="100" r="3" fill="#fff" opacity=".9"/><circle cx="166" cy="96" r="3" fill="#fff" opacity=".9"/><path d="M146 80 q6 -10 0 -20 M160 76 q6 -10 0 -20 M174 80 q6 -10 0 -20" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/><circle cx="196" cy="48" r="22" fill="#2f6b4f" stroke="#fff" stroke-width="3"/><circle cx="196" cy="48" r="14" fill="#a8d5b5"/><rect x="214" y="44" width="4" height="8" fill="#fff"/>"""
NOIMAGE = """<rect width="160" height="160" fill="#d9d9d2"/><ellipse cx="80" cy="92" rx="52" ry="30" fill="#f1f1ec" stroke="#777" stroke-width="2.5"/><ellipse cx="80" cy="90" rx="36" ry="19" fill="none" stroke="#9aa5ad" stroke-width="1.5" stroke-dasharray="4 3"/><path d="M28 44 v26 M22 44 v14 M34 44 v14 M22 58 q6 6 12 0" fill="none" stroke="#777" stroke-width="2.5" stroke-linecap="round"/><path d="M132 44 v26" stroke="#777" stroke-width="2.5" stroke-linecap="round"/><ellipse cx="132" cy="38" rx="6" ry="9" fill="none" stroke="#777" stroke-width="2.5"/><text x="80" y="140" text-anchor="middle" font-family="-apple-system,'Apple SD Gothic Neo','Noto Sans KR',sans-serif" font-size="12" fill="#777">사진 없음</text>"""
syms, n = [], 0
for sname, fn in SHAPES:
    for c in PAL:
        n += 1
        syms.append(f'  <symbol id="t{n:02d}" viewBox="0 0 160 160">{fn(c)}</symbol>')
syms.append(f'  <symbol id="fridge" viewBox="0 0 160 200">{FRIDGE}</symbol>')
syms.append(f'  <symbol id="noimage" viewBox="0 0 160 160">{NOIMAGE}</symbol>')
syms.append(f'  <symbol id="hero-art" viewBox="0 0 220 160">{HERO}</symbol>')
open(OUT, 'w', encoding='utf-8').write('<svg xmlns="http://www.w3.org/2000/svg" style="display:none">\n<!-- 냉장고 털이 그림 모음 (한 파일): t01~t36 음식 일러스트, fridge 빈 냉장고, noimage 접시. 생성: tools/make_thumbs.py -->\n' + '\n'.join(syms) + '\n</svg>\n')
print(len(syms), '개 symbol →', OUT)

import runpy; runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'inline_sprite.py'))
