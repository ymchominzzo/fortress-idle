# 무한포성 (fortress-idle)

앱인토스(Apps in Toss) 미니앱으로 내보내는 **무한 스테이지 자동사냥 포트리스**.
탱크가 지형 위에서 포물선 포탄을 자동으로 쏘아 끝없는 웨이브를 잡고, 골드로 강화하고, 막히면 자동 파밍·초월로 성장한다.

![stack](https://img.shields.io/badge/React-19.3.1-blue) ![vite](https://img.shields.io/badge/Vite-7.3.8-purple) ![sdk](https://img.shields.io/badge/apps--in--toss-3.13.0-blue)

## 바로 실행해 보기 (빌드본)

- **플레이 가능한 빌드본**: [`dist/`](dist/) — `index.html`을 정적 서버로 열면 그대로 실행된다.
- **앱인토스 번들**: [Releases · v1.0.0](https://github.com/ymchominzzo/fortress-idle/releases/tag/v1.0.0) 에서 `fortress-idle.ait` 내려받기.

```bash
# 빌드본 로컬에서 열기
npx serve dist        # 또는 python3 -m http.server -d dist 8000
```

## 저장소 구성

| 경로 | 내용 |
| --- | --- |
| `src/` | 게임 소스 — 엔진(`game/engine.ts`)·타입·밸런스(`game/config.ts`)·탄도(`game/math.ts`)·지형(`game/terrain.ts`)·세이브(`game/save.ts`), 토스 SDK 어댑터(`bridge/`), 화면(`components/`, `App.tsx`) |
| `public/assets/` | AI 생성 스프라이트 6종 + 규격·출처 표([`README.md`](public/assets/README.md)) |
| `dist/` | **최종 빌드 산출물** (뮤즈(Muse)가 마감한 버전) — 스프라이트 렌더러 포함 |
| `scripts/sim-check.ts` | 헤드리스 시뮬레이션 검증 (빌드 산출물 아님) |
| `AGENTS.md` | 시니어 코딩 하네스 v2 원문 + 게임·앱인토스 제약 (작업 전 필독) |
| `MUSE_PROMPT.md` | 에이전트 뮤즈(Muse)에게 넘긴 마스터 지시서 |
| `ASSETS.md` | 에셋 규격·출처 표 양식 (AI 생성 표기 규칙) |
| `.agent-memory/` | `TREE.md`(구조 인덱스) · `HISTORY.md`(변경 이력) |

## 개발

```bash
npm install
npm run dev          # http://localhost:5174 (일반 브라우저 = 모의 광고/결제)
npm run build        # tsc --noEmit && vite build  → dist/
npm run verify:sim   # 헤드리스 시뮬레이션 24개 체크 (Canvas 스텁 + Node)
npx ait build        # fortress-idle.ait 번들
```

- 브라우저에서 열면 `localStorage`에 저장되고, 광고·결제는 **모의**로 성공한다(개발용).
- 토스 앱 WebView에서는 `@apps-in-toss/web-framework` SDK가 자동으로 잡혀 실광고·실결제 경로를 탄다.
  단, `src/game/config.ts`의 `AD_GROUPS` / `IAP_SKUS`가 콘솔 발급값이 아니면 **`unsupported`로 안전하게 실패**한다.

## ⚠️ `src/`와 `dist/`의 관계

이 저장소의 `dist/`는 **뮤즈(Muse)가 마감한 최종 빌드**이고, `src/`는 그 이관 직전의 **뼈대 버전**이다
(스프라이트 로더·확장 콘텐츠가 `src/`에는 아직 없다). 따라서:

- 지금 `npm run build`를 돌리면 `dist/`가 **뼈대 버전 결과로 덮어써진다.** 최종 빌드본을 보존하려면 먼저 백업할 것.
- 최종 빌드본의 소스는 아직 이 저장소에 들어와 있지 않다. 소스 확보 후 `src/`를 갱신하는 것이 다음 할 일이다.

## 지금 되는 것 (뼈대 `src/` 기준)

| 영역 | 상태 |
| --- | --- |
| 무한 스테이지 · 웨이브 · 보스(마지막 웨이브) | 동작 |
| 자동 조준 포격 (바람·중력·언덕 회피·근거리 파워 보정) | 동작 |
| 수동 드래그 조준 → 치명타 2배 | 동작 |
| 높이맵 지형 파괴(분화구) | 동작 |
| 정체 시 자동 파밍 → 도전 웨이브 복귀 | 동작 |
| 업그레이드 6종 · 영구 강화 2종 · 초월(환생) | 동작 |
| 탄종 4종(일반/다연장/유도/핵탄) 해금 | 동작 |
| 세이브·복원, 오프라인 보상(최대 8시간, 광고 2배) | 동작 |
| 보상형 광고 훅(오프라인 2배·골드·수리) | 훅 + 모의 동작, **실지면 미등록** |
| IAP 훅(스타터팩·광고 제거) | 훅 + 모의 동작, **실상품 미등록** |
| 스프라이트 에셋 | `public/assets/` 6종 + 최종 빌드에 렌더러 포함 |

## 에셋·AI 생성 표기

`public/assets/`의 스프라이트 6종(탱크·그런트·포탑·보스·폭발 시트·하늘 배경, 총 738,574 bytes)은
**AI로 생성한 이미지**다. 규격·출처는 [`public/assets/README.md`](public/assets/README.md) 참고.
앱인토스 서비스 오픈 정책(2-4)에 따라 앱의 설정/정보 화면에도 `AI 생성` 표기를 남긴다.

- 런타임 외부 API 호출 없음, 상대경로 `./assets/...` 로드, 로드 실패 시 Canvas 도형 폴백.

## 콘솔 작업 후 바꿔야 하는 값

1. `apps-in-toss.config.ts` → `appName` (콘솔 등록 후 **변경 불가**)
2. `src/game/config.ts` → `AD_GROUPS.rewarded`, `IAP_SKUS.starter`, `IAP_SKUS.adFree`

## 설계 메모

- **스테이지 상한 없음**: 난이도는 `ENEMY.hpGrowth` 지수 곡선, 성장은 업그레이드·초월·영구강화로 계속 열린다.
- **세이브는 순수 JSON**: 서버·DB가 없다. `SAVE_VERSION`으로 스키마를 관리하고 `normalizeState()`가 마이그레이션한다.
- **렌더 예산**: 390×800 CSS px · DPR ≤ 2 · 파티클/텍스트/포탄 풀링 · 배경 오프스크린 1회 생성 · React는 8~10Hz 스냅샷만.
- **브리지는 던지지 않는다**: 모든 실패는 `{status: 'unsupported' | 'failed' | 'canceled'}`로 돌려 화면이 살아남는다.
