#!/usr/bin/env python3
"""Prepare the pinned MCP23017 Wokwi chip for VS Code/CLI, without secrets.

The repository keeps the third-party WASM artifact out of Git. This script
 downloads it from the public GitHub archive and verifies its SHA-256 digest.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
from pathlib import Path
import sys
import urllib.request
import zipfile

PROJECT = Path(__file__).resolve().parent
ARCHIVE_URL = (
    "https://codeload.github.com/mohankumargupta/wokwi-mcp23017/"
    "zip/refs/tags/v0.0.1"
)
EXPECTED_SHA256 = {
    "chip.json": "b1e4d30e9fe3cb1440fabe98b3ad4ae299aa6a2823011140331f92a752f54300",
    "chip.wasm": "c658a388b2e7eb4a17528b2dc29ed0564982d9f4dec4967363866383c866e4bb",
}


def validate(name: str, payload: bytes) -> None:
    digest = hashlib.sha256(payload).hexdigest()
    if digest != EXPECTED_SHA256[name]:
        raise ValueError(f"unexpected SHA-256 for {name}: {digest}")
    if name == "chip.wasm":
        if not payload.startswith(b"\x00asm"):
            raise ValueError("chip.wasm is not a WebAssembly binary")
        return
    definition = json.loads(payload.decode("utf-8"))
    if definition.get("name") != "mcp23017":
        raise ValueError("chip.json has the wrong chip name")
    pins = set(definition.get("pins", []))
    required = {"SDA", "SCL", "A0", "A1", "A2", "RESET", "VDD", "GND"}
    required.update(f"GPA{index}" for index in range(8))
    required.update(f"GPB{index}" for index in range(8))
    if not required.issubset(pins):
        raise ValueError("chip.json is missing MCP23017 pins")


def verify_existing() -> None:
    for name in EXPECTED_SHA256:
        path = PROJECT / name
        if not path.is_file():
            raise FileNotFoundError(f"missing {path}")
        validate(name, path.read_bytes())


def download_chip() -> None:
    request = urllib.request.Request(ARCHIVE_URL, headers={"User-Agent": "smart-home-wokwi-setup"})
    with urllib.request.urlopen(request, timeout=60) as response:
        archive = response.read()
    files: dict[str, bytes] = {}
    with zipfile.ZipFile(io.BytesIO(archive)) as bundle:
        for name in EXPECTED_SHA256:
            suffix = f"/dist/{name}"
            matches = [entry for entry in bundle.namelist() if entry.endswith(suffix)]
            if len(matches) != 1:
                raise ValueError(f"expected one {suffix} in the pinned archive")
            payload = bundle.read(matches[0])
            validate(name, payload)
            files[name] = payload
    # Do not leave a partially updated chip if validation fails.
    for name, payload in files.items():
        (PROJECT / name).write_bytes(payload)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="validate existing files without network")
    parser.add_argument("--force", action="store_true", help="download again even when files exist")
    args = parser.parse_args()
    try:
        if args.check or ((PROJECT / "chip.wasm").exists() and (PROJECT / "chip.json").exists() and not args.force):
            verify_existing()
            print("MCP23017 chip files are present and verified.")
            return 0
        download_chip()
        verify_existing()
    except (OSError, ValueError, zipfile.BadZipFile, json.JSONDecodeError) as error:
        print(f"Wokwi chip setup failed: {error}", file=sys.stderr)
        return 1
    print("Prepared shared-wokwi/chip.wasm and shared-wokwi/chip.json (v0.0.1).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
