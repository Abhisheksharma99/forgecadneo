"""
SCAD Executor - Run OpenSCAD to Generate STL/3MF

This is Layer 3 from Fix_agents_and_3d_models.txt:
- Takes OpenSCAD code
- Executes via OpenSCAD CLI
- Returns STL/3MF file

For the backend, we use OpenSCAD CLI (not WASM).
WASM is for the frontend (like NeoCad does).

Prerequisites:
    brew install openscad  # macOS
    apt install openscad   # Linux
    choco install openscad # Windows
"""

import subprocess
import tempfile
import os
import shutil
from pathlib import Path
from typing import Dict, Any, Optional, Tuple
import uuid


class SCADExecutionError(Exception):
    """Raised when OpenSCAD execution fails."""

    def __init__(self, message: str, stderr: str = "", returncode: int = -1):
        super().__init__(message)
        self.stderr = stderr
        self.returncode = returncode


class SCADExecutor:
    """
    Execute OpenSCAD programs to generate mesh files.

    Example:
        executor = SCADExecutor()
        stl_path = executor.execute(scad_code, output_format="stl")
    """

    def __init__(self, openscad_path: Optional[str] = None, timeout: int = 120):
        """
        Args:
            openscad_path: Path to OpenSCAD executable. If None, searches PATH.
            timeout: Execution timeout in seconds
        """
        self.openscad_path = openscad_path or self._find_openscad()
        self.timeout = timeout
        self.temp_dir = Path(tempfile.gettempdir()) / "scad_executor"
        self.temp_dir.mkdir(exist_ok=True)

    def _find_openscad(self) -> str:
        """Find OpenSCAD executable in common locations."""
        # Common paths to check
        paths_to_check = [
            # macOS
            "/Applications/OpenSCAD.app/Contents/MacOS/OpenSCAD",
            "/opt/homebrew/bin/openscad",
            "/usr/local/bin/openscad",
            # Linux
            "/usr/bin/openscad",
            "/usr/local/bin/openscad",
            # Windows
            "C:/Program Files/OpenSCAD/openscad.exe",
            "C:/Program Files (x86)/OpenSCAD/openscad.exe",
        ]

        # First check PATH
        openscad_in_path = shutil.which("openscad")
        if openscad_in_path:
            return openscad_in_path

        # Then check common locations
        for path in paths_to_check:
            if os.path.exists(path):
                return path

        raise SCADExecutionError(
            "OpenSCAD not found. Please install OpenSCAD or provide the path.\n"
            "Install with: brew install openscad (macOS) or apt install openscad (Linux)"
        )

    def execute(
        self,
        scad_code: str,
        output_format: str = "stl",
        parameters: Optional[Dict[str, Any]] = None,
        resolution: int = 50
    ) -> str:
        """
        Execute OpenSCAD code and return path to output file.

        Args:
            scad_code: OpenSCAD source code
            output_format: Output format (stl, 3mf, off, amf, csg)
            parameters: Parameter overrides for the model
            resolution: $fn value for curves

        Returns:
            Path to generated file

        Raises:
            SCADExecutionError: If execution fails
        """
        # Create unique ID for this execution
        exec_id = str(uuid.uuid4())[:8]
        input_file = self.temp_dir / f"{exec_id}.scad"
        output_file = self.temp_dir / f"{exec_id}.{output_format}"

        # Write SCAD code to file
        with open(input_file, "w") as f:
            f.write(scad_code)

        # Build command
        cmd = [
            self.openscad_path,
            "-o", str(output_file),
            f"--enable=manifold",
            f"--enable=fast-csg",
        ]

        # Add parameter overrides
        if parameters:
            for name, value in parameters.items():
                if isinstance(value, str):
                    cmd.append(f"-D{name}=\"{value}\"")
                else:
                    cmd.append(f"-D{name}={value}")

        # Add input file
        cmd.append(str(input_file))

        try:
            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=self.timeout
            )

            if result.returncode != 0:
                raise SCADExecutionError(
                    f"OpenSCAD execution failed",
                    stderr=result.stderr,
                    returncode=result.returncode
                )

            if not output_file.exists():
                raise SCADExecutionError(
                    f"Output file was not created",
                    stderr=result.stderr
                )

            return str(output_file)

        except subprocess.TimeoutExpired:
            raise SCADExecutionError(
                f"OpenSCAD execution timed out after {self.timeout} seconds"
            )

        except FileNotFoundError:
            raise SCADExecutionError(
                f"OpenSCAD executable not found at: {self.openscad_path}"
            )

    def execute_to_bytes(
        self,
        scad_code: str,
        output_format: str = "stl",
        parameters: Optional[Dict[str, Any]] = None
    ) -> bytes:
        """
        Execute OpenSCAD and return file contents as bytes.

        Args:
            scad_code: OpenSCAD source code
            output_format: Output format
            parameters: Parameter overrides

        Returns:
            File contents as bytes
        """
        output_path = self.execute(scad_code, output_format, parameters)

        with open(output_path, "rb") as f:
            data = f.read()

        # Cleanup temp file
        try:
            os.remove(output_path)
        except:
            pass

        return data

    def validate(self, scad_code: str) -> Tuple[bool, str]:
        """
        Validate OpenSCAD code without generating output.

        Args:
            scad_code: OpenSCAD source code

        Returns:
            Tuple of (is_valid, error_message)
        """
        exec_id = str(uuid.uuid4())[:8]
        input_file = self.temp_dir / f"{exec_id}_validate.scad"

        with open(input_file, "w") as f:
            f.write(scad_code)

        cmd = [
            self.openscad_path,
            "--export-format=echo",  # Just parse, don't render
            "-o", "/dev/null",  # Discard output
            str(input_file)
        ]

        try:
            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=30
            )

            # Cleanup
            try:
                os.remove(input_file)
            except:
                pass

            if result.returncode == 0:
                return True, ""
            else:
                return False, result.stderr

        except subprocess.TimeoutExpired:
            return False, "Validation timed out"

        except Exception as e:
            return False, str(e)

    def cleanup_old_files(self, max_age_hours: int = 24):
        """Remove temp files older than max_age_hours."""
        import time

        cutoff = time.time() - (max_age_hours * 3600)

        for file in self.temp_dir.iterdir():
            try:
                if file.stat().st_mtime < cutoff:
                    file.unlink()
            except:
                pass


