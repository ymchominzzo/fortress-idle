# TREE.md — 무한 포트리스 구조 인덱스

> 시니어 코딩 하네스 v2의 **Index 1~5**. 여기 적힌 값은 코드에서 실제로 확인한 것만 적는다.
> 구조를 바꾸면 같은 커밋에서 이 파일을 함께 고치고, 변경 이유는 `HISTORY.md`(Index 6)에 남긴다.

- 갱신 기준: 2026-12-16 / 저장 스키마 `SAVE_VERSION = 3`
- 스택: React 19.3.1 · TypeScript 5.9.3 · Vite 7.3.8 (SPA, SSR 없음) · `@apps-in-toss/web-framework` 3.13.0

---

## Index 1 — 데이터 스키마 (서버 DB 없음 · 로컬 세이브가 유일한 저장소)

서버·DB·API가 없는 단일 기기 게임이다. "DB"에 해당하는 것은 `localStorage`(브라우저) 또는 토스 `Storage`(앱)에 저장되는 **JSON 한 덩어리**다.

| 항목 | 값 |
| --- | --- |
| 저장 키 | `fortress-idle:save:v3` (`src/game/save.ts`의 `STORAGE_KEY`, 브리지도 같은 키) |
| 포맷 | `JSON.stringify(GameState)` — 순수 데이터만. 캔버스/객체 참조 금지 |
| 버전 | `GameState.version` = `SAVE_VERSION`(3) |

### GameState 필드 (타입은 `src/game/types.ts`)

| 필드 | 타입 | 의미 | 무결성 규칙 |
| --- | --- | --- | --- |
| `version` | number | 스키마 버전 | `normalizeState`가 항상 현재 값으로 덮어씀 |
| `stage` | number | 현재 도전 스테이지 (무한, 상한 없음) | ≥ 1 |
| `wave` | number | 스테이지 내 웨이브 | ≥ 1, `wavesPerStage(stage)` 이하 |
| `waveKills` | number | 이번 웨이브 처치 수 | ≥ 0, `enemiesPerWave(stage)` 이하 |
| `gold` | number | 이번 런 화폐 (초월 시 0) | ≥ 0, 정수 |
| `parts` | number | 영구 부품 (초월해도 유지) | ≥ 0, 정수 |
| `prestigeCount` | number | 초월 횟수 | ≥ 0 |
| `offlineTimestamp` | number | 마지막 저장 epoch ms | 오프라인 보상 기준, 저장 직전 갱신 |
| `tankStats` | `TankStats` | 파생 스탯 캐시 (damage/fireInterval/speed/blastRadius/critMultiplier/hp/hpMax/hpRegen) | `recomputeStats()`가 업그레이드에서 재계산. `hp ≤ hpMax` |
| `ammoSlots` | `AmmoSlot[]` | 탄종 4종 해금 상태 | `AMMO[id].unlockStage ≤ bestStage` |
| `selectedAmmo` | `AmmoId` | 선택 탄종 | 잠긴 탄종이면 `standard`로 강제 |
| `upgrades` | `Record<UpgradeId, number>` | 런 업그레이드 6종 레벨 | 초월 시 0으로 리셋 |
| `permanent` | `Record<PermanentId, number>` | 영구 강화 2종(power/greed) | 부품으로 구매, 초월해도 유지 |
| `bestStage` | number | 역대 최고 스테이지(영구) | 탄종 해금 기준 |
| `runBestStage` | number | 이번 런 최고 스테이지 | 초월 보상 계산 기준 |
| `totalKills` | number | 누적 처치 | 통계 |
| `totalPlayMs` | number | 누적 플레이 시간 | 5초 저장 주기마다 +5000 |
| `adFree` / `starterPack` | boolean | IAP 보유 | 결제 성공 시에만 true |
| `autoFarm` | boolean | 자동 파밍 루프 사용 | 기본 true |
| `soundOn` | boolean | 사운드 설정(에셋 단계에서 사용) | 기본 true |

