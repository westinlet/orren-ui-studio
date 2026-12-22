# `@westinlet/orren-ui-studio-react-native`

Native iOS & Android React Native UI components, progressive SSE streaming client, and hardware App Attestation + Proof-of-Possession (`X-Orren-PoP`) SDK for [Orren](https://orren.so).

## Install

```bash
npm install @westinlet/orren-ui-studio-react-native
# or: pnpm add @westinlet/orren-ui-studio-react-native
```

If using **Mobile App Attestation** (Apple App Attest + Google Play Integrity), also install a persistent storage adapter (e.g., `@react-native-async-storage/async-storage`), add the Expo config plugin to `app.json`, and build a development/release client (`npx expo prebuild` / `eas build`):

```json
{
  "expo": {
    "plugins": [
      ["@westinlet/orren-ui-studio-react-native", { "iosAppAttestEnvironment": "production" }]
    ]
  }
}
```

## Quickstart — Authenticated Mobile App (Recommended Default)

Your mobile app fetches a short-lived `orren_emb_...` token from your backend (which holds `ORREN_API_KEY` server-side). Works in Expo Go, Expo Dev Client, and bare React Native with zero native linking.

```tsx
import { OrrenProvider, OrrenChatPanel } from "@westinlet/orren-ui-studio-react-native";

export function SupportScreen({ yourUserJwt }: { yourUserJwt: string }) {
  return (
    <OrrenProvider
      gatewayUrl="https://gateway.orren.so"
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
import { OrrenProvider, OrrenAgentWorkspace } from "@westinlet/orren-ui-studio-react-native";

export function AssistantScreen() {
  return (
    <OrrenProvider
      gatewayUrl="https://gateway.orren.so"
      mobileEmbedId="emb_your_setup_id"
      adapters={{ storage: AsyncStorage }}
    >
      <OrrenAgentWorkspace />
    </OrrenProvider>
  );
}
```

## Included Components & APIs

- **Templates:** `OrrenChatPanel`, `OrrenAgentWorkspace`, `OrrenPersistentWorkspace`, `OrrenFloatingWidget`
- **Primitives:** `OrrenProvider`, `useOrren`, `OrrenSessionList`, `OrrenSessionHeader`, `OrrenMessageList`, `OrrenMessageItem`, `OrrenChatInput`, `OrrenChatStart`, `OrrenMessageQueue`, `OrrenAgentList`, `OrrenMarkdown`, `OrrenReasoningBlock`, `OrrenToolCallCard`, `OrrenToolApprovalCard`, `OrrenUserQuestionCard`, `OrrenMcpConnectCard`, `OrrenFeedbackCard`, `OrrenMessageFeedbackBar`, `OrrenImageGallery`, `OrrenMessageAttachments`, `OrrenSessionFiles`, `OrrenTokenBadge`, `OrrenPersistentAgentList`, `OrrenPersistentHeader`
- **Client & Attestation:** `OrrenNativeClient`, `createNativeAttestationProvider`, `ORREN_THEME_PRESETS`, `resolveNativeTheme`

> **Note (`0.1.0`):** Web-only primitives such as `OrrenMemoryDrawer`, `OrrenGeneratedImageCard`, `OrrenToolPermissionsPopover`, and `OrrenSessionFeedbackPopover` are currently available in `@westinlet/orren-ui-studio` and planned for upcoming React Native releases.

## Documentation

- iOS & Apple App Attest Guide: https://orren.so/docs/embed/ios
- Android & Google Play Integrity Guide: https://orren.so/docs/embed/android

## License

MIT