# Singleton executor instance
_executor: Optional[SCADExecutor] = None


def get_executor() -> SCADExecutor:
    """Get or create the singleton SCAD executor."""
    global _executor
    if _executor is None:
        try:
            _executor = SCADExecutor()
        except SCADExecutionError as e:
            # OpenSCAD not available - return a dummy that will error on use
            print(f"Warning: {e}")
            _executor = None
            raise
    return _executor


def execute_scad(
    code: str,
    output_format: str = "stl",
    parameters: Optional[Dict[str, Any]] = None
) -> str:
    """
    Convenience function to execute OpenSCAD code.

    Args:
        code: OpenSCAD source code
        output_format: Output format (stl, 3mf, etc.)
        parameters: Optional parameter overrides

    Returns:
        Path to generated file
    """
    executor = get_executor()
    return executor.execute(code, output_format, parameters)


def generate_stl_from_intent(intent) -> str:
    """
    Generate STL from CADIntent.

    This is the full pipeline:
    Intent -> OpenSCAD Code -> STL File

    Args:
        intent: CADIntent object or dict

    Returns:
        Path to generated STL file
    """
    from .scad_program_builder import build_scad_from_intent

    # Build OpenSCAD code from intent
    scad_code = build_scad_from_intent(intent)

    # Execute to generate STL
    return execute_scad(scad_code, output_format="stl")


def check_openscad_available() -> Tuple[bool, str]:
    """
    Check if OpenSCAD is available on this system.

    Returns:
        Tuple of (is_available, message)
    """
    try:
        executor = SCADExecutor()
        return True, f"OpenSCAD found at: {executor.openscad_path}"
    except SCADExecutionError as e:
        return False, str(e)
