import { AMMO, AMMO_ORDER, PERMANENTS, PERMANENT_ORDER, PRESTIGE_BONUS, UPGRADES, UPGRADE_ORDER } from '@/game/config';
import type { GameEngine } from '@/game/engine';
import type { AdPlacement, AmmoId, HudSnapshot, PermanentId, UpgradeId } from '@/game/types';

export type DockTab = 'upgrade' | 'prestige' | 'shop';

export interface DockActions {
  upgrade: (id: UpgradeId) => void;
  permanent: (id: PermanentId) => void;
  prestige: () => void;
  ad: (placement: AdPlacement) => void;
  purchase: (kind: 'starter' | 'adfree') => void;
  selectAmmo: (id: AmmoId) => void;
}

interface DockProps {
  engine: GameEngine | null;
  snap: HudSnapshot;
  tab: DockTab;
  onTab: (tab: DockTab) => void;
  actions: DockActions;
  busy: string | null;
  prestigeArmed: boolean;
  onArmPrestige: (armed: boolean) => void;
}

export function Dock({ engine, snap, tab, onTab, actions, busy, prestigeArmed, onArmPrestige }: DockProps) {
  return (
    <section className="dock">
      <div className="ammo-row">
        {AMMO_ORDER.map((id) => {
          const spec = AMMO[id];
          const unlocked = snap.bestStage >= spec.unlockStage;
          return (
            <button
              key={id}
              type="button"
              className={snap.selectedAmmo === id ? 'ammo active' : 'ammo'}
              disabled={!unlocked}
              onClick={() => actions.selectAmmo(id)}
            >
              {unlocked ? spec.name : `🔒 ${spec.unlockStage}`}
            </button>
          );
        })}
      </div>

      <div className="tabs">
        <button type="button" className={tab === 'upgrade' ? 'tab active' : 'tab'} onClick={() => onTab('upgrade')}>
          강화
        </button>
        <button type="button" className={tab === 'prestige' ? 'tab active' : 'tab'} onClick={() => onTab('prestige')}>
          초월
        </button>
        <button type="button" className={tab === 'shop' ? 'tab active' : 'tab'} onClick={() => onTab('shop')}>
          상점
        </button>
      </div>

      {tab === 'upgrade' && <UpgradePanel engine={engine} actions={actions} />}
      {tab === 'prestige' && (
        <PrestigePanel
          snap={snap}
          engine={engine}
          actions={actions}
          armed={prestigeArmed}
          onArm={onArmPrestige}
        />
      )}
      {tab === 'shop' && <ShopPanel snap={snap} actions={actions} busy={busy} />}
    </section>
  );
}

function UpgradePanel({ engine, actions }: { engine: GameEngine | null; actions: DockActions }) {
  return (
    <div className="panel">
      {UPGRADE_ORDER.map((id) => {
        const spec = UPGRADES[id];
        const quote = engine?.quoteUpgrade(id);
        return (
          <div className="row" key={id}>
            <div className="row-main">
              <div className="row-title">
                {spec.name} <span style={{ color: 'var(--muted)', fontWeight: 600 }}>Lv.{quote?.level ?? 0}</span>
              </div>
              <div className="row-sub">{spec.description}</div>
            </div>
            <button
              type="button"
              className="btn gold"
              disabled={!quote || !quote.affordable}
              onClick={() => actions.upgrade(id)}
            >
              {quote ? quote.display : '—'}
            </button>
          </div>
        );
      })}
    </div>
  );
}

interface PrestigePanelProps {
  snap: HudSnapshot;
  engine: GameEngine | null;
  actions: DockActions;
  armed: boolean;
  onArm: (armed: boolean) => void;
}

function PrestigePanel({ snap, engine, actions, armed, onArm }: PrestigePanelProps) {
  const check = engine?.canPrestige() ?? { ok: false, gain: 0, reason: undefined as string | undefined };
  const bonusPercent = Math.round(snap.prestigeCount * PRESTIGE_BONUS * 100);

  return (
    <div className="panel">
      <div className="row">
        <div className="row-main">
          <div className="row-title">초월 {snap.prestigeCount}회</div>
          <div className="row-sub">
            피해·골드 +{bonusPercent}% · 이번 런 최고 {snap.runBestStage} · 획득 ⚙️{check.gain}
          </div>
        </div>
        <button
          type="button"
          className={armed ? 'btn' : 'btn accent'}
          disabled={!check.ok}
          onClick={() => {
            if (!armed) {
              onArm(true);
              return;
            }
            onArm(false);
            actions.prestige();
          }}
        >
          {!check.ok ? (check.reason ?? '초월 불가') : armed ? '정말 초월' : '초월하기'}
        </button>
      </div>

      {PERMANENT_ORDER.map((id) => {
        const spec = PERMANENTS[id];
        const quote = engine?.quotePermanent(id);
        return (
          <div className="row" key={id}>
            <div className="row-main">
              <div className="row-title">
                {spec.name} <span style={{ color: 'var(--muted)', fontWeight: 600 }}>Lv.{quote?.level ?? 0}</span>
              </div>
              <div className="row-sub">
                {spec.description} · 보유 ⚙️{snap.parts}
              </div>
            </div>
            <button
              type="button"
              className="btn"
              disabled={!quote?.affordable}
              onClick={() => actions.permanent(id)}
            >
              ⚙️{quote?.cost ?? '—'}
            </button>
          </div>
        );
      })}
    </div>
  );
}

function ShopPanel({ snap, actions, busy }: { snap: HudSnapshot; actions: DockActions; busy: string | null }) {
  return (
    <div className="panel">
      <div className="row">
        <div className="row-main">
          <div className="row-title">스타터팩 (1회)</div>
          <div className="row-sub">영구 피해 +25% · 골드 +20% · 광고 제거 · 500G</div>
        </div>
        <button
          type="button"
          className="btn accent"
          disabled={snap.starterPack || busy === 'starter'}
          onClick={() => actions.purchase('starter')}
        >
          {snap.starterPack ? '보유' : '구매'}
        </button>
      </div>

      <div className="row">
        <div className="row-main">
          <div className="row-title">광고 제거 (1회)</div>
          <div className="row-sub">보상형 광고의 대기 없이 바로 보상</div>
        </div>
        <button
          type="button"
          className="btn"
          disabled={snap.adFree || busy === 'adfree'}
          onClick={() => actions.purchase('adfree')}
        >
          {snap.adFree ? '보유' : '구매'}
        </button>
      </div>

      <div className="row">
        <div className="row-main">
          <div className="row-title">광고 보고 골드 받기</div>
          <div className="row-sub">스테이지 기준 6~9초 분량의 골드</div>
        </div>
        <button type="button" className="btn gold" disabled={busy === 'ad'} onClick={() => actions.ad('gold_burst')}>
          보기
        </button>
      </div>

      <div className="row">
        <div className="row-main">
          <div className="row-title">광고 보고 즉시 수리</div>
          <div className="row-sub">체력을 최대로 회복</div>
        </div>
        <button type="button" className="btn" disabled={busy === 'ad'} onClick={() => actions.ad('revive')}>
          보기
        </button>
      </div>

      <p className="legal">
        결제는 토스 앱에서만 이루어집니다. 이 게임은 앱 밖 링크·외부 결제를 사용하지 않습니다.
        <br />
        이미지·사운드 에셋은 생성형 AI로 제작될 수 있습니다.<span className="ai-mark">AI 생성</span>
      </p>
    </div>
  );
}
