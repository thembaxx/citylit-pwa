# Citylit native app

NitroUI iOS and Android companion target. The existing web PWA remains at the repository root and continues to use Vite.

The native app provides a searchable, tag-filtered landmark guide with detail screens, saved/visited filters, and per-landmark field notes. Personal data is stored locally with Nitro MMKV. The interactive Three.js diorama, PWA install/offline behavior, and live weather UI remain web-only; native 3D rendering has not yet been integrated.

## Requirements

- Bun on macOS Apple Silicon for iOS and Android, or x86-64 Linux for Android. Windows is not supported by NitroUI's current `nitro-hermes` build tools.
- Android: JDK 17, Android SDK 36, NDK 29.0.14206865, CMake 3.22.1, Ninja, Python 3
- iOS: macOS with Xcode 27 and an iOS 16+ simulator/device

## Commands

```sh
bun install
bun run typecheck
bun run start
bun run android --device <adb-serial>
bun run ios --device <simulator-UDID>
```

`ios/` and `android/` are checked in as permanent native projects. Use `bun run ./node_modules/.bin/nitro-ui upgrade --json` before SDK/native-project work and follow the repository instructions in `AGENTS.md`.
