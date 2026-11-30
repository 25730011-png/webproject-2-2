# 냉장고 털이 — 데이터베이스 설계

작성: 팀 · 2026-11-29 · DB: Firebase (로그인 + 데이터베이스) · 규칙: `tools/firestore.rules`

## 0. 저장 위치 원칙

**같이 보는 데이터는 Firebase 공개, 내가 입력한 개인 데이터는 Firebase 비공개(본인만), 즐겨찾기만 LocalStorage.** 로그인 안 한 사용자는 개인 데이터도 LocalStorage로 체험.

| 위치 | 누가 보나 | 데이터 |
|---|---|---|
| **Firebase 공개** | 모든 사용자 | 회원 정보(닉네임), 요리 자랑, 사용자 레시피, 랭킹 투표 |
| **Firebase 비공개** | 본인만 | 내 냉장고, 냉장고 이력, 조리 기록, 식사 계획, 수량 수정값 |
| **LocalStorage** | 이 브라우저만 | **즐겨찾기** (+ 로그인 안 했을 때의 개인 데이터 전부) |
| **JSON 파일** (`data/`) | 모든 사용자 (읽기 전용) | 식약처 레시피 76건, 재료 사전 |

발표 한 줄: 여러 사용자가 함께 보는 요리 자랑·사용자 레시피·투표와 계정에 남아야 하는 내 냉장고·조리 기록·식사 계획·수량 수정값은 Firebase에, 즐겨찾기는 LocalStorage에 저장했습니다. 개인 데이터는 본인만 읽을 수 있게 규칙으로 막았습니다.

---

## 1. Firebase 데이터베이스

### 관계

```
users ─1:N─> posts ─1:N─> votes <─N:1─ users
users ─1:N─> recipes
users ─1:5─> private (fridge · flog · cooking_logs · meal_plan · recipe_quantities)   ← 본인만
posts ─N:1─> 레시피 (JSON 76건 또는 recipes)
users ─1:N─> logins (로그인·가입 기록)   ← 앱에서는 못 읽음, Firebase 콘솔에서 확인
```

### 공개 컬렉션

**`users/{uid}`** — 회원 정보

| 필드 | 타입 | 설명 |
|---|---|---|
| loginId | string | 아이디 (영문 소문자·숫자·_ 3~20자) |
| nickname | string | 닉네임 (2~12자) |
| createdAt | number | 가입 시각 |

비밀번호는 저장하지 않음. Firebase Authentication이 관리(아이디를 `아이디@fridge-raid.app`으로 넘김, 이메일 인증 없음).

**`nicknames/{닉네임 소문자}`** — 닉네임 중복 방지

| 필드 | 타입 | 설명 |
|---|---|---|
| uid | string | 이 닉네임을 쓰는 사람 → `users` |

**`posts/{postId}`** — 요리 자랑

| 필드 | 타입 | 설명 |
|---|---|---|
| id | number | 게시물 번호 |
| authorId / author | string | 작성자 uid / 닉네임 |
| recipeId / recipeName | number / string | 만든 레시피 → JSON 또는 `recipes` |
| image | string | 사진 (480px JPEG 문자열, 필수, 900KB 미만) |
| text | string | 한 줄 후기 (100자 이내) |
| used | array | 활용한 냉장고 재료 `[{name, amount, unit, rescued}]` |
| createdAt | string | 올린 시각 |

**`recipes/{recipeId}`** — 사용자 등록 레시피

| 필드 | 타입 | 설명 |
|---|---|---|
| id | number | 레시피 번호 |
| authorId / author | string | 등록한 사람 |
| name | string | 레시피 이름 (40자 이내) |
| category / method | string | 분류 / 조리 방법 |
| ingredientsText | string | 재료 |
| steps | array | 조리 순서 `[{text}]` |
| time / level / servings | number / string / number | 선택 |
| image | string | 사진 (선택) |
| flag | string | 항상 `U` (사용자 데이터) |
| createdAt | string | 등록 시각 |

