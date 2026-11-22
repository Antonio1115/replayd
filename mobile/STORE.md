# Building and publishing the app

The app is built in the cloud by **EAS** (Expo Application Services), so no Mac or Android Studio is
needed. Builds are configured in `eas.json`:

| Profile      | What it makes                                                         | Used for                                      |
| ------------ | --------------------------------------------------------------------- | --------------------------------------------- |
| `preview`    | An Android APK and an iOS build for registered iPhones                | Testing a real build (including push) on your own phones |
| `production` | Store builds (Android App Bundle, iOS App Store build), version bumped automatically | TestFlight, Play internal testing, the stores |

Run every command below from `mobile/`. EAS's free plan includes a monthly allowance of builds.

## 0. Before the first build

1. **The server must be deployed on HTTPS.** Store builds can't reach `http://` addresses or your
   computer. Note the address, e.g. `https://replayd.example.com`.
2. **Expo account:** sign up free at expo.dev, then:
   ```
   npx eas-cli login
   npx eas-cli init
   ```
   `init` creates the project and writes its ID into `app.json`. This also turns on push notifications.
3. **Tell builds where the server is.** `mobile/.env` isn't uploaded (it's git-ignored and only meant for
   your Wi-Fi address), so set it in EAS for each profile:
   ```
   npx eas-cli env:create --name EXPO_PUBLIC_API_URL --value https://replayd.example.com --environment production --visibility plaintext
   npx eas-cli env:create --name EXPO_PUBLIC_API_URL --value https://replayd.example.com --environment preview --visibility plaintext
   ```
4. On the server, nothing extra is needed: the app sends no cookies and isn't a browser, so CORS doesn't
   apply.

## 1. Android

**Try it on your phone (no Google account needed):**
```
npx eas-cli build --profile preview --platform android
```
When it finishes, open the link or scan the QR code on your Android phone and install the APK.

**Google Play** (one-time $25 Google Play developer account, play.google.com/console):
1. `npx eas-cli build --profile production --platform android` makes an `.aab`.
2. In Play Console: create the app ("Replayd", free). The first upload has to be done by hand: download the
   `.aab` from the EAS build page, then **Testing → Internal testing → Create release** and upload it.
   Add yourself and your testers' emails.
3. Later uploads can be automatic: create a Google service account key (Expo guide: "Uploading a Google
   Service Account Key"), then `npx eas-cli submit --platform android`.
4. Fill in the store listing, content rating questionnaire and Data safety form (answers below), then
   promote the release to Production when ready. New personal accounts must first run a closed test with
   at least 12 testers for 14 days before going public.

## 2. iPhone

Needs the **Apple Developer Program** ($99/year, developer.apple.com/programs). Enrollment can take a day or two.

**Test on your own iPhone:**
```
npx eas-cli device:create
npx eas-cli build --profile preview --platform ios
```
`device:create` gives a link to open on the iPhone to register it. EAS creates the certificates and push
key for you when it asks (answer yes, log in with your Apple ID). Turn on Developer Mode on the iPhone
(Settings → Privacy & Security) if it asks.

**TestFlight and the App Store:**
```
npx eas-cli build --profile production --platform ios
npx eas-cli submit --platform ios
```
`submit` creates the app in App Store Connect if needed and uploads the build. About 10–30 minutes later
it's in **TestFlight**: add testers by email there (up to 100 internal testers with no review).

To publish: in App Store Connect, fill in the listing, screenshots, App Privacy (answers below) and age
rating, choose the build, and **Submit for Review**. Give the reviewer a demo account (username +
password) in **App Review Information**, since every screen needs a login.

## 3. Updating the app later

Every new store build: run the same `build` and `submit` commands. The build number goes up by itself.
When you change the version people see (e.g. 1.1.0), change `version` in `app.json` first.

## Icons and splash

`assets/` holds the icon, the Android adaptive icon layers, the splash image and the web favicon. They're
drawn by `scripts/make_icons.py` (`python mobile/scripts/make_icons.py` from the repo root, needs Pillow);
change it and rerun to tweak the look. Replace the PNGs with designed ones any time, keeping the sizes
(1024×1024).

---

## Store listing text

**Name:** Replayd
**Subtitle (iOS, 30 chars):** Rate and review music
**Short description (Android, 80 chars):** Rate albums and songs, write reviews, and see what your friends are playing.
**Category:** Music
**Keywords (iOS):** music,album,review,rating,songs,friends,diary,vinyl,listen,log

**Description:**

> Replayd is a home for your music taste.
>
> • Rate and review any album or song, from 1 to 5 stars
> • See what's trending, genre charts and the top rated albums
> • Play 30-second previews, even with the screen off
> • Pick your Top 4 and build your profile
> • Follow people and add friends to see what they're rating and playing
> • Save albums to Listen Later
> • Get notified when someone follows you or likes your review
>
> You control your privacy: make your profile private, choose whether friends see what you play, and
> hide from people search. Block or report anyone. Two-factor login keeps your account safe, and you can
> download your data or delete your account at any time.

**Privacy Policy URL:** `https://<your domain>/privacy`
**Support URL / marketing URL:** `https://<your domain>`

## Privacy answers

Replayd has no ads, no tracking and no third-party analytics in the app, and nothing is sold or shared
for advertising.

**Apple App Privacy** ("Data Not Used to Track You"). Data linked to the user, used for **App
Functionality** only:
- Contact Info → Email Address (optional, for password reset)
- User Content → Other User Content (reviews, bio, Top 4) and Photos (profile picture, from the website)
- Identifiers → User ID
- Usage Data → Product Interaction (songs played in the app, shown to friends if the user allows it)

**Google Play Data safety:** Collects personal info (email, optional; user IDs), app activity (in-app
plays; reviews and other user-generated content), all for app functionality and account management. Not
shared with third parties. Data is encrypted in transit. Users can request deletion: in the app,
Settings → Delete account.

Have both answers reviewed against the final privacy policy before launch.