### 마이그레이션 규칙
- 필드를 추가하면 `createInitialState()` + `normalizeState()` 양쪽에 기본값을 넣고 `SAVE_VERSION`을 올린다.
- `normalizeState()`는 **모르는 필드를 버리고**, 범위를 벗어난 값을 클램프한다. 손상된 JSON은 새 게임으로 대체한다.
- `tankStats`는 저장값을 그대로 믿지 않고 `recomputeStats()`가 다시 계산한다(저장값은 화면 표시용 캐시).

---

## Index 2 — 코드·파일 인덱스

```
fortress-idle/
├─ AGENTS.md                  시니어 코딩 하네스 v2 원문 + [Game & Apps-in-Toss Constraints]
├─ MUSE_PROMPT.md             뮤즈(Muse)에게 그대로 붙여넣는 마스터 지시서
├─ README.md                  실행·빌드·검증·스텁 범위
├─ index.html                 SPA 진입점, viewport-fit=cover(세이프 에어리어)
├─ vite.config.ts             base './'(정적 호스팅), assetsInlineLimit 0, alias '@' → src
├─ apps-in-toss.config.ts     appName 'fortress-idle', permissions [], 몰입형 내비바, webBundleDir 'dist'
├─ scripts/sim-check.ts       헤드리스 시뮬레이션 검증(Canvas 스텁) — `npm run verify:sim`
├─ ASSETS.md                  에셋 규격·출처·AI 생성 표기 표 (Index 4의 표기 의무와 연결)
├─ public/assets/             (예정) 큐가 뽑은 스프라이트/타일/이펙트. 지금은 .gitkeep만
├─ src/
│  ├─ main.tsx                createRoot + StrictMode
│  ├─ App.tsx                 부트스트랩(브리지·세이브·엔진), 액션 배선, 오프라인/토스트/탭 상태
│  ├─ index.css               HUD·독·오버레이 스타일, safe-area padding
│  ├─ bridge/
│  │  ├─ types.ts             Bridge·StoragePort·PurchaseOutcome 계약
│  │  ├─ tossBridge.ts        토스 SDK 어댑터 (동적 import, IAA·IAP·Storage·haptic)
│  │  ├─ browserBridge.ts     개발용 (localStorage + 모의 광고/결제)
│  │  └─ index.ts             환경 자동 분기(getBridge) — 토스 표식 없으면 browser
│  ├─ game/
│  │  ├─ types.ts             GameState·HudSnapshot·AmmoSpec·UpgradeSpec·EngineEvent
│  │  ├─ config.ts            밸런스 상수·탄종 4종·업그레이드 6종·영구강화 2종·IAP/AD ID
│  │  ├─ math.ts              clamp/mulberry32/hashSeed, solveLaunchAngles(바람·중력 반영 각도)
│  │  ├─ terrain.ts           높이맵(132열) 생성·지형 파괴(carveTerrain)·path 생성
│  │  ├─ engine.ts            GameEngine: 고정 스텝 루프, 자동조준·발사, 웨이브/보스, 파티클, 렌더
│  │  └─ save.ts              초기 상태·정규화·오프라인 보상·숫자 포맷
│  └─ components/
│     ├─ Hud.tsx              상단 HUD(스테이지·웨이브·골드·부품·바람·DPS·체력·모드)
│     ├─ Panels.tsx           하단 독(탄종 선택, 강화/초월/상점 탭)
│     └─ Overlays.tsx         토스트, 오프라인 보상 카드, 결제·광고 대기 카드
└─ .agent-memory/             TREE.md(이 파일) · HISTORY.md(Index 6)
```

