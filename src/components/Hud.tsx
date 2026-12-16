import { formatNumber } from '@/game/save';
import type { HudSnapshot } from '@/game/types';

function windLabel(wind: number): string {
  const strength = Math.abs(wind);
  if (strength < 4) return '무풍';
  const arrow = wind < 0 ? '←' : '→';
  return `${arrow} ${Math.round(strength)}`;
}

export function Hud({ snap }: { snap: HudSnapshot }) {
  const hpRatio = snap.hpMax > 0 ? Math.max(0, Math.min(1, snap.hp / snap.hpMax)) : 0;
  const stuck = snap.mode === 'push' && snap.stuckSeconds >= 10;

  return (
    <header className="hud">
      <div className="hud-row">
        <div className="hud-stage">
          스테이지 {snap.stage}
          <small>
            웨이브 {snap.wave}/{snap.wavesPerStage} · {snap.waveKills}/{snap.enemiesPerWave}
          </small>
        </div>
        <span className={snap.mode === 'farm' ? 'badge farm' : stuck ? 'badge stuck' : 'badge'}>
          {snap.mode === 'farm' ? '자동 파밍' : stuck ? `정체 ${snap.stuckSeconds}s` : `최고 ${snap.bestStage}`}
        </span>
      </div>

      <div className="hud-stats">
        <span className="gold">🪙 {formatNumber(snap.gold)}</span>
        <span className="parts">⚙️ {formatNumber(snap.parts)}</span>
        <span>🌀 {snap.prestigeCount}</span>
      </div>

      <div className="hud-sub">
        <span className="wind">바람 {windLabel(snap.wind)}</span>
        <span>DPS {formatNumber(snap.dps)}</span>
        <div className="hp-track">
          <div className={hpRatio < 0.3 ? 'hp-fill low' : 'hp-fill'} style={{ width: `${hpRatio * 100}%` }} />
        </div>
        <span>
          {snap.hp}/{snap.hpMax}
        </span>
      </div>
    </header>
  );
}
