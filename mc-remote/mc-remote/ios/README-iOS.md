# Building the iOS app (.ipa)

This folder is the **full source** of the native iPhone app. It talks to the same
companion agent as the web panel. You compile it on a Mac with Xcode.

> You cannot build an `.ipa` without a Mac + Xcode. There is no way around Apple's
> code-signing requirement. If you don't have a Mac, use the **web panel** instead —
> it does everything this app does and installs to your home screen (see the main README).

## What you need
- A Mac with **Xcode 15+** (free from the Mac App Store)
- An **Apple ID** (free) to sideload for 7 days, *or* an **Apple Developer account**
  ($99/yr) for a 1‑year build + background features

## Steps

1. **Create the project**
   - Xcode → *File ▸ New ▸ Project… ▸ iOS ▸ App*
   - Product Name: `MinecraftRemote`
   - Interface: **SwiftUI**, Language: **Swift**
   - Save it anywhere.

2. **Add the source files**
   - In Xcode's left sidebar, delete the auto-generated `ContentView.swift`
     (Move to Trash) — keep the generated `Assets.xcassets`.
   - Drag **every `.swift` file from this folder** (`ios/MinecraftRemote/`) into the
     project navigator. Check *"Copy items if needed"* and your app target.
   - There are 11 Swift files; the app entry point is `MinecraftRemoteApp.swift`
     (delete the default `*App.swift` Xcode created, since this one replaces it).

3. **Allow it to reach your PC over the local network / plain http**
   The agent serves plain `http` on your LAN. iOS blocks that by default, so add an
   App Transport Security exception:
   - Select the project ▸ your target ▸ **Info** tab ▸ add key
     **"App Transport Security Settings"** → inside it add
     **"Allow Arbitrary Loads" = YES**.
   - *(If you only ever connect through the `https://…trycloudflare.com` tunnel, you
     can skip this — https needs no exception.)*
   - The raw plist keys are in `INFO-PLIST.xml` in this folder if you prefer editing XML.

4. **(Optional) Local-network permission prompt**
   To connect by LAN IP, add key **"Privacy - Local Network Usage Description"**
   with text like *"Connect to your Minecraft server at home."*

5. **Run it**
   - Plug in your iPhone, select it as the run target.
   - Set **Signing ▸ Team** to your Apple ID (Xcode ▸ Settings ▸ Accounts to add it).
   - Press ▶. The app installs on your phone.

6. **Make a shareable `.ipa`** (optional, needs paid account for proper export)
   - *Product ▸ Archive ▸ Distribute App ▸ Ad Hoc / Development ▸ Export*.
   - Free sideloading alternative: **AltStore** or **Sideloadly** can install the
     built app and refresh the 7‑day signature automatically.

## First launch
Open the app → paste your **agent address** and **token** (printed in the agent's
console on your PC) → Connect. Same credentials as the web panel.

## About "background" on iOS
A native app *can* keep the live connection a bit longer in the background and show
**push-style local notifications** for joins, but iOS still suspends apps after a
while — it will reconnect instantly when you reopen it. The server itself always
runs on your PC, so nothing stops when the phone sleeps. (See the main README's
"Honest limits" section.)
