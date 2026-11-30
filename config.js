// 식약처 식품안전나라 Open API 인증키 (조리식품의 레시피 DB, COOKRCP01)
// 발급·관리: https://www.foodsafetykorea.go.kr/api/openApiInfo.do?menu_grp=MENU_GRP31&menu_no=661&show_cnt=10&start_idx=1&svc_no=COOKRCP01
// GitHub Pages는 정적 사이트라 이 파일이 그대로 배포됨 = 키가 공개됨. 공공데이터 키(일일 호출 한도만 있음)라 감수하는 한계이며,
// 유출·한도 초과 시 위 페이지에서 재발급 후 여기만 바꾸면 됨. 유료 API나 개인정보 API에는 이 구조를 쓰지 않음.
const API_KEY = '952021f2646447be9c0b';

// 선택: Google Sheets 기록용 Apps Script 웹앱 URL (Apps Script 웹앱 배포 후 붙여넣기). 비우면 기록 안 함
const SHEET_WEBAPP_URL = '';

// Firebase (심화: 아이디·비밀번호 로그인 + 닉네임, 이메일 없음). 콘솔 → 프로젝트 설정(톱니바퀴) → 내 앱 → SDK 설정 및 구성 → 'Config' 값을 그대로 붙여넣기
// 비워 두면 LocalStorage 로그인으로 동작. 이 값은 공개돼도 되는 값 — 보안은 Firestore 규칙(tools/firestore.rules)이 막음
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCWwR2-BAld5ihRen9BNHil-nGbQYHFHZU",
  authDomain: "fridge-raid-8fcd2.firebaseapp.com",
  projectId: "fridge-raid-8fcd2",
  storageBucket: "fridge-raid-8fcd2.firebasestorage.app",
  messagingSenderId: "909168118419",
  appId: "1:909168118419:web:79f0629d6fd58c7db7db66"
};

// 체험 로그인: true면 계정을 저장하지 않고 로그인 버튼만 누르면 가상 사용자(demo/demo_users.json loginUser)로 로그인. 실제 로그인을 쓰려면 false
const DEMO_LOGIN = false;
