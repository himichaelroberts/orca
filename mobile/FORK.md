# Orca Fork for iOS

This fork's iOS app is `com.himichaelroberts.orca`, and it shows as "Orca Fork" on the home
screen. It ships to TestFlight only, and never to the App Store. Builds are made and uploaded from
your Mac with Xcode. Push notifications go through a push gateway that runs on the same Mac,
because Stably's gateway holds an APNs key for `com.stably.orca.mobile` only.

The repo keeps upstream's identity. The fork identity comes from env, so upstream merges stay clean:

| Setting           | Where it is set                                           | Upstream default when unset         |
| ----------------- | --------------------------------------------------------- | ----------------------------------- |
| Bundle id         | `IOS_BUNDLE_IDENTIFIER` in `mobile/fork/ios-identity.env` | `com.stably.orca.mobile` (app.json) |
| Home-screen name  | `ORCA_IOS_DISPLAY_NAME` in the same file                  | the Expo `name` "Orca"              |
| Apple team id     | `APPLE_TEAM_ID` in the 1Password item (below)             | CI secret                           |
| APNs topic        | the gateway script sets it to the bundle id               | `com.stably.orca.mobile`            |
| TestFlight groups | `IOS_TESTFLIGHT_GROUPS`, upstream lanes only              | `peeps`                             |

Never push a `mobile-ios-v*` tag to the fork. That tag triggers upstream's release workflow, which
has no secrets here and would fail.

## One-time setup

Every credential lives in one 1Password item. The scripts read it with the 1Password CLI (`op`)
when they start, straight into their environment. No key or id is ever written to disk, so delete
each `.p8` from `~/Downloads` once it is attached to the item.

`~/.config/orca-fork-ios/` holds only local data: the gateway's SQLite database in `push-data/`,
and a backup of `app.json` while a release runs. Scripts create it on first run.

### The 1Password item

Create it as you go through steps 1 to 5. It is a Secure Note, by default named `Orca Fork iOS` in
the `Private` vault, with these fields. Field names must match exactly, and must sit in the item's
default section, not in a named section:

| Field name       | Kind       | Value                                                          | Step |
| ---------------- | ---------- | -------------------------------------------------------------- | ---- |
| `APPLE_TEAM_ID`  | text       | Team ID, from developer.apple.com, Account, Membership details | 1    |
| `APNS_KEY_ID`    | text       | Key ID of the APNs auth key                                    | 2    |
| `apns-key.p8`    | attachment | the APNs auth key file, `AuthKey_<KEY ID>.p8`, renamed         | 2    |
| `ASC_KEY_ID`     | text       | Key ID of the App Store Connect API key                        | 4    |
| `ASC_ISSUER_ID`  | text       | Issuer ID from the top of the API keys page                    | 4    |
| `asc-api-key.p8` | attachment | the App Store Connect API key file, renamed                    | 4    |

In the 1Password app, add each id as a text field labelled with its field name, and attach each
key as a file renamed to the name in the table. Or create the whole item from the CLI once you
have both keys:

```sh
op item create --category "Secure Note" --vault Private --title "Orca Fork iOS" \
  'APPLE_TEAM_ID[text]=<team id>' 'APNS_KEY_ID[text]=<apns key id>' \
  'ASC_KEY_ID[text]=<asc key id>' 'ASC_ISSUER_ID[text]=<issuer id>' \
  'apns-key\.p8[file]=/path/to/AuthKey_<apns key id>.p8' \
  'asc-api-key\.p8[file]=/path/to/AuthKey_<asc key id>.p8'
```

The backslash before each `.p8` stops `op` reading the dot as a section separator.

Then check every reference. Each id prints its value, and each key prints its first PEM line:

```sh
op read "op://Private/Orca Fork iOS/APPLE_TEAM_ID"
op read "op://Private/Orca Fork iOS/APNS_KEY_ID"
op read "op://Private/Orca Fork iOS/apns-key.p8" | head -1
op read "op://Private/Orca Fork iOS/ASC_KEY_ID"
op read "op://Private/Orca Fork iOS/ASC_ISSUER_ID"
op read "op://Private/Orca Fork iOS/asc-api-key.p8" | head -1
```

