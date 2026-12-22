# Orren UI Studio SDKs

Composable UI component packages and streaming clients for embedding [Orren](https://orren.so) AI agents across web and mobile applications.

## Packages

| Package | Platform | Description |
| --- | --- | --- |
| [`@westinlet/orren-ui-studio`](./ui-studio) | Web (React 18 / 19) | Composable React primitives & templates, scoped `.orren-ui` CSS theme tokens, and REST/SSE client. |
| [`@westinlet/orren-ui-studio-react-native`](./ui-studio-react-native) | iOS & Android (React Native / Expo) | Native React Native UI components, progressive SSE client, Expo config plugin, and hardware Apple App Attest + Google Play Integrity Proof-of-Possession (`X-Orren-PoP`) module. |

## Documentation

- Web Embedding Guide: https://orren.so/docs/embed/web
- iOS Embedding & App Attest: https://orren.so/docs/embed/ios
- Android Embedding & Play Integrity: https://orren.so/docs/embed/android

## Development

```bash
pnpm install
pnpm run typecheck
pnpm run build
pnpm run test
```

## Security

See [SECURITY.md](./SECURITY.md) for how to report vulnerabilities.

## License

[MIT](./LICENSE)
