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
LOCAL_CHIPS = (
    "room-mcp23017",
    "haven-mcp23017",
    "command-mcp23017",
)


def validate_chip_json(payload: bytes, expected_name: str) -> dict:
    definition = json.loads(payload.decode("utf-8"))
    if definition.get("name") != expected_name:
        raise ValueError("chip.json has the wrong chip name")
    pins = set(definition.get("pins", []))
    required = {"SDA", "SCL", "A0", "A1", "A2", "RESET", "VDD", "GND"}
    required.update(f"GPA{index}" for index in range(8))
    required.update(f"GPB{index}" for index in range(8))
    if not required.issubset(pins):
        raise ValueError("chip.json is missing MCP23017 pins")
    return definition


def validate(name: str, payload: bytes) -> None:
    digest = hashlib.sha256(payload).hexdigest()
    if digest != EXPECTED_SHA256[name]:
        raise ValueError(f"unexpected SHA-256 for {name}: {digest}")
    if name == "chip.wasm":
        if not payload.startswith(b"\x00asm"):
            raise ValueError("chip.wasm is not a WebAssembly binary")
        return
    validate_chip_json(payload, "mcp23017")


def build_local_chips(chip_wasm: bytes, chip_json: bytes) -> dict[str, bytes]:
    definition = validate_chip_json(chip_json, "mcp23017")
    files = {}
    for name in LOCAL_CHIPS:
        instance = dict(definition)
        instance["name"] = name
        instance_json = (json.dumps(instance, indent=2) + "\n").encode("utf-8")
        validate_chip_json(instance_json, name)
        files[f"{name}.wasm"] = chip_wasm
        files[f"{name}.json"] = instance_json
    return files


def verify_base_files() -> dict[str, bytes]:
    files = {}
    for name in EXPECTED_SHA256:
        path = PROJECT / name
        if not path.is_file():
            raise FileNotFoundError(f"missing {path}")
        payload = path.read_bytes()
        validate(name, payload)
        files[name] = payload
    return files


def verify_existing() -> None:
    base_files = verify_base_files()
    expected_instances = build_local_chips(base_files["chip.wasm"], base_files["chip.json"])
    for name, expected in expected_instances.items():
        path = PROJECT / name
        if not path.is_file():
            raise FileNotFoundError(f"missing {path}")
        if path.read_bytes() != expected:
            raise ValueError(f"local chip instance is not prepared correctly: {path}")


def write_local_chips(chip_wasm: bytes, chip_json: bytes) -> None:
    files = build_local_chips(chip_wasm, chip_json)
    for name, payload in files.items():
        (PROJECT / name).write_bytes(payload)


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
    local_files = build_local_chips(files["chip.wasm"], files["chip.json"])
    files.update(local_files)
    # Do not leave a partially updated chip if validation fails.
    for name, payload in files.items():
        (PROJECT / name).write_bytes(payload)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="validate existing files without network")
    parser.add_argument("--force", action="store_true", help="download again even when files exist")
    args = parser.parse_args()
    try:
        if args.check:
            verify_existing()
            print("MCP23017 chip files are present and verified.")
            return 0
        base_paths_exist = all((PROJECT / name).is_file() for name in EXPECTED_SHA256)
        if args.force or not base_paths_exist:
            download_chip()
        else:
            base_files = verify_base_files()
            write_local_chips(base_files["chip.wasm"], base_files["chip.json"])
        verify_existing()
    except (OSError, ValueError, zipfile.BadZipFile, json.JSONDecodeError) as error:
        print(f"Wokwi chip setup failed: {error}", file=sys.stderr)
        return 1
    print("Prepared the pinned MCP23017 chip and three isolated local instances (v0.0.1).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
