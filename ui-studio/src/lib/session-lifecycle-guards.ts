/**
 * Determines whether the non-persistent Gateway session list endpoints
 * (`GET /v1/sessions`) should be queried.
 *
 * Persistent workspaces manage agent threads via `livePersistentPayload` or
 * `GET /v1/persistent/agents`, so querying the non-persistent sessions list is
 * unnecessary and can surface spurious errors on mount.
 */
export function shouldFetchGatewaySessionList(opts: {
  persistentMode: boolean;
  hasHostList?: boolean;
  hasClient: boolean;
  hasLiveCredentials: boolean;
}): boolean {
  return (
    !opts.persistentMode &&
    !opts.hasHostList &&
    opts.hasClient &&
    opts.hasLiveCredentials
  );
}

/**
 * Determines whether persistent-mode auto-selection/auto-open effects should
 * run for the current provider mode and credential state.
 */
export function shouldRunPersistentAutoSelect(opts: {
  mode: "live" | "preview";
  persistentMode?: boolean;
  hasLiveCredentials: boolean;
}): boolean {
  if (opts.persistentMode === false) return false;
  return opts.mode === "preview" || opts.hasLiveCredentials;
}