### 핵심 심볼 대응
| 심볼 | 위치 | 책임 |
| --- | --- | --- |
| `GameEngine` | `src/game/engine.ts` | 시뮬레이션 + 렌더 + 저장 상태 소유. 화면은 스냅샷만 받는다 |
| `engine.start()` / `destroy()` | `engine.ts` | rAF 루프 시작/정리, ResizeObserver·포인터 리스너 해제 |
| `engine.purchaseUpgrade/purchasePermanent/prestige/selectAmmo` | `engine.ts` | 상태 변경의 유일한 통로(모두 `persist()` 호출) |
| `engine.applyGoldBurst/applyRepair/grantReward` | `engine.ts` | 보상형 광고·오프라인 보상 지급 |
| `engine.quoteUpgrade/quotePermanent/canPrestige` | `engine.ts` | UI가 쓰는 가격·가능 여부 조회 |
| `snapshot(): HudSnapshot` | `engine.ts` | React가 읽는 읽기 전용 뷰 (8~10Hz) |
| `solveLaunchAngles` | `src/game/math.ts` | 저각·고각 후보 해. 사거리 밖이면 빈 배열 |
| `createTerrain/carveTerrain/surfaceAt` | `src/game/terrain.ts` | 지형 생성·파괴·높이 조회 |
| `normalizeState/computeOffline` | `src/game/save.ts` | 세이브 정규화, 오프라인 보상(최대 8시간) |
| `getBridge()` | `src/bridge/index.ts` | 환경별 브리지 1회 결정 |

---

## Index 3 — 인증·권한 연결

인증 계층이 없다(로그인 없음, 서버 없음). 대신 **기기 권한**과 **플랫폼 게이트**를 연결한다.

| 진입 | 게이트 | 소비자 | 비고 |
| --- | --- | --- | --- |
| 앱 실행 | 토스 네이티브 표식(`__appsInToss`, `__appsInTossConstants`) | `isTossEnvironment()` → `createTossBridge` | 표식 없으면 `browserBridge`(모의) |
| SDK 로드 | `import('@apps-in-toss/web-framework')` 동적 import 성공 | `loadTossSdk()` | 실패 시 null → 브라우저로 폴백 |
| 기기 권한 | `apps-in-toss.config.ts` `permissions: []` | (없음) | 카메라·위치·연락처 미사용 |
| 보상형 광고 | `Ads.loadFullScreenAd.isSupported()` ∧ 지면 ID가 placeholder가 아님 | `showRewardedAd()` | 미지원·미등록이면 `unsupported` 반환, 화면은 토스트 |
| IAP | `IAP.createOneTimePurchaseOrder.isSupported()` ∧ SKU가 placeholder가 아님 | `purchaseStarterPack/adFree()` | 실패·취소 모두 `PurchaseOutcome`으로 |
| 저장 | `Storage.getItem/setItem` (토스) / `localStorage` (브라우저) | `StoragePort` | 실패는 다음 5초 저장 주기에 재시도 |
| 햅틱 | `Device.triggerHaptic` | `Bridge.haptic()` | 미지원 기기 무시 |

원칙: 브리지 메서드는 **절대 throw하지 않고 결과 객체**를 돌려준다. 화면이 예외로 죽으면 안 된다.

---

## Index 4 — 설정·시크릿·외부 계약

| 항목 | 값 / 위치 | 소비자 |
| --- | --- | --- |
| `appName` | `fortress-idle` (`apps-in-toss.config.ts`) — 콘솔 등록 후 변경 불가 | `ait build` → intoss:// 스킴 ID |
| `webBundleDir` | `dist` | `ait build` |
| `permissions` | `[]` | 토스 권한 심사 |
| 내비게이션 바 | `withBackButton: true`, `withTitle: false`, `transparentBackground: true`, `theme: 'dark'` | WebView |
| `webView` | pullToRefresh off, overScroll 'never', bounces false, inline media 허용 | WebView |
| Vite `base` | `'./'` | 정적 호스팅 상대경로 |
| SDK 버전 | `@apps-in-toss/web-framework` **3.13.0** | `package.json` |
| 광고 지면 | `AD_GROUPS.rewarded = 'ait-adgroup-REPLACE_ME'` (**미등록**) | `bridge/tossBridge.ts` |
| IAP SKU | `IAP_SKUS.starter / adFree = 'ait-sku-REPLACE-*'` (**미등록**) | `bridge/tossBridge.ts` |
| 시크릿 | **없음** — 서버·API 키·PG 키를 쓰지 않는다 | — |
| 중력 | `GRAVITY = 620` px/s² (390px 기준) | `engine.ts`, `math.ts` |
| 바람 | `WIND_MAX = 58`, `WIND_PERIOD = 14s` | `engine.ts` |
| 정체 판정 | `STUCK_SECONDS = 22` | `engine.ts` |
| 오프라인 상한 | `OFFLINE_CAP_HOURS = 8` | `save.ts` |
| 저장소 | 브라우저 `localStorage` / 토스 `Storage` | `bridge/*` |

