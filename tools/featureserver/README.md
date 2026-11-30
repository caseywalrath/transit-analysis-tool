# Local GeoPackage FeatureServer

A small program that lets the app read street lines from a GeoPackage file
(`.gpkg`) on your own computer. It answers the same kind of web requests as an
ArcGIS "FeatureServer", so the app can treat your file like an online street
service.

- **Read-only.** It never changes your file and never creates files in its
  folder.
- **Local-only.** It listens on `127.0.0.1` (your own computer) and cannot be
  reached from other computers. There is no option to change this.
- **Nothing to install.** It needs Python 3.9 or newer and nothing else.

## Start it (Windows)

Open a Command Prompt or PowerShell window in the project folder and run:

```
py -3 tools\featureserver\gpkg_featureserver.py "C:\path with spaces\file.gpkg" --port 8085
```

Keep the quotes around the file path. When it starts it prints the service
address and one address per layer, for example:

```
Service: http://127.0.0.1:8085/arcgis/rest/services/file/FeatureServer
Layer 0 (pedestrian_edges): http://127.0.0.1:8085/arcgis/rest/services/file/FeatureServer/0
```

Stop it with Ctrl+C. If it prints an `Error:` line and stops straight away
(exit code 2), the message says what is wrong: file not found, not a
GeoPackage, no feature layers, a layer that is not in WGS 84 (EPSG:4326), or a
missing spatial index.

## What to paste into the app

Paste the **Layer 0** address (the one ending in `/FeatureServer/0`), for
example:

```
http://127.0.0.1:8085/arcgis/rest/services/<name>/FeatureServer/0
```

`<name>` is the file name without `.gpkg`, with anything other than letters,
digits and `_` replaced by `_`. Layer 0 is the first line layer.

## Options

All options are optional. Put them after the file path.

| Option | Default | What it does |
|---|---|---|
| `--port N` | 8085 | Port to listen on |
| `--service-name NAME` | from the file name | Name used in the address |
| `--max-record-count N` | 2000 | Largest page the server will send |
| `--short-pages N` | off | Send at most N features per page, even though the service still says it allows the maximum (for testing) |
| `--mercator-roundtrip` | off | Pass every coordinate through Web Mercator and back, as a hosted ArcGIS service does |
| `--mercator-resolution M` | 0.0001 | Grid size in metres used by the round trip |
| `--fail-on-request K` | off | Make the K-th data request fail (1 is the first). Address and layer-information requests are not counted |
| `--fail-mode MODE` | error | How that request fails: `error` (an error message), `http500` (a server error), `malformed` (broken data) or `timeout` (no answer) |
| `--timeout-sleep S` | 90 | Seconds to wait before hanging up in `timeout` mode |
| `--delay-ms N` | 0 | Wait N milliseconds before each data answer |
| `--quiet` | off | Turn off the request log |

The last six are for testing how the app copes with problems; leave them off
for normal use.

## The request log

Unless you use `--quiet`, the window prints one line per request: the time,
the address path, the starting row (`offset`), how many features were sent,
whether more follow (`exceeded=True`), and how many milliseconds it took.
Layer-information requests show `-` in those three places.

## If the browser blocks the requests

Recent Chrome versions apply "Private Network Access" rules when a web page
from the internet (an `https://` copy of the app) talks to a program on your
own computer. The server sends the permission headers Chrome asks for, but if
Chrome still blocks the requests, open the app from a local copy on your
computer instead of the online one, or try another browser.

## Credit

If your GeoPackage was built from OpenStreetMap data, anything you publish
using it needs the credit "© OpenStreetMap contributors".
