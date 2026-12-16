import { formatDuration, formatNumber } from '@/game/save';
import type { OfflineReward } from '@/game/types';

export interface ToastItem {
  id: number;
  text: string;
}

export function Toasts({ items }: { items: ToastItem[] }) {
  if (!items.length) return null;
  return (
    <div className="toasts">
      {items.map((item) => (
        <div className="toast" key={item.id}>
          {item.text}
        </div>
      ))}
    </div>
  );
}

interface OfflineCardProps {
  reward: OfflineReward;
  busy: boolean;
  onClaim: () => void;
  onClaimDouble: () => void;
}

export function OfflineCard({ reward, busy, onClaim, onClaimDouble }: OfflineCardProps) {
  return (
    <div className="overlay">
      <div className="card">
        <h2>오프라인 자동사냥</h2>
        <p>
          {formatDuration(reward.elapsedMs)} 동안 탱크가 혼자 싸웠어요.
          <br />
          최대 8시간까지 보상이 쌓입니다.
        </p>
        <div className="reward">
          <span style={{ color: 'var(--gold)' }}>🪙 {formatNumber(reward.gold)}</span>
          <span style={{ color: 'var(--parts)' }}>⚙️ {formatNumber(reward.parts)}</span>
        </div>
        <div className="card-actions">
          <button type="button" className="btn gold" disabled={busy} onClick={onClaimDouble}>
            광고 보고 2배 받기
          </button>
          <button type="button" className="btn ghost" disabled={busy} onClick={onClaim}>
            그냥 받기
          </button>
        </div>
      </div>
    </div>
  );
}

export function BusyCard({ label }: { label: string }) {
  return (
    <div className="overlay">
      <div className="card">
        <h2>{label}</h2>
        <p>잠시만 기다려 주세요.</p>
      </div>
    </div>
  );
}
