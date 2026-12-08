# QD Client
Mod manager (Modrinth + CurseForge), one-click performance pack, and a chess board (chess.com public API).

    npm install && npm start

Node 18+. Chess.js loads from cdnjs, so first run needs internet.
CurseForge needs a free API key: https://console.curseforge.com , paste it in the app.

## Instances
- **Find launchers**: scans default locations for Modrinth App, CurseForge app, Prism/MultiMC/PolyMC and vanilla .minecraft.
- **Import modpack**: .mrpack (Modrinth) and CurseForge modpack .zip. Creates a new instance and downloads everything.
- **Add folder**: any instance folder (e.g. from OneClient or another launcher) that has a mods folder.

## Daily use
- Windows: double-click `Run-QD-Client.bat` (installs on first run), or `Build-Installer.bat` to make a real installer in `dist/`.
- Mac/Linux: `./run-qd-client.sh` or `./build-installer.sh`.

## Get a ready-made installer without installing Node
Push this folder to a free GitHub repo. The Actions tab builds QD Client Setup.exe (and Mac/Linux versions) automatically; download them from the finished run's Artifacts.
