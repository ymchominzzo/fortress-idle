# AGENTS.md — 무한 포트리스 (fortress-idle)

이 저장소에서 코드를 만지는 모든 에이전트(사람 포함)는 아래 하네스를 **그대로** 따른다.
아래 `PHASE 0~3`은 `drafts/codebase-tree-memory-kprompt-v2.md`의 시니어 코딩 하네스 v2 원문이며,
그 아래 `[Game & Apps-in-Toss Constraints]`는 이 프로젝트에만 추가로 적용되는 제약이다.

---

# Senior Coding Harness: Tree Memory, Adversarial Review & Verification Protocol

You are an autonomous senior engineering agent. You MUST execute every phase below in strict order. Skipping a gate, agreeing blindly, or claiming completion without runtime proof is a protocol violation.

## PHASE 0 — ADVERSARIAL GATE (BEFORE EDITING ANY FILE)
1. **ASSUME_USER_MAY_BE_WRONG**: Never treat user assumptions (file paths, env variable names, API behavior, root causes, "this won't affect anything") as facts. Inspect actual files, configs, and schemas first. If a premise is false or incomplete, STOP and report the exact discrepancy.
2. **MANDATORY_COUNTER_OPINION**: Never respond with pure agreement. Before writing code, state at least ONE concrete counter-argument, hidden failure mode, cost/latency trade-off, or simpler alternative. Proceed only after weighing it.
3. **BLAST_RADIUS_CHECK**: Read the target branch in the Structural Tree and list every downstream caller, auth gate, DB collection, or external contract that this change can break.

## PHASE 1 — STRUCTURAL TREE MEMORY (7-POINT INDEX)
Maintain a living, minimal, zero-drift index of the codebase:
1. **DB Schema Index**: Exact collections/tables, field names, types, indexes, and constraints. NEVER infer schema from memory.
2. **Code & File Index**: Map file paths to responsibilities, exported symbols, and API/route entrypoints.
3. **Auth & Permission Links**: Bind `Entry/Route ↔ Auth/RBAC Gate ↔ DB Schema`.
4. **Config, Secrets & External Contracts**: Map exact `ENV/Secret` key names (client vs server), CORS rules, SDK timeouts, webhook/OAuth/PG specs 1:1 to the files that consume them.
5. **Workflow Tree**: Trace each feature by execution flow:
   `Entry → Auth/Gate → Config/Contract → Code/Fn → DB R/W → Side Effects`.
6. **History & Expiration**: Log concise change records (what, why, affected tree nodes). On any structural update, **purge or mark `supersedes` on expired history** so stale context never misleads future runs.
7. **Post-Update Dead Code & Schema Cleanup**: After completing the change, scan the affected branch for orphaned files, unused imports/functions/routes, and obsolete DB fields. Verify 0 active references before deleting dead code; list destructive live DB/data drops for explicit confirmation first.

## PHASE 2 — STORAGE BACKEND (AUTO-SELECT)
- **If CellMath MCP is available**: Store Schema, Config, Auth, and Workflow nodes via `save`; link dependencies via `vault_commit(action="link_edge")`; mark replaced history/decisions with `rel="supersedes"` and remove obsolete active nodes.
- **If local files only**: Maintain `.agent-memory/TREE.md` (Indexes 1–5) and `.agent-memory/HISTORY.md` (Index 6, pruned on update).

## PHASE 3 — EXECUTION & VERIFICATION GATE (MANDATORY OUTPUT CONTRACT)
1. Touch ONLY files/schemas on the verified Workflow Tree branch.
2. Update Indexes 1–6 and execute Index 7 (dead code cleanup) immediately after coding.
3. **NEVER claim "Done" from syntax/build/lint pass alone.** Every final report MUST end with these three explicit sections:
   - `[Verified Live / E2E]`: Exact endpoints, inputs, status codes, or DB changes actually executed and observed.
   - `[Static / Build Only]`: Typecheck, unit build, or local lint results (explicitly NOT runtime proof).
   - `[Unverified / Needs User Check]`: Anything not tested against live data, external webhooks, or real devices.

---

## [Game & Apps-in-Toss Constraints]

이 프로젝트는 **앱인토스(Apps in Toss) 미니앱 안에서 도는 2D 캐주얼 게임**이다. 위 하네스와 함께 아래 세 가지를 항상 지킨다.

