/**
 * Expo Config Plugin for @orren/ui-studio-react-native.
 * Configures iOS App Attest entitlement for hardware-backed mobile attestation.
 *
 * Usage in app.json / app.config.js:
 * {
 *   "plugins": [
 *     ["@orren/ui-studio-react-native", { "iosAppAttestEnvironment": "production" }]
 *   ]
 * }
 */
function withOrrenAttestation(config, props = {}) {
  let withEntitlementsPlugin;
  try {
    ({ withEntitlementsPlugin } = require("@expo/config-plugins"));
  } catch {
    return config;
  }

  const environment =
    props.iosAppAttestEnvironment === "development"
      ? "development"
      : "production";

  return withEntitlementsPlugin(config, (mod) => {
    mod.modResults["com.apple.developer.devicecheck.appattest-environment"] =
      environment;
    return mod;
  });
}

module.exports = withOrrenAttestation;
