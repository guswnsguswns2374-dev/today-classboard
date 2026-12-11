"""Build the release files for 오늘우리반.

    python tools/build_release.py <runtime-folder> [out-folder]

<runtime-folder> is an extracted copy of the app (ClassBoard.exe, *.dll,
locales/, resources/ ...). Its resources/app.asar is replaced with a fresh
build of ./app, and out-folder (default ./dist) receives:

    app.asar          - what installed copies download to update themselves
    app.asar.sha256   - its checksum (the updater refuses a mismatch)
    ClassBoard_v<version>.zip - the full program, for a first install
"""
import hashlib, json, os, shutil, subprocess, sys, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
runtime = os.path.abspath(sys.argv[1])
out = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, "dist"))
version = json.load(open(os.path.join(ROOT, "app", "package.json"), encoding="utf-8"))["version"]
assert os.path.isfile(os.path.join(runtime, "ClassBoard.exe")), "ClassBoard.exe not found in " + runtime

os.makedirs(out, exist_ok=True)
asar = os.path.join(out, "app.asar")
subprocess.check_call([sys.executable, "-I", os.path.join(ROOT, "tools", "asar_pack.py"), os.path.join(ROOT, "app"), asar])
digest = hashlib.sha256(open(asar, "rb").read()).hexdigest()
open(asar + ".sha256", "w", encoding="ascii", newline="\n").write(digest + "  app.asar\n")

shutil.copyfile(asar, os.path.join(runtime, "resources", "app.asar"))
shutil.copyfile(os.path.join(ROOT, "사용설명서.txt"), os.path.join(runtime, "README.txt"))

top = "오늘우리반"
zpath = os.path.join(out, "ClassBoard_v%s.zip" % version)
with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for dirpath, dirnames, filenames in os.walk(runtime):
        dirnames.sort()
        for f in sorted(filenames):
            full = os.path.join(dirpath, f)
            z.write(full, os.path.join(top, os.path.relpath(full, runtime)).replace(os.sep, "/"))
print("version", version)
print("app.asar sha256", digest)
print("zip", zpath)
