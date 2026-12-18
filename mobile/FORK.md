# Orca Fork for iOS

This fork's iOS app is `com.himichaelroberts.orca`, and it shows as "Orca Fork" on the home
screen. It ships to TestFlight only, and never to the App Store. Builds are made and uploaded from
your Mac with Xcode. Push notifications go through a push gateway that runs on the same Mac,
because Stably's gateway holds an APNs key for `com.stably.orca.mobile` only.

The repo keeps upstream's identity. The fork identity comes from env, so upstream merges stay clean:

| Setting           | Where it is set                                              | Upstream default when unset         |
| ----------------- | ------------------------------------------------------------ | ----------------------------------- |
| Bundle id         | `IOS_BUNDLE_IDENTIFIER` in `mobile/fork/ios-identity.env`    | `com.stably.orca.mobile` (app.json) |
| Home-screen name  | `ORCA_IOS_DISPLAY_NAME` in the same file                     | the Expo `name` "Orca"              |
| Apple team id     | `APPLE_TEAM_ID` in `~/.config/orca-fork-ios/credentials.env` | CI secret                           |
| APNs topic        | the gateway script sets it to the bundle id                  | `com.stably.orca.mobile`            |
| TestFlight groups | `IOS_TESTFLIGHT_GROUPS`, upstream lanes only                 | `peeps`                             |

Never push a `mobile-ios-v*` tag to the fork. That tag triggers upstream's release workflow, which
has no secrets here and would fail.

## One-time setup

Do these in order. Put every file under `~/.config/orca-fork-ios/`, never in the repo:

```sh
mkdir -p ~/.config/orca-fork-ios && chmod 700 ~/.config/orca-fork-ios
```

When you finish, the folder holds:

```
~/.config/orca-fork-ios/
  credentials.env    # the four ids below
  asc-api-key.p8     # App Store Connect API key (step 4)
  apns-key.p8        # APNs auth key (step 2)
  push-data/         # the gateway's SQLite database, created on first start
```

`credentials.env` holds:

```sh
APPLE_TEAM_ID=XXXXXXXXXX   # Membership details in developer.apple.com
ASC_KEY_ID=XXXXXXXXXX      # step 4
ASC_ISSUER_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx  # step 4
APNS_KEY_ID=XXXXXXXXXX     # step 2
```

### 1. Register the bundle id (5 min)

Go to developer.apple.com, then Certificates, Identifiers & Profiles, then Identifiers, then +.
Choose App IDs, then App, and fill in:

- **Bundle ID:** Explicit, `com.himichaelroberts.orca`.
- **Capabilities:** tick **Push Notifications**.

### 2. Create the APNs auth key (5 min)

In Keys, click +. Name it, tick **Apple Push Notifications service (APNs)** and continue. If the
portal asks which environment, choose **Sandbox & Production**, or Production. TestFlight builds
use production APNs.

Download the key. You can download it only once. Save it as
`~/.config/orca-fork-ios/apns-key.p8`, and put its Key ID in `APNS_KEY_ID`.

### 3. Create the App Store Connect app record (5 min)

Go to appstoreconnect.apple.com, then Apps, then +, then New App, and fill in:

- **Platform:** iOS.
- **Bundle ID:** `com.himichaelroberts.orca`.
- **SKU:** anything.
- **Name:** must be unique across the App Store, so "Orca Fork" may be taken. If it is, use any
  free name. The home-screen name comes from the build, not from this record.

You never submit this record for review.

### 4. Create the App Store Connect API key (5 min)

In Users and Access, open Integrations, then App Store Connect API, then Team Keys, then +. Give it
the **App Manager** role.

Download it once and save it as `~/.config/orca-fork-ios/asc-api-key.p8`. Put the Key ID in
`ASC_KEY_ID`, and the Issuer ID from the top of that page in `ASC_ISSUER_ID`.

The release script uses this key to read the latest build number and to upload. It does not use it
for signing.

### 5. Set up TestFlight internal testing (2 min)

In the app record, open TestFlight. Under Internal Testing, click + to create a group. Tick
**Enable automatic distribution** and add yourself. Every upload then reaches your phone as soon
as processing finishes. Internal builds need no Beta App Review.

### 6. Install Xcode and sign in (about 1 h, mostly download)

1. Install Xcode 27.1 into `/Applications/Xcode.app`. That is the version upstream CI builds with.
   The release script points `DEVELOPER_DIR` at that path for its own run, so you do not need
   `xcode-select`. If Xcode is installed elsewhere, set `ORCA_FORK_XCODE=/path/to/Xcode.app`.
