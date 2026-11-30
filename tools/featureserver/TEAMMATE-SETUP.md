# Testing the Local FeatureServer street source on your own computer

You need:

- a pedestrian-network GeoPackage (`.gpkg`) file;
- the link to the web tool;
- Windows with Chrome;
- the Codex app for Windows.

Codex sets up a small program that lets the web tool read streets from your
GeoPackage file. It never changes the file. You then use the tool in Chrome as
normal.

Part 1 sets up Codex, Part 2 is the message you send to Codex, and Part 3 is
what you do in the browser.

Menu names in the Codex app change between versions. If a step below doesn't
match what you see, look for the closest option. The task itself is the same.

---

## Part 1: Set up a project in the Codex app

1. **Install Python.** Codex can check for Python but shouldn't install it for
   you.
   - Download Python 3 from <https://www.python.org/downloads/> and run the
     installer.
   - On the first screen, tick **"Add python.exe to PATH"**, then click
     Install Now.
   - Check it: open the Start menu, type `cmd`, press Enter, and type
     `py -3 --version`. It should print `Python 3.x.x`.
2. **Make a folder for this work**, for example `C:\featureserver`. Leave it
   empty. Codex will put two small program files in it.
3. **Put the GeoPackage somewhere you can find it**, for example
   `C:\data\network.gpkg`. It doesn't need to be inside the project folder,
   and it's better if it isn't. Copy the full path (in File Explorer:
   Shift + right-click the file → "Copy as path").
4. **Open the folder in Codex.**
   1. Start the Codex app and sign in.
   2. Choose to open or add a project/folder, and pick `C:\featureserver`.
   3. Start a new task (thread) in that project.
5. **Allow what Codex needs.** In the task's permission or approval settings,
   Codex must be able to:
   - **use the internet** to download two files from GitHub;
   - **run commands** (Python) in the project folder;
   - **read** the GeoPackage. If it sits outside the project folder, Codex may
     ask; approve read access to that one file.

   If Codex asks to approve a command, read the command and approve it if it
   matches the steps in Part 2. Never approve anything that would delete,
   move or edit the `.gpkg` file.

---

## Part 2: The message to paste into Codex

Replace the two items in `<angle brackets>` first: the GeoPackage path from
Part 1 step 3, and the tool link you were given.

```text
Set up and smoke-test a local street-network server for a web mapping tool.

Hard rules:
- Never modify, move, rename, copy or delete the GeoPackage at <C:\path\to\network.gpkg>.
- Work only inside the current project folder.
- Do not install packages; the program uses only the Python standard library.

Steps:
1. Run `py -3 --version`. If Python 3.9 or newer is not available, stop and tell me.
2. Download these two files into the project folder (same folder, keep the names):
   https://raw.githubusercontent.com/caseywalrath/transit-analysis-tool/main/tools/featureserver/gpkg_featureserver.py
   https://raw.githubusercontent.com/caseywalrath/transit-analysis-tool/main/tools/featureserver/gpkg_common.py
   Read both files before running anything, and confirm to me that:
   (a) they import only Python standard-library modules,
   (b) they open the GeoPackage read-only (look for "mode=ro&immutable=1"),
   (c) the server listens on 127.0.0.1 only.
   If any of these is not true, stop and tell me.
3. Start the server for a test:
   py -3 gpkg_featureserver.py "<C:\path\to\network.gpkg>" --port 8085
   Report the line it prints that starts with "Layer 0 (pedestrian_edges):".
   If it exits with an error instead, report the error text and stop.
4. Fetch "<layer 0 address>?f=json" and check that the response has an
   "objectIdField" and a field named "highway" in "fields". If "highway" is
   missing, tell me the tool needs it and stop. Report the "extent".
5. Pick a small box (about 0.01 degrees on each side) in the middle of that
   extent and fetch:
   <layer 0 address>/query?where=1%3D1&geometry=<w>,<s>,<e>,<n>&geometryType=esriGeometryEnvelope&inSR=4326&outFields=*&outSR=4326&f=geojson&resultRecordCount=10
   Confirm it returns "type": "FeatureCollection" with at least one feature,
   and report how long it took. If there are no features, try one more box near
   a city in the extent before reporting.
6. Stop the test server.
7. Write a file START-SERVER.bat in the project folder containing exactly:
   @echo off
   py -3 "%~dp0gpkg_featureserver.py" "<C:\path\to\network.gpkg>" --port 8085
   pause
8. Finish with a short summary: the Python version, the layer 0 address, the
   results of steps 4 and 5, and the instruction "Double-click START-SERVER.bat
   and leave its window open while you use the tool."
```

Codex stops the server at the end on purpose. A program started inside a Codex
task may be stopped when the task ends, so the server is started from the
`START-SERVER.bat` file instead (Part 3).

---

## Part 3: Use it in the browser

1. **Start the server.** In `C:\featureserver`, double-click
   `START-SERVER.bat`. A black window opens and shows the `Layer 0` address.
   Leave this window open the whole time. Closing it stops the server.
2. **Open the tool.** Open the tool link in **Chrome**.
3. **Connect the tool to the server.**
   1. Go to **Add Data → Local FeatureServer for Street Routing…**.
   2. Paste the `Layer 0` address, for example
      `http://127.0.0.1:8085/arcgis/rest/services/network/FeatureServer/0`.
   3. Click **Save address**, then **Use Local FeatureServer for street
      downloads**.
4. **Allow local network access.** If Chrome asks whether the site may access
   devices on your local network, click **Allow**. That's the server on your
   own computer; nothing leaves your machine.
5. **Run a walkshed.**
   1. Place a point inside the area your GeoPackage covers.
   2. Open **Analysis → Walkshed Analysis** and click **Calculate**.
   3. The status line should say "… Local FeatureServer street segments loaded
      … Data © OpenStreetMap contributors." Each request also appears as a
      line in the black server window.
6. **Finish.** Close the black window, or press Ctrl+C in it. To go back to
   normal streets, open the same Add Data dialog and switch the Local
   FeatureServer off.

## If something goes wrong

| What you see | What to do |
|---|---|
| "could not reach 127.0.0.1:8085 — is the local server running?" | The black window isn't open, or it closed with an error. Start `START-SERVER.bat` again and read its message. |
| The black window says the file is not a GeoPackage, or the spatial index is missing | The file isn't prepared for this tool. Send the message to whoever gave you the file. |
| "service lacks field "highway"" | Same: the file is missing a column the tool needs. |
| Chrome blocks the request with no prompt | Download the tool's code as a ZIP from <https://github.com/caseywalrath/transit-analysis-tool> (green **Code** button → Download ZIP), unzip it, and open `index.html` in Chrome. Then repeat Part 3 from step 3. |
| "Address already in use" / port 8085 busy | Edit `START-SERVER.bat` and change `8085` to `8086`, then use the address it prints. |
| The walkshed says the streets don't cover the point | The point is outside the area of the GeoPackage. Move it inside. |

More detail on the server's options: `tools/featureserver/README.md` in the
same repository.
