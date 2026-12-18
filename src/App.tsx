import { Monitor, Moon, Sparkles, Sun } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AiArchitectDrawer, type AiArchitectTab } from './components/AiArchitectDrawer';
import { ConversationalRunner } from './components/ConversationalRunner';
import { FormBuilder } from './components/FormBuilder';
import { FormsDashboard } from './components/FormsDashboard';
import { HeyFormLogo } from './components/HeyFormLogo';
import { ResponsesView } from './components/ResponsesView';
import { createBlankForm, duplicateFormSchema } from './heyform/engine';
import { createStarterWorkspace } from './heyform/starterData';
import { loadWorkspace, saveWorkspace } from './heyform/storage';
import type { FormResponse, FormSchema, HeyFormWorkspace, ThemePreference } from './heyform/types';
import { attachHeyFormProvider } from './nimi/forms-provider';
import { startPassiveNimiLifecycleObserver } from './nimi/runtime';

type StudioRoute =
  | { readonly view: 'dashboard' }
  | { readonly view: 'builder'; readonly formId: string }
  | { readonly view: 'responses'; readonly formId: string }
  | { readonly view: 'runner'; readonly formId: string; readonly returnTo: 'dashboard' | 'builder' | 'responses' };

function nextThemePreference(current: ThemePreference): ThemePreference {
  if (current === 'system') return 'light';
  if (current === 'light') return 'dark';
  return 'system';
}

