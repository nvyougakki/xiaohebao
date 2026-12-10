#!/usr/bin/env python3
"""Generate an arm64-only uni-app x runtime AAR from the HBuilderX export.

HBuilderX exports xhb-android/libs/app-runtime-release.aar (~120 MB). Most of
that size is a `prefab/` tree with full debug-size copies of libuniappx.so for
all ABIs. AGP never packages prefab/ into the APK, and this app only supports
arm64-v8a, so those entries can be removed without changing runtime behaviour.

Usage (from repository root):

    python xhb-android/tools/trim-runtime-aar.py

Output:

    xhb-android/libs/app-runtime-arm64-release.aar

Re-run this script whenever HBuilderX is upgraded / the app is re-exported, or
the runtime version will not match the generated front-end resources.
"""

from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[2]
LIBS = ROOT / "xhb-android" / "libs"
SOURCE = LIBS / "app-runtime-release.aar"
TARGET = LIBS / "app-runtime-arm64-release.aar"
DROP_PREFIXES = ("prefab/", "jni/x86_64/", "jni/armeabi-v7a/")


def main() -> None:
    if not SOURCE.is_file():
        raise SystemExit(f"missing source AAR: {SOURCE}")

    kept = dropped = 0
    with zipfile.ZipFile(SOURCE) as source, zipfile.ZipFile(
        TARGET, "w", zipfile.ZIP_DEFLATED, compresslevel=6
    ) as target:
        for info in source.infolist():
            if info.filename.startswith(DROP_PREFIXES):
                dropped += 1
                continue
            entry = zipfile.ZipInfo(info.filename, date_time=info.date_time)
            entry.compress_type = zipfile.ZIP_DEFLATED
            entry.external_attr = info.external_attr
            target.writestr(entry, source.read(info))
            kept += 1

    print(
        f"wrote {TARGET} "
        f"({TARGET.stat().st_size / 1024 / 1024:.1f} MB, "
        f"{kept} entries kept, {dropped} entries dropped)"
    )


if __name__ == "__main__":
    main()
