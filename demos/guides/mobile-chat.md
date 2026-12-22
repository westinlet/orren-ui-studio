# Guide: iOS & Android Full Chatbox (`@westinlet/orren-ui-studio-react-native`)

> **Source:** [`../mobile-ui-studio/`](../mobile-ui-studio)  
> **Live Docs:** [orren.so/docs/demos/mobile-chat](https://orren.so/docs/demos/mobile-chat)

On mobile phones, a full-screen `OrrenChatPanel` (the bigger chatbox layout) provides far better ergonomics than a floating corner popover. This Expo React Native demo renders native iOS and Android components backed by `@westinlet/orren-ui-studio-react-native`.

| iOS Simulator | Android Emulator |
| :---: | :---: |
| ![Summit Supply iOS Chatbox](../screenshots/ios-ui-studio-chat.png) | ![Summit Supply Android Chatbox](../screenshots/android-ui-studio-chat.png) |

---

## 1. Install the React Native SDK

```bash
pnpm add @westinlet/orren-ui-studio-react-native
```

Add the Expo config plugin in `app.json` when you are ready to enable hardware Apple App Attest / Google Play Integrity in production builds:

```json
{
  "expo": {
    "plugins": [
      [
        "@westinlet/orren-ui-studio-react-native",
        { "iosAppAttestEnvironment": "production" }
      ]
    ]
  }
}
```

*(In Expo Go and iOS Simulator / Android Emulator development, the native attestation bridge degrades gracefully so server-minted `getClientToken` works out of the box.)*

---

## 2. Mount `OrrenProvider` + Full-Screen `OrrenChatPanel`

```tsx
import React, { useMemo, useState } from "react";
import { Platform, SafeAreaView, View } from "react-native";
import { OrrenChatPanel, OrrenProvider } from "@westinlet/orren-ui-studio-react-native";

const DEFAULT_HOST = Platform.OS === "android" ? "10.0.2.2" : "127.0.0.1";
const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || `http://${DEFAULT_HOST}:3100`;

export default function SupportScreen() {
  const [focusedOrderId, setFocusedOrderId] = useState("SS-2026-4812");

  const clientContext = useMemo(
    () => ({
      clientSurface: Platform.OS === "ios" ? "ios-app" : "android-app",
      focusedOrderId,
    }),
    [focusedOrderId]
  );

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <OrrenProvider
          gatewayUrl={process.env.EXPO_PUBLIC_ORREN_GATEWAY_URL || "https://gateway.orren.so"}
          getClientToken={async ({ mobileDeviceKeyId } = {}) => {
            const res = await fetch(`${BACKEND_URL}/api/orren/embed-token`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                includeServerContext: true,
                mobileDeviceKeyId,
              }),
            });
            return res.json();
          }}
          user={{ name: "Maya Lin" }}
          clientContext={clientContext}
        >
          <OrrenChatPanel />
        </OrrenProvider>
      </View>
    </SafeAreaView>
  );
}
```

---

## Local Networking Note (Simulator vs. Emulator)

- **iOS Simulator** reaches your Mac's `localhost:3100` at `http://127.0.0.1:3100`.
- **Android Emulator** reaches your Mac's `localhost:3100` at `http://10.0.2.2:3100`.
- `App.tsx` picks the right default automatically using `Platform.OS`.
