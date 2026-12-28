# CLAUDE.md

입시 결과 조회 도우미 — 교사용, 서버 없는 React 18 + TypeScript + Vite + Tailwind v4 SPA. UI 문구는 한국어로 유지.

## 명령어
- `npm run dev` / `npm run build` (build 가 `tsc --noEmit` 포함) / `npm run typecheck`
- 테스트 스위트 없음. 변경 후 Playwright 로 `vite preview` 를 띄워 직접 확인.

## 구조
- `src/App.tsx`: 잠금 상태(setup/locked/unlocked), 암호화 금고 데이터(`VaultData`), 대학 조회 주소, 설정을 모두 보유.
- `src/lib/crypto.ts`: PBKDF2 → AES-GCM. 학생 정보는 반드시 암호화된 상태로만 localStorage(`admchk_vault_v1`)에 저장.
- `src/lib/excel.ts`: ExcelJS(동적 import)로 읽기/쓰기, 열 자동 매핑(`guessMapping`). 읽기 순서: 형식 진단 → ExcelJS → docProps 제거 후 ExcelJS → `sheetSources.ts`의 예비 해석기(`readXlsxLite`).
- `src/lib/mergeImport.ts`: 불러오기 '기존 목록에 추가·보완' 모드(교체 모드는 `buildImport`). 학생은 이름(`nameKey`: 공백·괄호 무시)+생년월일(없으면 핸드폰·유일한 동명)으로 찾고, 이름은 같은데 생년월일이 다르면 '확인 필요'로 선생님이 고름(이름이 같은 학생으로 모두 합치기 버튼). '기존 학생만 보완'(목록이 있으면 기본 켜짐)은 목록에 없는 학생을 건너뜀(건너뜀 목록에서 [추가] 가능). 새 원서는 체크칸으로 하나씩 뺄 수 있음(`AppDecision` 'skip'). 원서는 같은 학생·같은 대학(`sameUniv`, 줄임말·캠퍼스)·같은 모집단위(공백·학과/학부·전형 무시) 또는 수험번호로 찾음. 같은 원서는 결과·메모·등록을 건드리지 않고 빈칸만 채우며, '더 자세한 값'(새 값이 기존 값을 포함하고 더 긺) 바꾸기는 선택. 동명이인·애매한 원서는 `MergePreview` 에서 선생님이 고름. 대학명이 바뀌면 App 이 대학 정보(조회 주소 등)를 새 이름으로 복사.
- 링크 고치기: `components/UnivLinksEditor.tsx`(조회·입학처·시행계획, 직접 고친 주소 > 내장 기본, [기본으로 되돌리기]). [대학 정보] 카드와 대학 일정 창(`UnivScheduleModal`, 조회 목록 [조회 ↗] 옆 ✎ 는 `OpenScheduleContext(univ, { links: true })`로 링크 칸을 펼쳐서 엶)에서 씀.
- `src/lib/sheetSources.ts`: 파일 형식 진단(DRM·암호·xls·HTML·CSV), 붙여넣기/CSV(`parseDelimited`), NEIS 웹 형식 .xls(`parseHtmlTables`), 머리글 탐지(`gridToSheet`). 학교 업무용 PC의 문서보안(DRM) 파일은 브라우저에서 읽을 수 없어 붙여넣기로 우회.
- `src/lib/autofill.ts`: 자동입력 코드 인코딩 + 북마클릿. `admchkAutofill` 함수는 `toString()` 으로 북마클릿이 되므로 외부 참조 금지.
- 결과는 `Application.history`(시간순 `ResultEntry` 배열, 마지막이 현재 상태)가 원본이고, `status/waitNo/round/checkedAt` 은 `withHistory()` 로 계산되는 값. 결과 기록은 `recordResult()`(이전 기록 보존, 30분 안 재기록은 고침), 취소는 `undoLast()`. 예전 데이터(version 1, 차수별)는 `migrateVault()` 가 차수 순으로 정렬해 version 2 로 변환.
- 대학 조회 주소(`admchk_universities_v1`), 일정(`admchk_schedule_v1`), 설정은 개인정보가 아니므로 평문 저장.
- `src/data/univDirectory.ts`: 내장 4년제 대학 목록(입학처·시행계획 링크). 대학명 매칭은 `lib/univLookup.ts`의 `findUniversity`/`resolveUniv`(캠퍼스·줄임말 처리).
- `src/lib/neis.ts`: NEIS 진학결과 입력 양식 변환(`toNeisRow`: 최종결과·불합격사유·최초후보순위=처음 예비번호·등록여부 자동), 점검(`neisCheck`=양식의 저장점검 수식), 내보내기(`exportNeis`: 드롭다운·조건부서식·표준코드 시트). 수시 원서만, 비고 열은 항상 빈칸(앱 메모는 개인정보라 내보내지 않음). 1단계 결과는 `setStage1()`(1단계 불합격이면 결과도 불합격 기록, 1단계 합격은 최종 결과와 무관). 모집단위에서 학과명만 남기고 나머지는 모두 세부유형으로: `lib/splitMajor.ts`(`splitMajor`, 기존 세부유형엔 `mergeTrack`로 덧붙임)(불러오기 자동, NEIS 창 미리 보기 후 적용). 편집 창은 `components/NeisModal.tsx`.
- `components/TodayView.tsx`: 오늘 일정은 현재 시각 기준(1분마다 갱신)으로 시각이 지난 일정(오늘 하루짜리·시각 있음)을 아래 접힌 '이미 지난 오늘 일정'으로 내림. 같은 대학 원서는 다가오는 첫 일정에 한 번만(없으면 가장 최근 지난 일정에), 내일 일정은 원서 없이 간단히, 7일 안의 마감은 6개까지(+더 보기).
- `src/lib/insights.ts`: 등록 대학·정시 규칙 경고(`studentInsight`)와 진학 실적 집계(`computeStats`). 모집 시기는 `admTypeOf()`(없으면 수시).
- `src/data/commonSchedule.ts`: 전국 공통 일정. `src/data/univSchedule.ts`: 대학별 기본 일정(합격자·1단계·충원 발표, 면접·논술·실기; 수시 일정 달력 엑셀의 '일정목록' 시트에서 변환). `src/data/univWaitlist.ts`: 12월 충원(추가)합격 발표·등록 마감·전화 충원 일정(대구·경북·수도권 정리 자료, 도우미 함수 `pass/due/phone/end` 로 작성; 기존 일정 id 가 바뀌지 않게 `UNIV_SCHEDULE` 뒤에 붙음). `src/data/univWaitlistAll.ts`: 전국 4년제·전문대 충원 발표 일정(정리 HTML의 데이터에서 생성, univWaitlist 에 있는 대학은 제외, 캠퍼스는 내장 목록 이름 하나로 묶음). 전문대는 내장 목록에 없어 `JUNIOR_COLLEGES` + `univLookup.juniorCollegeOf()` 로 이름 매칭(비슷한 4년제로 잘못 찾지 않게 `resolveUniv` 가 먼저 확인). `lib/builtinSchedule.ts` 가 학생 지원·등록 대학에 맞춰 화면용 일정(`builtin: true`, 저장하지 않음)으로 만들고, 숨김은 `UniversityInfo.hiddenBuiltin`. 학년도가 바뀌면 data 폴더 파일들을 갱신.

## 원칙
- 학생 개인정보를 외부로 전송하는 코드를 추가하지 말 것. 배포 빌드의 CSP(`vite.config.ts`)는 `connect-src 'none'`.
- `base: '/admission-checker/'` (GitHub Pages).
