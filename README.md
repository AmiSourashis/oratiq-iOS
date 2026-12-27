# Oratiq for iPhone

A camera that shows your script right below the lens and scrolls it as you speak, so you can read without looking away.

- Follows your voice in English, Hindi, Hinglish and Bengali
- Records in HD or 4K, with focus, exposure and zoom controls
- Saves videos to Photos

Looking for the Android version? See [oratiq-Android](https://github.com/ItzSouraseez/oratiq-Android).

## What you need

- A Mac with a recent version of [Xcode](https://apps.apple.com/app/xcode/id497799835)
- [Node.js](https://nodejs.org) 24 (22.13 or newer also works)
- [CocoaPods](https://cocoapods.org): `brew install cocoapods`
- An iPhone with iOS 16.4 or newer. The simulator has no camera.
- An Apple Account. A free one is enough to run the app on your own iPhone.

## Run it on your iPhone

1. Download the code and prepare the Xcode project:

   ```bash
   git clone https://github.com/ItzSouraseez/oratiq-iOS.git
   cd oratiq-iOS
   npm ci
   ```

2. In `app.json`, change `bundleIdentifier` to a name of your own, such as `com.yourname.oratiq`. Apple allows each identifier to be used by one developer only.

3. Create and open the project:

   ```bash
   npx expo prebuild -p ios
   open ios/Oratiq.xcworkspace
   ```

4. In Xcode, select the **Oratiq** target, open **Signing & Capabilities**, and choose your team. Add your Apple Account in Xcode's settings if the list is empty.

5. Choose **Product → Scheme → Edit Scheme → Run** and set **Build Configuration** to **Release**. The app then works without your Mac.

6. Connect your iPhone, select it at the top of the window, and press **Run**.

On the iPhone, you may need to turn on **Settings → Privacy & Security → Developer Mode**, and trust your account in **Settings → General → VPN & Device Management**.

With a free Apple Account the app stops opening after 7 days. Run it from Xcode again to renew it.

## Package it

To create an `.ipa` file for other people, you need the paid Apple Developer Program. In Xcode, choose **Product → Archive**, then **Distribute App**.

## Change the code

```bash
npx expo run:ios --device
```

This installs a development version that updates as you edit. Run `npm test` and `npm run typecheck` before you share a change.

`ios/` is generated. Change `app.json` instead, because `npx expo prebuild` replaces the folder.

## Privacy

Oratiq has no server. Speech is recognised on the iPhone where the language supports it. Otherwise iOS sends the sound to Apple.

## Licence

You can build, use, change and share Oratiq for noncommercial purposes, under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). Selling it, or using it for commercial work, needs permission from the author.
