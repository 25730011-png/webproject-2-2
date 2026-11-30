// js/config.js 의 양식. 키를 바꾸려면 config.js의 API_KEY만 수정
const API_KEY = 'YOUR_FOODSAFETYKOREA_KEY';
const SHEET_WEBAPP_URL = ''; // 예: https://script.google.com/macros/s/XXXX/exec
// Firebase 설정 (콘솔 → 프로젝트 설정 → 내 앱 → Config)
const FIREBASE_CONFIG = { apiKey: '...', authDomain: '...', projectId: '...', storageBucket: '...', messagingSenderId: '...', appId: '...' };

// 체험 로그인: true면 계정을 저장하지 않고 로그인 버튼만 누르면 가상 사용자(demo/demo_users.json loginUser)로 로그인. 실제 로그인을 쓰려면 false
const DEMO_LOGIN = true;