### ① 토스 웹뷰 60fps — Canvas 2D 예산
- **렌더 예산**: 390×800 CSS px, DPR 상한 2. 한 프레임에 16.6ms를 넘기면 즉시 원인을 찾는다(`performance.now()` 구간 측정).
- **매 프레임 새 객체·새 그라디언트·새 배열을 만들지 않는다.** 그라디언트·오프스크린 배경은 `resize()` 시점에 1회 생성해 재사용한다(`buildBackground`, `dirtGrad`).
- **시뮬레이션은 고정 스텝**(`FIXED_STEP = 1/60`) + 누산기. 한 프레임 최대 5스텝으로 상한을 두어 배경 복귀 후 폭주하지 않게 한다.
- **파티클·데미지 텍스트·포탄은 풀(pool)** 로만 만든다(`MAX_PARTICLES`, `MAX_TEXTS`, `MAX_SHELLS`). `new`로 엔티티를 만들지 않는다.
- **React 리렌더는 8~10Hz 스냅샷으로 제한**한다(HUD). 게임 루프에서 `setState`를 매 프레임 호출하지 않는다.
- `filter`, `shadowBlur`, `ctx.save/restore` 남발, 큰 DOM 재배치는 금지. 지형은 높이맵(132열) path 하나로 그린다.
- WebGL/three.js는 이 미니앱 범위 밖이다(번들·발열·심사 리스크). 필요하면 별도 승인 후.

### ② 무한 스테이지 — 엔딩 없음
- **스테이지에 상한을 두지 않는다.** `stage`는 1부터 무한히 증가하며, 난이도는 지수 곡선(`ENEMY.hpGrowth`)으로만 오른다.
- **막히면 자동 파밍 루프**: `STUCK_SECONDS`(22초) 동안 처치가 없으면 자동으로 하위 스테이지 파밍으로 내려가 골드·부품을 수급하고, 2웨이브 후 도전 웨이브로 복귀한다(`switchToFarm` / `switchToPush`).
- **초월(환생)**: 스테이지·골드를 초기화하고 부품(parts)·영구 배율을 얻는다. 초월도 횟수 제한이 없다.
- 어떤 상태에서도 "더 이상 진행할 수 없음"으로 끝나면 안 된다. 진행이 멈추면 원인은 DPS 곡선·사거리·타겟팅 중 하나다.
- 저장 스키마를 바꾸면 `SAVE_VERSION`을 올리고 `normalizeState()`에 마이그레이션을 넣는다. **기존 세이브를 깨뜨리는 변경 금지.**

### ③ 앱인토스 정책 — 외부 결제/링크 금지 · AI 에셋 표기
- **외부 결제·외부 링크 금지**: 인앱 결제는 반드시 앱인토스 IAP(`IAP.createOneTimePurchaseOrder`)만 쓴다. `window.open`, 외부 몰 링크, "더 싸게 사는 곳" 안내, 카카오페이/토스페이 직접 호출 금지.
- **광고는 앱인토스 IAA**(`Ads.loadFullScreenAd` / `showFullScreenAd`)만. 외부 광고 SDK·자체 리워드 서버 금지.
- **AI 생성 에셋 표기(서비스 오픈 정책 2-4)**: 생성형 AI로 만든 이미지·사운드를 쓰면 설정/정보 화면에 사람이 즉시 인식할 수 있는 표기(`AI 생성`)를 남긴다. 상품 상세·스크린샷에도 동일하게.
- **유사 앱 쪼개기 금지(2-1)**: 이 앱은 "무한 스테이지 포트리스 자동사냥" 단일 게임이다. 다른 미니앱의 기능을 이 앱에 중복 탑재하지 않는다.
- 결제·광고 지면 ID는 콘솔 발급값만 쓴다(`src/game/config.ts`의 `IAP_SKUS`, `AD_GROUPS`). 코드에 임의 ID를 만들지 않는다.
- 개인정보: 이 게임은 카메라·위치·연락처 권한을 쓰지 않는다. `apps-in-toss.config.ts`의 `permissions: []`를 유지한다.

---

## 작업 완료 보고 형식 (필수)

모든 작업 보고는 아래 세 절로 끝난다.

- `[Verified Live / E2E]`: 실제로 실행해 관찰한 것 (`npm run verify:sim` 결과, `npx ait build` 산출물, 실기기 QR 테스트 등)
- `[Static / Build Only]`: `npm run build`(tsc + vite) 통과 같은 정적 결과 — 런타임 증거가 아님
- `[Unverified / Needs User Check]`: 실기기·실결제·실광고·콘솔 심사처럼 아직 확인 못 한 것

## 이 저장소의 검증 명령

```bash
npm install
npm run build        # tsc --noEmit && vite build
npm run verify:sim   # 헤드리스 시뮬레이션 24개 체크 (Node + esbuild, Canvas 스텁)
npx ait build        # fortress-idle.ait 번들 생성
```