2. Open Xcode once, accept the license and let it install its components.
3. In Xcode, open Settings, then Accounts. Add your Apple ID and check that your team appears.

Xcode's automatic signing uses this account to create the Apple Distribution certificate and the
App Store profile on the first archive. The first time `codesign` uses the new key, macOS may ask
for keychain access. Choose Always Allow.

### 7. Install Ruby 3 (10 min)

The system Ruby is 2.6, which is too old for the pinned fastlane 2.240.1. Install Homebrew Ruby and
put it first on your PATH, then install the pinned gems:

```sh
brew install ruby
echo 'export PATH="/opt/homebrew/opt/ruby/bin:$PATH"' >> ~/.zshrc && exec zsh
gem install bundler
cd mobile && bundle install
```

## Build and upload to TestFlight (first run 30–45 min, later runs about 20 min)

From the fork checkout:

```sh
mobile/fork/release-ios.sh
```

The script runs these steps:

1. Loads the fork identity and your credentials.
2. Picks the next TestFlight build number for `com.himichaelroberts.orca`.
3. Runs `expo prebuild --clean`, with production APNs and the fork bundle id and name.
4. Installs CocoaPods.
5. Archives with Xcode automatic signing.
6. Uploads the `.ipa` with the API key.

It restores `app.json` when it exits, so the checkout stays clean. The `.ipa` stays in
`mobile/build/`, and `mobile/ios/` is regenerated on every run. Both are gitignored.

After the upload, App Store Connect processes the build for 5–30 minutes. The build then appears
in the TestFlight app on your phone.

## Run the push gateway (2 min the first time)

The gateway runs on your Mac beside the fork desktop, which is the only thing that talks to it. It
keeps its data in SQLite, signs APNs requests with your key and sends to topic
`com.himichaelroberts.orca`. It picks production or sandbox APNs per device token, from what the
app reports, and TestFlight builds report production. It needs no hosting.

Start it in its own terminal and leave it running:

```sh
mobile/fork/push-gateway.sh
```

It listens on `http://127.0.0.1:8787`. Set `ORCA_FORK_PUSH_PORT` to use another port. The first
start installs and builds `cloud/`. After that, set `ORCA_FORK_PUSH_SKIP_BUILD=1` to start faster.

Node listens on every interface, not only loopback. Every route except `/health` and `/ready`
needs a signed host session, and a host can push only to devices that it registered itself.

## Launch the fork desktop pointed at the gateway

Quit the fork desktop completely first. The push service reads the gateway URL once, when the app
starts.

Then start Orca Dev from the fork checkout with the gateway URL in its environment:

```sh
ORCA_PUSH_GATEWAY_URL=http://127.0.0.1:8787 pnpm dev
```

The URL must match the gateway's exactly: `127.0.0.1`, not `localhost`, and the same port. The
desktop signs the gateway origin into its handshake, so a mismatch is refused. When that happens,
the desktop logs `challenge did not verify (transcript:gatewayOrigin)`.

This works only for an unpackaged build such as `pnpm dev`. A packaged Orca build ignores any
`http://` gateway URL and quietly falls back to Stably's `https://push.onorca.dev`. Stably's
gateway cannot reach this app, so pushes then never arrive. A packaged fork build would need the
gateway behind HTTPS. For example, `tailscale serve` can put an `https://<mac>.<tailnet>.ts.net`
origin in front of it. You would then set both `ORCA_FORK_PUSH_PUBLIC_URL` (gateway) and
`ORCA_PUSH_GATEWAY_URL` (desktop) to that origin, and launch the app with the variable in its
environment. That route is untested.

## Pair the phone and check pushes (5 min)

1. Install Orca Fork from TestFlight and open it. Allow notifications when it asks.
2. In the fork desktop, open the mobile pairing QR and scan it with Orca Fork. Stock Orca keeps
   port 6768 for its own phones. Orca Dev, the unpackaged fork desktop, listens on 6769, so both
   can take direct phone connections at the same time.
3. Check that the gateway terminal prints an `orca_push_counters` line with `session_issued` and
   `device_registered` above 0. It prints once a minute, and only for a minute that had activity. If neither appears,
   the desktop is not using this gateway. Check `ORCA_PUSH_GATEWAY_URL` and restart the desktop.
4. Put the phone app in the background and finish an agent task on the desktop. You should get a
   notification, and the next counters line shows `delivery_sent`. If the gateway logs
   `orca_push_delivery_failed`,
   look at its reason:
   - `apns_not_configured`: the gateway started without `apns-key.p8`.
   - A topic or token error: the build's bundle id and the gateway topic differ.

If the phone registered while the desktop was pointed at another gateway, unpair it and pair it
again. That makes it register with this one.
