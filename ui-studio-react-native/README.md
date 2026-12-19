# `@orren/ui-studio-react-native`

Native iOS & Android React Native UI components, progressive SSE streaming client, and hardware App Attestation + Proof-of-Possession (`X-Orren-PoP`) SDK for [Orren](https://orren.sh).

## Install

```bash
npm install @orren/ui-studio-react-native
```

For **Mobile App Attestation** (Apple App Attest + Google Play Integrity) in Expo, add the config plugin to `app.json` and build a development/release client (`npx expo prebuild` / `eas build`):

```json
{
  "expo": {
    "plugins": [
      ["@orren/ui-studio-react-native", { "iosAppAttestEnvironment": "production" }]
    ]
  }
}
```

## Quickstart — Authenticated Mobile App (Recommended Default)

Your mobile app fetches a short-lived `orren_emb_...` token from your backend (which holds `ORREN_API_KEY` server-side). Works in Expo Go, Expo Dev Client, and bare React Native with zero native linking.

```tsx
import { OrrenProvider, OrrenChatPanel } from "@orren/ui-studio-react-native";

export function SupportScreen() {
  return (
    <OrrenProvider
      gatewayUrl="https://gateway.orren.sh"
      embedId="emb_your_setup_id"
      getClientToken={async ({ mobileDeviceKeyId } = {}) => {
        const res = await fetch("https://api.yourapp.com/orren/token", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${yourUserJwt}`,
          },
          body: JSON.stringify({ mobileDeviceKeyId }),
        });
        return res.json();
      }}
    >
      <OrrenChatPanel />
    </OrrenProvider>
  );
}
```

## Quickstart — App-Attested Native Access (No Backend Required)

Enable **Mobile App Attestation** on your Saved Setup in Orren UI Studio (configure your iOS Team ID + Bundle ID and/or Android Package Name + signing cert SHA-256 + Play Integrity credentials). Every request is cryptographically signed with your device's hardware Secure Enclave / Android Keystore key via `X-Orren-PoP`, so intercepted bearer tokens cannot be replayed outside your genuine app.

```tsx
import AsyncStorage from "@react-native-async-storage/async-storage";
import { OrrenProvider, OrrenAgentWorkspace } from "@orren/ui-studio-react-native";

export function AssistantScreen() {
  return (
    <OrrenProvider
      gatewayUrl="https://gateway.orren.sh"
      mobileEmbedId="emb_your_setup_id"
      adapters={{ storage: AsyncStorage }}
    >
      <OrrenAgentWorkspace />
    </OrrenProvider>
  );
}
```