**`votes/{postId}_{uid}`** — 랭킹 투표

| 필드 | 타입 | 설명 |
|---|---|---|
| postId | number | → `posts` |
| uid | string | 투표한 사람 → `users` |
| at | number | 투표 시각 |

문서 이름이 `게시물번호_uid`라 한 사람이 한 게시물에 한 번만 투표 가능.

### 비공개 컬렉션 (본인만)

**`users/{uid}/private/{key}`** — key는 `fridge`, `flog`, `cooking_logs`, `meal_plan`, `recipe_quantities` 다섯 개

| 필드 | 타입 | 설명 |
|---|---|---|
| json | string | 값 전체를 JSON 문자열로 저장 |
| at | number | 저장 시각 |

| key | 내용 (json 안) |
|---|---|
| fridge | 내 냉장고 `[{name, qty, exp}]` 예: `{"name":"가지","qty":"2개","exp":"2026-12-01"}` |
| flog | 냉장고 이력 `[{t, name, kind(added/used/discarded), amount, unit}]` |
| cooking_logs | 조리 기록 `[{id, recipeId, uses[], stockBefore[], stockAfter[], createdAt}]` |
| meal_plan | 식사 계획 `{createdAt, startDate, meals[{day, recipeId, status}]}` — 내 냉장고로 만든 계획, 끼니별 조리 완료 상태 포함 |
| recipe_quantities | 수량 수정값 `[{recipeId, servings, items[{name, amount, unit}]}]` — 원문에 기준 인분이 없을 때 내가 확인해 넣은 값 |

동작: 로그인하면 계정 것을 불러오고(계정에 없으면 지금 브라우저 것을 올림), 바뀔 때마다 저장. 로그아웃하면 브라우저에서 지움(계정에는 남음).

### 로그인 기록 (v0.9.42)

**`logins/{자동 id}`** — 로그인·회원가입할 때마다 한 줄. Firebase 콘솔 Authentication은 '최종 로그인 날짜' 하나만 남겨서 따로 쌓음

| 필드 | 타입 | 설명 |
|---|---|---|
| uid | string | 로그인한 사람 → `users` |
| loginId / nickname | string | 아이디 / 닉네임 |
| kind | string | `login` 또는 `signup` |
| at | number | 시각 |

### 관리자 계정 (v0.9.41, 시연용)

아이디 `admin` / 비밀번호 `1234` → 가상 사용자(냉털자취생) 화면으로 들어감. 실제 DB 계정이 아니고 DB에 아무것도 쓰지 않음(`js/app.js`의 `ADMIN_LOGIN`). 앱 회원가입에서는 `admin` 아이디를 막음. 앱을 새로 열면 관리자 로그인은 풀림.

### 보안 규칙 요약 (`tools/firestore.rules`)

| 컬렉션 | 읽기 | 쓰기 | 삭제 |
|---|---|---|---|
| users, nicknames | 누구나 | 로그인한 본인만 | 본인만 |
| posts | 누구나 | 본인 이름으로만, 사진 필수, 후기 100자 | 본인 글만 |
| recipes | 누구나 | 본인 이름으로만, flag U | 본인 것만 |
| votes | 누구나 | 본인만, 1인 1회 | 본인 것만 |
| users/{uid}/private | **본인만** | 본인만, 키 5개만 | 본인만 |
| logins | 앱에서는 불가 (콘솔에서만) | 본인 기록만 추가 (login/signup) | 불가 |

수정(update)은 공개 컬렉션 전부 막음.

### 랭킹 점수 (저장 안 함, 화면에서 계산)

```
털이 점수 = 게시 10 + 투표 3 × 표 수 + 재료 활용 2 × 개수   (v0.9.43: 임박 재료 점수 제외, 월별 집계)
```

---

## 2. LocalStorage (`ft_` 접두사)

