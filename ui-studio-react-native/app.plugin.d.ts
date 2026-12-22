export interface OrrenAttestationPluginOptions {
  /** Apple App Attest entitlement environment. Defaults to "production". */
  iosAppAttestEnvironment?: "development" | "production";
}

declare function withOrrenAttestation<TConfig extends Record<string, unknown>>(
  config: TConfig,
  props?: OrrenAttestationPluginOptions
): TConfig;

export = withOrrenAttestation;