### The 1Password CLI

Install it with `brew install 1password-cli`. In the 1Password app, open Settings, then Developer,
and turn on **Integrate with 1Password CLI**, so `op` unlocks with Touch ID. When a read fails,
the script runs `op whoami` to tell you whether the CLI is signed out, in which case run
`op signin`, or the reference is wrong.

The vault, item and account come from env, with defaults in `mobile/fork/ios-identity.env`:

| Variable               | Default         | Use                                                                                                 |
| ---------------------- | --------------- | --------------------------------------------------------------------------------------------------- |
| `ORCA_FORK_OP_VAULT`   | `Private`       | the vault that holds the item                                                                       |
| `ORCA_FORK_OP_ITEM`    | `Orca Fork iOS` | the item's name                                                                                     |
| `ORCA_FORK_OP_ACCOUNT` | unset           | passed as `op --account` when set; use it when several 1Password accounts are signed in on this Mac |

Each script reads only what it needs, once, when it starts. The release reads `APPLE_TEAM_ID`,
`ASC_KEY_ID`, `ASC_ISSUER_ID` and `asc-api-key.p8`. The gateway reads `APPLE_TEAM_ID`,
`APNS_KEY_ID` and `apns-key.p8`. If a read fails, the script stops and names the `op://`
reference that failed.

If you set up the fork before this item existed, `~/.config/orca-fork-ios/` still holds
`credentials.env`, `asc-api-key.p8` and `apns-key.p8`. Delete them once every `op read` above
works. The scripts no longer read them.

### 1. Register the bundle id (5 min)

Go to developer.apple.com, then Certificates, Identifiers & Profiles, then Identifiers, then +.
Choose App IDs, then App, and fill in:

- **Bundle ID:** Explicit, `com.himichaelroberts.orca`.
- **Capabilities:** tick **Push Notifications**.

Your Team ID is under Account, then Membership details. Put it in `APPLE_TEAM_ID`.

### 2. Create the APNs auth key (5 min)

In Certificates, Identifiers & Profiles, open Keys and click +. Name it, tick **Apple Push
Notifications service (APNs)** and continue. If the portal asks which environment, choose
**Sandbox & Production**, or Production. TestFlight builds use production APNs.

Download the key. You can download it only once. Attach it to the item as `apns-key.p8`, put its
Key ID in `APNS_KEY_ID`, and delete the downloaded file.

### 3. Create the App Store Connect app record (5 min)

Go to appstoreconnect.apple.com, then Apps, then +, then New App, and fill in:

- **Platform:** iOS.
- **Bundle ID:** `com.himichaelroberts.orca`.
- **SKU:** anything.
- **Name:** must be unique across the App Store, so "Orca Fork" may be taken. If it is, use any
  free name. The home-screen name comes from the build, not from this record.

You never submit this record for review.

### 4. Create the App Store Connect API key (5 min)

In App Store Connect, open Users and Access, then Integrations, then App Store Connect API, then
Team Keys, then +. Give it the **App Manager** role.

Download it once. Attach it to the item as `asc-api-key.p8`, put the Key ID in `ASC_KEY_ID` and
the Issuer ID from the top of that page in `ASC_ISSUER_ID`, and delete the downloaded file.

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

1. Loads the fork identity, and reads the four release credentials from 1Password.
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

It reads the APNs key and ids from 1Password when it starts. To start it without APNs, for
example to test pairing, set `ORCA_FORK_PUSH_ALLOW_NO_APNS=1`; it then skips 1Password, and iOS
pushes fail.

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
   - `apns_not_configured`: the gateway started with `ORCA_FORK_PUSH_ALLOW_NO_APNS=1`, so without
     the APNs key.
   - A topic or token error: the build's bundle id and the gateway topic differ.

If the phone registered while the desktop was pointed at another gateway, unpair it and pair it
again. That makes it register with this one.
