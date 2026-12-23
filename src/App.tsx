import { useCallback, useEffect, useState } from 'react';
import { AiSurveyDrawer } from './components/AiSurveyDrawer';
import { ConnectHeyFormView } from './components/ConnectHeyFormView';
import { HeyFormDashboard } from './components/HeyFormDashboard';
import { fetchHeyFormSnapshot } from './heyform/api';
import type {
  HeyFormConnectionInfo,
  HeyFormLiveSnapshot,
  HeyFormReconnectHint,
  HeyFormSubmission,
  HeyFormSummary,
} from './heyform/types';
import { createPassiveNimiLifecycleController } from './nimi/runtime';

export function App() {
  const [connection, setConnection] = useState<HeyFormConnectionInfo | null>(null);
  const [reconnectHint, setReconnectHint] = useState<HeyFormReconnectHint | null>(null);
  const [snapshot, setSnapshot] = useState<HeyFormLiveSnapshot | null>(null);
  const [destructiveUnlocked, setDestructiveUnlocked] = useState(false);
  const [booting, setBooting] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiDrawer, setAiDrawer] = useState<{
    open: boolean;
    form: HeyFormSummary | null;
    submissions: readonly HeyFormSubmission[];
  }>({ open: false, form: null, submissions: [] });

  const refreshLive = useCallback(
    async (conn: HeyFormConnectionInfo, preferredProjectId?: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const next = await fetchHeyFormSnapshot(
          conn.proxyBaseUrl,
          conn.authMode,
          preferredProjectId ?? null,
        );
        setSnapshot(next);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load HeyForm workspace.');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    const lifecycle = createPassiveNimiLifecycleController({
      onAccountSessionCleared: () => {
        setAiDrawer({ open: false, form: null, submissions: [] });
        setDestructiveUnlocked(false);
        setConnection(null);
        setSnapshot(null);
      },
    });
    return () => lifecycle.dispose();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const host = window.heyformNimiHost;
    if (!host) {
      setBooting(false);
      return;
    }
    void Promise.all([host.getConnection(), host.getReconnectHint(), host.getSafetyState()])
      .then(([conn, hint, safety]) => {
        if (cancelled) return;
        setConnection(conn);
        setReconnectHint(hint);
        setDestructiveUnlocked(safety.destructiveUnlocked === true);
        if (conn) void refreshLive(conn);
      })
      .finally(() => {
        if (!cancelled) setBooting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshLive]);

  const handleToggleDestructive = async (next: boolean) => {
    const host = window.heyformNimiHost;
    if (!host) return;
    const res = await host.setDestructiveUnlocked(next);
    setDestructiveUnlocked(res.destructiveUnlocked === true);
  };

  const handleDisconnect = async () => {
    await window.heyformNimiHost?.disconnect();
    setConnection(null);
    setSnapshot(null);
    setDestructiveUnlocked(false);
    setAiDrawer({ open: false, form: null, submissions: [] });
  };

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-xs text-slate-500 dark:bg-[#090d16]">
        Loading HeyForm Companion…
      </div>
    );
  }

  if (!connection) {
    return (
      <ConnectHeyFormView
        reconnectHint={reconnectHint}
        onConnected={(profile) => {
          setConnection(profile);
          setReconnectHint(null);
          setDestructiveUnlocked(false);
          void refreshLive(profile);
        }}
      />
    );
  }

  return (
    <>
      <HeyFormDashboard
        connection={connection}
        snapshot={snapshot}
        loading={loading}
        error={error}
        destructiveUnlocked={destructiveUnlocked}
        onRefresh={async (projectId) => {
          await refreshLive(connection, projectId);
        }}
        onToggleDestructiveUnlock={handleToggleDestructive}
        onDisconnect={handleDisconnect}
        onOpenAi={(form, submissions) => setAiDrawer({ open: true, form, submissions })}
      />
      {aiDrawer.open && (
        <AiSurveyDrawer
          selectedForm={aiDrawer.form}
          submissions={aiDrawer.submissions}
          serverOrigin={connection.serverOrigin}
          onClose={() => setAiDrawer((prev) => ({ ...prev, open: false }))}
        />
      )}
    </>
  );
}

export default App;