| 키 | 내용 | 이유 |
|---|---|---|
| `ft_fav` | **즐겨찾기** 레시피 번호 `[748, 403]` | 수업 조건, 기기 설정 |
| `ft_shopping_recommendations` | 이것 하나만 사면 추천 | 다시 계산 가능 |
| `ft_api_responses` | 식약처 API 호출 기록 | 확인용 |
| `ft_user` | 로그인 상태 캐시 (닉네임 표시) | 새로고침 때 바로 표시 |
| `ft_fridge`, `ft_flog`, `ft_cooking_logs`, `ft_meal_plan_{uid}`, `ft_recipe_quantities` | 냉장고·이력·조리 기록·식사 계획·수량 수정값 | 로그인하면 Firebase 비공개와 같은 값, 로그인 안 했으면 여기에만 |
| `ft_api_export_at` | API 응답 JSON을 마지막으로 내려받은 시각 | 데이터 명세 화면에 표시 |
| `ft_api_live_at` | 마지막 「API 실시간 연동」 시각 (응답 자체는 `ft_api_responses`) | 상세는 저장본에서 가져옴 |
| `ft_accounts`, `ft_login_log` | Firebase 없이 쓸 때의 계정(비밀번호는 해시)·로그인 기록 | 필수 트랙 대체용 |
| `ft_guest_backup` | 관리자(시연용) 로그인 전 데이터 보관 | 로그아웃·새로 열 때 복원 |

**초기화 버튼 (시연용)**
- 마이페이지 「즐겨찾기」 탭 「초기화」: `ft_fav`만 삭제. 저장된 개수를 그대로 보여 줌
- 마이페이지 하단 「이 브라우저 데이터 전체 초기화」: `ft_`로 시작하는 키 전부 삭제(3초 안에 두 번 눌러야 함). Firebase 계정에 있는 데이터는 그대로, 이 브라우저에서 로그인만 풀림

---

## 3. JSON 파일 (`data/`)

| 파일 | 내용 | 건수 |
|---|---|---|
| recipes_existing.json | 식약처 「조리식품의 레시피 DB」(COOKRCP01) | 76 |
| ingredients_dictionary.json | 재료 이름·별칭 사전 (달걀=계란) | 46 |
| recipe_ingredients_links.json | 레시피 ↔ 재료 연결 | 358 |
| recipe_quantities_calculated.json | 원문 수량 | 76 |

외부 API: 식품안전나라 Open API(COOKRCP01). 레시피 상세에 들어갈 때 1회 조회, 이름·번호가 원본과 같을 때만 적용.

---

## 4. 바뀐 것 (2026-11-23 ~ 11-30)

| 전 | 후 | 이유 |
|---|---|---|
| Firebase = 회원 정보만 | 요리 자랑·사용자 레시피·투표 + 비공개 냉장고·조리 기록 | 심화 트랙, 다른 사용자 글이 보여야 함 |
| 좋아요 (`ft_plikes`, `ft_pliked`) | **삭제**, 인기순도 투표 기준 | 피드백 반영 |
| 게시물·사용자 레시피·투표 LocalStorage | Firebase | 공유 데이터 |
| 냉장고·조리 기록·식사 계획·수량 수정값 LocalStorage만 | 로그인하면 Firebase 비공개에도 저장 | 계정에 남아야 하는 개인 기록 (식사 계획은 내 냉장고로 만든 내 계획이라 같이 둠) |
| `ft_deleted_post_ids`, `ft_deleted_recipe_ids` | Firebase에서 바로 삭제 | — |
| 로그인 기록 = 콘솔 '최종 로그인 날짜'만 | `logins` 컬렉션에 매번 기록 (11-30) | 로그인 기록 확인 (콘솔 → Firestore 데이터 탭) |

## 5. 체험 로그인 (`DEMO_LOGIN`)

`js/config.js`의 `DEMO_LOGIN = true`면 로그인 버튼이 가상 사용자로 바로 로그인하고, 그 사용자의 데이터는 **LocalStorage에만** 저장됨(실제 DB에 섞이지 않게). 다른 사람 글·투표는 Firebase에서 읽어서 보여줌. 실제 회원가입·DB 저장을 보여주려면 `false`.
