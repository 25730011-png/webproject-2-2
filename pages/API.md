# 냉장고 털이 — 식약처 API 연동

작성: 팀 · 2026-11-30 · 빌드 v0.9.43 · 코드: `js/app.js`의 `fetchApi`, `apiLiveSync` / `js/data-sources.js`의 `recordApiResponse`, `exportApiResponses`

## 1. 어떤 API인가

| 항목 | 내용 |
|---|---|
| 제공 | 식품의약품안전처 식품안전나라 Open API |
| 서비스 | 조리식품의 레시피 DB (`COOKRCP01`) |
| 요청 | `GET https://openapi.foodsafetykorea.go.kr/api/{인증키}/COOKRCP01/json/1/5/RCP_NM={요리 이름}` |
| 인증키 | `js/config.js`의 `API_KEY` (공공데이터 키, 정적 배포라 공개되는 구조 · 한도 초과·유출 시 재발급). 화면·내려받기 파일에는 넣지 않음 |
| 시간 제한 | 5초 (넘으면 실패로 처리) |

## 2. 받아 오는 값

| API 응답 필드 | 우리 레시피 필드 | 뜻 |
|---|---|---|
| `INFO_ENG` | `calories` | 열량(kcal) |
| `INFO_CAR` | `carb` | 탄수화물(g) |
| `INFO_PRO` | `protein` | 단백질(g) |
| `INFO_FAT` | `fat` | 지방(g) |
| `INFO_NA` | `sodium` | 나트륨(mg) |
| `ATT_FILE_NO_MAIN` | `image` | 대표 사진 |
| `RCP_NA_TIP` | `tip` | 저감 조리법 팁 |

## 3. 언제 부르고 어떻게 쓰나

```
레시피 상세 열기
  → 이 브라우저에 저장된 성공 응답(ft_api_responses)이 있으면 → 저장본 사용 (API 다시 안 부름)
  → 없으면 → API 호출
       → 응답의 이름·번호(RCP_SEQ)가 원본과 둘 다 같으면 → 화면에 반영 (값 옆에 'API' 표시)
       → 다르거나 실패하면 → 저장 JSON 원본 유지 + 상세 위쪽에 실패 안내 · 「다시 시도」
  → 성공·실패 모두 ft_api_responses에 기록 (요청 시각, 원인, 원본 응답)
```

- **「다시 시도」**(상세): 저장본을 건너뛰고 새로 호출
- **「API 실시간 연동」**(마이 → 데이터 명세): 식약처 레시피 76건을 4건씩 새로 호출 → 결과를 `ft_api_responses`에 JSON으로 저장 → 이후 상세는 저장본에서 가져옴. 진행 막대 · 성공/실패 수 · 마지막 연동 시각(`ft_api_live_at`) 표시. 하나도 못 받으면 실패 안내를 띄우고 JSON 원본으로 계속
- **「API 응답 JSON 내려받기」**(데이터 명세): 저장된 응답만 따로 `api_responses_YYYYMMDD_HHMMSS.json`으로. 파일 안에 내려받은 시각(`downloadedAt`) 포함, 화면에 마지막 내려받은 시각(`ft_api_export_at`)

## 4. 실패할 때 보여 주는 말

| 원인 (기록) | 화면 문구 |
|---|---|
| 5초 타임아웃 | 식약처 서버 응답이 너무 늦어요 |
| 네트워크 오류 · CORS 차단 | 인터넷 연결이나 식약처 서버 문제로 연결하지 못했어요 |
| 인증키 없음 | API 인증키가 설정되지 않았어요 |
| 이름·번호가 같은 레시피 없음 / 결과 없음 | 식약처 DB에서 같은 레시피를 찾지 못했어요 |
| HTTP 오류 · ERROR 코드 | 식약처 API가 오류를 보냈어요 |

어느 경우든 "영양 정보·사진·팁은 저장된 레시피(JSON 원본)로 보여 드려요" + 「다시 시도」.

## 5. 확인 방법

- 화면: 마이 → 데이터 명세 → 「API 연동 소스 보기」 (요청 주소 · 필드 · 규칙 · 실제 호출 코드)
- 브라우저: F12 → Application → Local Storage → `ft_api_responses`, `ft_api_live_at`, `ft_api_export_at`
- 테스트: `tools/test_integration.py` T08(실패 화면) · T09(내려받기) · T38(소스) · T39(연동 실패) · T41(가짜 응답으로 76건 성공 → 저장본 사용)
