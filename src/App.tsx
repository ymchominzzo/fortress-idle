import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getBridge, type Bridge } from '@/bridge';
import { Hud } from '@/components/Hud';
import { BusyCard, OfflineCard, Toasts, type ToastItem } from '@/components/Overlays';
import { Dock, type DockActions, type DockTab } from '@/components/Panels';
import { GameEngine } from '@/game/engine';
import { computeOffline, normalizeState } from '@/game/save';
import type { AdPlacement, EngineEvent, HudSnapshot, OfflineReward } from '@/game/types';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const bridgeRef = useRef<Bridge | null>(null);

  const [snap, setSnap] = useState<HudSnapshot | null>(null);
  const [tab, setTab] = useState<DockTab>('upgrade');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [offline, setOffline] = useState<OfflineReward | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [prestigeArmed, setPrestigeArmed] = useState(false);

  const toastSeq = useRef(0);

  const pushToast = useCallback((text: string) => {
    const id = (toastSeq.current += 1);
    setToasts((prev) => [...prev.slice(-2), { id, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 2400);
  }, []);

  // ------------------------------------------------------------ 이벤트

  const handleEvent = useCallback(
    (event: EngineEvent) => {
      switch (event.type) {
        case 'toast':
          pushToast(event.text);
          break;
        case 'prestige':
          bridgeRef.current?.haptic('success');
          break;
        case 'offline':
          setOffline(event.reward);
          break;
        case 'purchase':
          pushToast(event.ok ? '적용되었습니다.' : (event.message ?? '결제하지 못했어요.'));
          break;
      }
    },
    [pushToast],
  );

  const handleEventRef = useRef(handleEvent);
  useEffect(() => {
    handleEventRef.current = handleEvent;
  }, [handleEvent]);

  // ------------------------------------------------------------ 부트스트랩

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const bridge = await getBridge();
      bridgeRef.current = bridge;

      let state = normalizeState(null);
      try {
        const raw = await bridge.storage.load();
        if (raw) state = normalizeState(JSON.parse(raw));
      } catch {
        // 손상된 세이브 → 새 게임(원본은 다음 저장 때 덮어쓴다)
        state = normalizeState(null);
      }

      // 오프라인 보상은 저장 시각과 현재 시각의 차이로 계산한 뒤, 기준 시각을 지금으로 옮긴다.
      const reward = computeOffline(state);
      state.offlineTimestamp = Date.now();

      const canvas = canvasRef.current;
      if (!canvas || cancelled) return;

      const engine = new GameEngine(canvas, state, {
        onSnapshot: (next) => setSnap(next),
        onEvent: (event) => handleEventRef.current(event),
        onPersist: (next) => {
          void bridge.storage.save(JSON.stringify(next));
        },
      });
      engineRef.current = engine;
      engine.start();
      setSnap(engine.snapshot());
      if (reward) setOffline(reward);
    })();

    return () => {
      cancelled = true;
      engineRef.current?.destroy();
      engineRef.current = null;
    };
  }, []);

  // 화면을 떠날 때 즉시 저장 — 토스 WebView는 백그라운드 진입이 잦다
  useEffect(() => {
    const persistNow = () => {
      const engine = engineRef.current;
      const bridge = bridgeRef.current;
      if (!engine || !bridge) return;
      void bridge.storage.save(JSON.stringify(engine.getState()));
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') persistNow();
    };
    window.addEventListener('pagehide', persistNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', persistNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // ------------------------------------------------------------ 액션

  const runPurchase = useCallback(
    async (kind: 'starter' | 'adfree') => {
      const bridge = bridgeRef.current;
      const engine = engineRef.current;
      if (!bridge || !engine) return;
      setBusy(kind);
      try {
        const result = kind === 'starter' ? await bridge.purchaseStarterPack() : await bridge.purchaseAdFree();
        if (result.status === 'success') {
          if (kind === 'starter') engine.grantStarterPack();
          else engine.grantAdFree();
          bridge.haptic('success');
          pushToast(kind === 'starter' ? '스타터팩 적용 완료' : '광고 제거 적용 완료');
        } else if (result.status === 'canceled') {
          pushToast('결제를 취소했어요.');
        } else {
          pushToast(result.message ?? '결제를 진행하지 못했어요.');
        }
      } finally {
        setBusy(null);
      }
    },
    [pushToast],
  );

  const claimOffline = useCallback(
    async (double: boolean) => {
      const reward = offline;
      const engine = engineRef.current;
      const bridge = bridgeRef.current;
      if (!reward || !engine) return;

      let multiplier = 1;
      if (double && bridge) {
        // 광고 제거 IAP 보유자는 광고 없이 바로 2배
        if (engine.snapshot().adFree) {
          multiplier = 2;
        } else {
          setBusy('ad');
          const result = await bridge.showRewardedAd('offline_double');
          setBusy(null);
          if (result.status === 'rewarded') {
            multiplier = 2;
          } else {
            pushToast(result.message ?? '광고를 볼 수 없어 그냥 받기로 진행했어요.');
          }
        }
      }
      engine.grantReward(reward.gold * multiplier, reward.parts * multiplier);
      setOffline(null);
    },
    [offline, pushToast],
  );

  const runAd = useCallback(
    async (placement: AdPlacement) => {
      const bridge = bridgeRef.current;
      const engine = engineRef.current;
      if (!bridge || !engine) return;

      const adFree = engine.snapshot().adFree;
      setBusy('ad');
      try {
        if (!adFree) {
          const result = await bridge.showRewardedAd(placement);
          if (result.status !== 'rewarded') {
            pushToast(result.message ?? '광고를 볼 수 없어요.');
            return;
          }
        }
        if (placement === 'gold_burst') {
          engine.applyGoldBurst();
        } else if (placement === 'revive' || placement === 'boss_retry') {
          engine.applyRepair();
        }
        bridge.haptic('success');
      } finally {
        setBusy(null);
      }
    },
    [pushToast],
  );

  const actions: DockActions = useMemo(
    () => ({
      upgrade: (id) => {
        const result = engineRef.current?.purchaseUpgrade(id);
        if (result) {
          pushToast(result.message);
          bridgeRef.current?.haptic(result.ok ? 'light' : 'error');
        }
      },
      permanent: (id) => {
        const result = engineRef.current?.purchasePermanent(id);
        if (result) {
          pushToast(result.message);
          bridgeRef.current?.haptic(result.ok ? 'success' : 'error');
        }
      },
      prestige: () => {
        setPrestigeArmed(false);
        const result = engineRef.current?.prestige();
        if (!result) return;
        if (!result.ok) pushToast(result.message);
        setTab('upgrade');
      },
      ad: (placement) => {
        void runAd(placement);
      },
      purchase: (kind) => {
        void runPurchase(kind);
      },
      selectAmmo: (id) => {
        const ok = engineRef.current?.selectAmmo(id);
        if (ok === false) pushToast('아직 잠긴 탄종입니다.');
      },
    }),
    [pushToast, runAd, runPurchase],
  );

  return (
    <div className="app">
      {snap ? (
        <Hud snap={snap} />
      ) : (
        <header className="hud">
          <div className="hud-stage">무한 포트리스</div>
        </header>
      )}

      <div className="stage-wrap">
        <canvas ref={canvasRef} className="game-canvas" />
        <div className="stage-hint">화면을 드래그해 조준 — 수동 명중은 치명타 2배</div>
      </div>

      {snap && (
        <Dock
          engine={engineRef.current}
          snap={snap}
          tab={tab}
          onTab={setTab}
          actions={actions}
          busy={busy}
          prestigeArmed={prestigeArmed}
          onArmPrestige={setPrestigeArmed}
        />
      )}

      <Toasts items={toasts} />

      {offline && (
        <OfflineCard
          reward={offline}
          busy={busy === 'ad'}
          onClaim={() => void claimOffline(false)}
          onClaimDouble={() => void claimOffline(true)}
        />
      )}

      {busy === 'starter' && <BusyCard label="스타터팩 결제 중" />}
      {busy === 'adfree' && <BusyCard label="광고 제거 결제 중" />}
      {busy === 'ad' && <BusyCard label="광고 준비 중" />}
    </div>
  );
}