export function App() {
  const [workspace, setWorkspace] = useState<HeyFormWorkspace>(() => loadWorkspace());
  const [route, setRoute] = useState<StudioRoute>({ view: 'dashboard' });
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiDrawerTab, setAiDrawerTab] = useState<AiArchitectTab>('generate');

  const workspaceRef = useRef<HeyFormWorkspace>(workspace);
  workspaceRef.current = workspace;

  // Persist every local workspace update to localStorage
  useEffect(() => {
    saveWorkspace(workspace);
  }, [workspace]);

  // Apply light/dark theme attribute respecting surface_tone: auto
  useEffect(() => {
    const root = document.documentElement;
    if (workspace.themePreference === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', workspace.themePreference);
    }
  }, [workspace.themePreference]);

  // Passively observe Nimi shell lifecycle & register io.github.nimiplatform.heyform.forms.v1
  // NEVER clears local forms/responses on transient disconnect!
  useEffect(() => {
    const stopObserver = startPassiveNimiLifecycleObserver();
    const stopProvider = attachHeyFormProvider({
      readWorkspace: () => workspaceRef.current,
    });
    return () => {
      stopObserver();
      stopProvider();
    };
  }, []);

  const activeFormId = route.view === 'dashboard' ? null : route.formId;

  const activeForm = useMemo(
    () => (activeFormId ? workspace.forms.find((f) => f.id === activeFormId) ?? null : null),
    [workspace.forms, activeFormId],
  );

  const activeFormResponseCount = useMemo(
    () =>
      activeForm
        ? workspace.responses.filter((r) => r.formId === activeForm.id).length
        : 0,
    [workspace.responses, activeForm],
  );

  const handleCreateBlankForm = useCallback(() => {
    const nextForm = createBlankForm('Untitled Form');
    setWorkspace((prev) => ({
      ...prev,
      forms: [nextForm, ...prev.forms],
    }));
    setRoute({ view: 'builder', formId: nextForm.id });
  }, []);

  const handleCreateGeneratedForm = useCallback((generated: FormSchema) => {
    setWorkspace((prev) => ({
      ...prev,
      forms: [generated, ...prev.forms],
    }));
    setRoute({ view: 'builder', formId: generated.id });
  }, []);

  const handleUpdateForm = useCallback(
    (formId: string, updater: (prev: FormSchema) => FormSchema) => {
      setWorkspace((prev) => ({
        ...prev,
        forms: prev.forms.map((f) => (f.id === formId ? updater(f) : f)),
      }));
    },
    [],
  );

  const handleToggleStatus = useCallback((formId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      forms: prev.forms.map((f) =>
        f.id === formId
          ? {
              ...f,
              status: f.status === 'active' ? 'draft' : 'active',
              updatedAt: new Date().toISOString(),
            }
          : f,
      ),
    }));
  }, []);

  const handleDuplicateForm = useCallback((formId: string) => {
    setWorkspace((prev) => {
      const target = prev.forms.find((f) => f.id === formId);
      if (!target) return prev;
      const copy = duplicateFormSchema(target);
      return {
        ...prev,
        forms: [copy, ...prev.forms],
      };
    });
  }, []);

  const handleDeleteForm = useCallback((formId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      forms: prev.forms.filter((f) => f.id !== formId),
      responses: prev.responses.filter((r) => r.formId !== formId),
    }));
    setRoute((prev) => (prev.view !== 'dashboard' && prev.formId === formId ? { view: 'dashboard' } : prev));
  }, []);

  const handleSubmitResponse = useCallback((response: FormResponse) => {
    setWorkspace((prev) => ({
      ...prev,
      responses: [response, ...prev.responses],
      forms: prev.forms.map((f) =>
        f.id === response.formId ? { ...f, updatedAt: response.submittedAt } : f,
      ),
    }));
  }, []);

  const handleDeleteResponse = useCallback((responseId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      responses: prev.responses.filter((r) => r.id !== responseId),
    }));
  }, []);

  const handleImportWorkspace = useCallback((next: HeyFormWorkspace) => {
    setWorkspace(next);
    setRoute({ view: 'dashboard' });
  }, []);

  const handleResetStarterData = useCallback(() => {
    setWorkspace(createStarterWorkspace());
    setRoute({ view: 'dashboard' });
  }, []);

  const openAiDrawer = (tab: AiArchitectTab) => {
    setAiDrawerTab(tab);
    setAiDrawerOpen(true);
  };

  return (
    <div className="min-h-screen bg-[var(--hf-canvas)] text-[var(--hf-text)]">
      {/* Clean HeyForm Top Navigation Bar (ZERO permanent Nimi status bars or badges) */}
      <header
        data-testid="heyform-header"
        className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[var(--hf-border)] bg-[var(--hf-surface)] px-4 sm:px-6"
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            data-testid="heyform-nav-dashboard"
            onClick={() => setRoute({ view: 'dashboard' })}
            className="flex items-center gap-2.5 rounded-lg py-1 pr-2 transition-opacity hover:opacity-85"
          >
            <HeyFormLogo size={26} />
            <span className="text-base font-extrabold tracking-tight">HeyForm</span>
          </button>

          <span className="hidden h-4 w-px bg-[var(--hf-border)] sm:inline-block" />
          <span className="hidden text-xs font-medium text-[var(--hf-muted)] sm:inline-block">
            Conversational Form Studio
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="heyform-open-ai-btn"
            onClick={() =>
              openAiDrawer(route.view === 'responses' ? 'synthesize' : 'generate')
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--hf-brand)] hover:text-[var(--hf-brand)]"
          >
            <Sparkles className="h-3.5 w-3.5 text-[var(--hf-brand)]" aria-hidden="true" />
            <span>AI Form Architect</span>
          </button>

          <button
            type="button"
            data-testid="heyform-theme-toggle"
            onClick={() =>
              setWorkspace((prev) => ({
                ...prev,
                themePreference: nextThemePreference(prev.themePreference),
              }))
            }
            aria-label={`Color theme: ${workspace.themePreference}. Click to switch.`}
            title={`Theme: ${workspace.themePreference}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--hf-border)] bg-[var(--hf-surface-subtle)] text-[var(--hf-muted)] hover:text-[var(--hf-text)]"
          >
            {workspace.themePreference === 'light' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : workspace.themePreference === 'dark' ? (
              <Moon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Monitor className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main View Switcher */}
      {route.view === 'dashboard' && (
        <FormsDashboard
          workspace={workspace}
          onCreateBlankForm={handleCreateBlankForm}
          onOpenBuilder={(formId) => setRoute({ view: 'builder', formId })}
          onOpenRunner={(formId) =>
            setRoute({ view: 'runner', formId, returnTo: 'dashboard' })
          }
          onOpenResponses={(formId) => setRoute({ view: 'responses', formId })}
          onToggleStatus={handleToggleStatus}
          onDuplicateForm={handleDuplicateForm}
          onDeleteForm={handleDeleteForm}
          onImportWorkspace={handleImportWorkspace}
          onResetStarterData={handleResetStarterData}
          onOpenAiArchitect={() => openAiDrawer('generate')}
        />
      )}

      {route.view === 'builder' && activeForm && (
        <FormBuilder
          form={activeForm}
          responseCount={activeFormResponseCount}
          onUpdateForm={(updater) => handleUpdateForm(activeForm.id, updater)}
          onBackToDashboard={() => setRoute({ view: 'dashboard' })}
          onOpenRunner={() =>
            setRoute({ view: 'runner', formId: activeForm.id, returnTo: 'builder' })
          }
          onOpenResponses={() => setRoute({ view: 'responses', formId: activeForm.id })}
          onOpenAiArchitect={() => openAiDrawer('generate')}
        />
      )}

      {route.view === 'responses' && activeForm && (
        <ResponsesView
          form={activeForm}
          responses={workspace.responses}
          onDeleteResponse={handleDeleteResponse}
          onBackToDashboard={() => setRoute({ view: 'dashboard' })}
          onOpenBuilder={() => setRoute({ view: 'builder', formId: activeForm.id })}
          onOpenRunner={() =>
            setRoute({ view: 'runner', formId: activeForm.id, returnTo: 'responses' })
          }
          onOpenSynthesizer={() => openAiDrawer('synthesize')}
        />
      )}

      {route.view === 'runner' && activeForm && (
        <ConversationalRunner
          form={activeForm}
          onSubmitResponse={handleSubmitResponse}
          onExit={() => {
            if (route.returnTo === 'dashboard') {
              setRoute({ view: 'dashboard' });
            } else {
              setRoute({ view: route.returnTo, formId: activeForm.id });
            }
          }}
          onViewResponses={() => setRoute({ view: 'responses', formId: activeForm.id })}
        />
      )}

      {/* On-Demand AI Form Architect & Response Synthesizer Drawer */}
      <AiArchitectDrawer
        open={aiDrawerOpen}
        initialTab={aiDrawerTab}
        initialFormId={activeFormId}
        forms={workspace.forms}
        responses={workspace.responses}
        onClose={() => setAiDrawerOpen(false)}
        onCreateGeneratedForm={handleCreateGeneratedForm}
      />
    </div>
  );
}
