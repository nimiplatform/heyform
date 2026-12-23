export interface HeyFormSessionLifecycleOptions {
  readonly onClearCredentials?: () => Promise<void> | void;
  readonly onRelockSafety?: () => void;
  readonly resetRenderer: () => void;
}

export interface HeyFormSessionLifecycleController {
  readonly onSessionInvalidated: () => void;
}

export function createHeyFormSessionLifecycleHandlers(
  options: HeyFormSessionLifecycleOptions,
): HeyFormSessionLifecycleController {
  return {
    onSessionInvalidated(): void {
      options.onRelockSafety?.();
      void Promise.resolve(options.onClearCredentials?.()).finally(() => {
        options.resetRenderer();
      });
    },
  };
}
