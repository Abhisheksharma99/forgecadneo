"""
G-code export by orchestrating the OrcaSlicer CLI.

The frontend uploads its WASM-compiled STL (same artifact used for STEP/3MF/DXF);
we slice it into printer-ready `.gcode` using a generic FDM profile (0.2mm layer,
0.4mm nozzle, PLA, ~220mm bed — the Ender-3 V3 KE preset that ships with OrcaSlicer).

Slicing requires the OrcaSlicer binary. It is discovered at runtime; if absent the
endpoint degrades gracefully (HTTP 501) rather than failing the whole app. Override
the binary with the ORCASLICER_BIN env var.
"""
from pathlib import Path
import os
import shutil
import subprocess
import tempfile
import uuid

# Default generic FDM preset (process / machine / filament) shipped inside the
# OrcaSlicer app bundle. Resolved relative to the binary so they travel together.
_DEFAULT_PROCESS = "Creality/process/0.20mm Standard @Creality Ender3V3KE.json"
_DEFAULT_MACHINE = "Creality/machine/Creality Ender-3 V3 KE 0.4 nozzle.json"
_DEFAULT_FILAMENT = "Creality/filament/Creality Generic PLA @Ender-3V3-all.json"

_MACOS_CANDIDATES = [
    "/Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer",
]
_NIX_CANDIDATES = ["orca-slicer", "OrcaSlicer", "orcaslicer"]

# Module-level cache: None = not yet resolved; (value,) = resolved (value may be str or None)
_orcaslicer_cache: tuple[str | None] | None = None


def _reset_orcaslicer_cache() -> None:
    """Reset the slicer detection cache (useful for tests)."""
    global _orcaslicer_cache
    _orcaslicer_cache = None


def find_orcaslicer() -> str | None:
    """Return the OrcaSlicer executable path, or None if not installed.

    Result is cached after the first call to avoid repeated filesystem probes.
    """
    global _orcaslicer_cache
    if _orcaslicer_cache is not None:
        return _orcaslicer_cache[0]
    env_bin = os.getenv("ORCASLICER_BIN")
    if env_bin and Path(env_bin).is_file():
        _orcaslicer_cache = (env_bin,)
        return env_bin
    for path in _MACOS_CANDIDATES:
        if Path(path).is_file():
            _orcaslicer_cache = (path,)
            return path
    for name in _NIX_CANDIDATES:
        found = shutil.which(name)
        if found:
            _orcaslicer_cache = (found,)
            return found
    _orcaslicer_cache = (None,)
    return None


def slicer_available() -> bool:
    return find_orcaslicer() is not None


def _profiles_dir(executable: str) -> Path:
    """Locate the bundled system profiles directory relative to the binary."""
    # macOS app bundle: .../Contents/MacOS/OrcaSlicer -> .../Contents/Resources/profiles
    mac_dir = Path(executable).resolve().parent.parent / "Resources" / "profiles"
    if mac_dir.is_dir():
        return mac_dir
    # Allow explicit override for non-macOS installs.
    env_dir = os.getenv("ORCASLICER_PROFILES_DIR")
    if env_dir and Path(env_dir).is_dir():
        return Path(env_dir)
    raise FileNotFoundError(
        "Could not locate OrcaSlicer system profiles. Set ORCASLICER_PROFILES_DIR."
    )


def convert_stl_to_gcode(stl_path: str, part_name: str = "model") -> str:
    """Slice an STL into G-code with the default generic FDM profile.

    Returns the output .gcode path. Raises RuntimeError if no slicer is available
    or slicing fails.
    """
    executable = find_orcaslicer()
    if not executable:
        raise RuntimeError(
            "No slicer installed. Install OrcaSlicer (brew install --cask orcaslicer) "
            "or set ORCASLICER_BIN."
        )

    profiles = _profiles_dir(executable)
    process = profiles / _DEFAULT_PROCESS
    machine = profiles / _DEFAULT_MACHINE
    filament = profiles / _DEFAULT_FILAMENT
    for f in (process, machine, filament):
        if not f.is_file():
            raise RuntimeError(f"Bundled slicer profile missing: {f}")

    out_dir = Path(tempfile.gettempdir()) / "forgecad_exports" / uuid.uuid4().hex
    out_dir.mkdir(parents=True, exist_ok=True)
    datadir = Path(tempfile.mkdtemp(prefix="orca_data_"))

    cmd = [
        executable,
        "--datadir", str(datadir),
        "--load-settings", f"{process};{machine}",
        "--load-filaments", str(filament),
        "--outputdir", str(out_dir),
        "--slice", "0",
        stl_path,
    ]

    try:
        result = subprocess.run(
            cmd, capture_output=True, text=True, timeout=180
        )
    except subprocess.TimeoutExpired:
        raise RuntimeError("Slicing timed out (model too complex).")
    finally:
        shutil.rmtree(datadir, ignore_errors=True)

    # OrcaSlicer writes plate_1.gcode (or <name>.gcode) into the output dir.
    gcodes = sorted(out_dir.glob("*.gcode"), key=lambda p: p.stat().st_size, reverse=True)
    if not gcodes:
        raise RuntimeError(
            f"Slicing produced no G-code. Slicer output: {result.stderr.strip()[:400] or result.stdout.strip()[:400]}"
        )

    final = out_dir / f"{part_name}.gcode"
    if gcodes[0] != final:
        gcodes[0].rename(final)
    return str(final)
