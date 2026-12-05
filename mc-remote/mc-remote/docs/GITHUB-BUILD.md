# Build the .ipa on GitHub (no Mac required)

GitHub's cloud "macOS runners" can compile the iPhone app for you. You get an
**unsigned `.ipa`**, which you then install with a free sideloading tool. No Mac needed.

## A. Put the project on GitHub
1. Create a free account at <https://github.com> and a **new repository** (e.g.
   `minecraft-remote`), **Private** is fine.
2. Upload the project. Easiest in a terminal, from the unzipped `mc-remote/` folder:
   ```bash
   git init
   git add .
   git commit -m "Minecraft Remote"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/minecraft-remote.git
   git push -u origin main
   ```
   *(Or use GitHub's website "Add file ▸ Upload files" and drag the folder in.)*

## B. Let GitHub build it
- The build runs automatically on push. To run it by hand: repo ▸ **Actions** tab ▸
  **"Build iOS app (unsigned .ipa)"** ▸ **Run workflow**.
- When it finishes (green check, ~3–5 min), open that run and download the
  **`MinecraftRemote-unsigned-ipa`** artifact (a `.zip` containing the `.ipa`).

## C. Install it on your iPhone (sign with a free Apple ID)
An unsigned `.ipa` can't install directly — sign it with one of these free tools:

- **Sideloadly** (Windows/Mac): <https://sideloadly.io>
  Plug in your iPhone, drag the `.ipa` in, enter your Apple ID, click Start.
- **AltStore**: <https://altstore.io> — installs and auto-refreshes the app.

Free Apple IDs re-sign for **7 days** (reopen the tool to refresh). An **Apple
Developer account** ($99/yr) extends this to a year and enables signed CI builds.

> First launch: open the app, paste your **agent address + token**, Connect.

## Optional: fully signed builds in CI
If you have an Apple Developer account, the workflow can sign during the build
(add your certificate + provisioning profile as repo **Secrets** and switch the
build step to use them). Ask and I'll provide that version of `ios.yml`.
