/**
 * Expo Config Plugin for @westinlet/orren-ui-studio-react-native.
 * Configures iOS App Attest entitlement for hardware-backed mobile attestation.
 *
 * Usage in app.json / app.config.js:
 * {
 *   "plugins": [
 *     ["@westinlet/orren-ui-studio-react-native", { "iosAppAttestEnvironment": "production" }]
 *   ]
 * }
 */
function loadConfigPlugins() {
  try {
    return require("@expo/config-plugins");
  } catch {
    try {
      const resolved = require.resolve("@expo/config-plugins", {
        paths: [process.cwd()],
      });
      return require(resolved);
    } catch {
      return null;
    }
  }
}

function withOrrenAttestation(config, props = {}) {
  const configPlugins = loadConfigPlugins();
  if (!configPlugins || typeof configPlugins.withEntitlementsPlist !== "function") {
    return config;
  }

  const environment =
    props.iosAppAttestEnvironment === "development"
      ? "development"
      : "production";

  return configPlugins.withEntitlementsPlist(config, (mod) => {
    mod.modResults["com.apple.developer.devicecheck.appattest-environment"] =
      environment;
    return mod;
  });
}

module.exports = withOrrenAttestation;