**미등록 ID 규칙**: 문자열에 `REPLACE`가 들어 있으면 실제 호출하지 않고 `unsupported`로 떨어진다. 콘솔 발급값으로 바꾸는 순간부터 실광고·실결제가 동작한다.

---

## Index 5 — 워크플로우 트리

```
① 부팅
   index.html → main.tsx → App
   → getBridge() [토스 표식? → SDK 동적 import → tossBridge : browserBridge]
   → storage.load() → normalizeState() → computeOffline()
   → new GameEngine(canvas, state, {snapshot, event, persist}) → engine.start()
   → setSnap(engine.snapshot()) → HUD/Dock 렌더

② 자동사격 (매 프레임)
   rAF → frame() → 고정스텝 step()
   → autoFire(): repairTimer? manual? fireTimer?
     → pickTarget(): 남은 HP 최소(+거리 타이브레이크)
     → muzzle() [지형 파묻힘 보정] → dx/dy
     → 파워 결정(근거리 45° 사거리 맞춤) → solveLaunchAngles()
        → pathClear()로 저각→고각 선택 → fire(angle, power, crit=false)
   → updateShells(): 바람·중력 적분 → 적 충돌/지면 충돌 → explode()
     → carveTerrain() + 파티클 + 화면 흔들림 + 범위 피해(거리 감쇠)

③ 웨이브·스테이지 진행
   updateSpawning() [0.45s 간격, 마지막 웨이브에 보스]
   → killEnemy(): gold/parts/waveKills++ → timeSinceKill=0
   → step(): waveKills ≥ waveTarget ∧ 적 없음 → advanceWave()
      ├ push: wave+1 / 마지막 웨이브면 스테이지 보너스 → stage+1 → bestStage/unlockAmmo → 지형 재생성
      └ farm: 2웨이브 채우면 switchToPush(pushWave 복귀)

④ 정체 → 자동 파밍
   step(): mode=push ∧ autoFarm ∧ timeSinceKill>22s ∧ stage>3 → switchToFarm()
   → farmStage = runBestStage-2, pushWave 보존, 지형 재생성
   → 파밍 2웨이브 → switchToPush() (도전 웨이브 이어서)

⑤ 성장·초월
   Dock 강화탭 → engine.purchaseUpgrade(id) → gold 차감 → recomputeStats() → persist()
   Dock 초월탭 → engine.canPrestige() → engine.prestige()
      → stage 1·gold 0·upgrades 0·runBestStage 1, parts += prestigeGain, prestigeCount++
   초월탭 영구강화 → engine.purchasePermanent('power'|'greed') → parts 차감 → recomputeStats()

⑥ 오프라인 보상
   부팅 → computeOffline(state) (60초 이상 경과 시, 최대 8시간)
   → OfflineCard: [그냥 받기] → engine.grantReward(gold, parts)
                   [광고 2배]   → bridge.showRewardedAd('offline_double') rewarded → 2배 지급

⑦ 광고·결제
   Shop → actions.ad('gold_burst'|'revive') → bridge.showRewardedAd()
        → rewarded → engine.applyGoldBurst() / engine.applyRepair()
   Shop → actions.purchase('starter'|'adfree') → bridge.purchase*()
        → success → engine.grantStarterPack() / grantAdFree()

⑧ 저장
   engine.persist() (5초·구매·초월·스테이지 돌파 시) → onPersist → bridge.storage.save(JSON)
   App: pagehide / visibilitychange(hidden) → engine.getState() → 즉시 저장
```

### 하네스 Index 7 — 사후 정리(데드코드)
- 이 파일에 적힌 파일·심볼이 실제 코드와 다르면 그 자체가 드리프트다. **코드를 지우면 여기서도 지운다.**
- `src`에서 참조 0인 파일·export는 삭제 전 `grep -rn`으로 확인하고, 삭제 사실을 `HISTORY.md`에 남긴다.
- `dist/`, `*.ait`, `node_modules/`는 산출물이며 손으로 고치지 않는다.
