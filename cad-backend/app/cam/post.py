"""
G-code post-processors for common mill controls.

Toolpaths are built control-agnostically as a list of Move records; a Post
renders them into the dialect a given machine expects. The differences that
actually matter between controls are the program header and footer, how a tool
change is written, and whether canned drilling cycles exist at all — Grbl has
no G81/G83/G84, so those are expanded into explicit moves.

Output is millimetre G-code (G21) unless the post is asked for inch (G20), in
which case coordinates are converted on the way out. Nothing here rounds
tolerances into the part: coordinates are emitted at 4 decimals in mm and 5 in
inch, which is finer than any mill's resolution.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import List, Optional, Sequence, Tuple

MM_PER_INCH = 25.4


@dataclass
class Move:
    """One motion command in millimetres, machine coordinates."""
    kind: str  # "rapid" | "feed" | "drill" | "tap" | "dwell"
    x: Optional[float] = None
    y: Optional[float] = None
    z: Optional[float] = None
    feed: Optional[float] = None
    # Drill/tap cycles
    retract_z: Optional[float] = None
    peck: Optional[float] = None
    pitch: Optional[float] = None
    comment: Optional[str] = None


@dataclass
class Operation:
    """A single tool's worth of work."""
    name: str
    tool_number: int
    tool_name: str
    tool_diameter_mm: float
    rpm: int
    coolant: str  # "flood" | "mist" | "off"
    moves: List[Move] = field(default_factory=list)
    comment: Optional[str] = None


@dataclass
class Program:
    name: str
    operations: List[Operation] = field(default_factory=list)
    safe_z_mm: float = 5.0
    clearance_z_mm: float = 15.0


class Post:
    """Base dialect: LinuxCNC-flavoured RS-274, which most controls accept."""

    name = "generic"
    supports_canned_cycles = True
    uses_tool_length_offset = True
    program_number: Optional[int] = None

    def __init__(self, units: str = "mm"):
        if units not in ("mm", "inch"):
            raise ValueError("units must be 'mm' or 'inch'")
        self.units = units

    # -- coordinate formatting ------------------------------------------------

    def _c(self, mm: float) -> str:
        if self.units == "inch":
            return f"{mm / MM_PER_INCH:.5f}"
        return f"{mm:.4f}"

    def _f(self, mm_min: float) -> str:
        if self.units == "inch":
            return f"{mm_min / MM_PER_INCH:.2f}"
        return f"{mm_min:.1f}"

    # -- program structure ----------------------------------------------------

    def header(self, program: Program) -> List[str]:
        return [
            f"({program.name[:60]})",
            f"(Post: {self.name}  Units: {self.units})",
            "G17 " + ("G20" if self.units == "inch" else "G21") + " G90 G94",
            "G54",
            "G40 G49 G80",
        ]

    def footer(self, program: Program) -> List[str]:
        return ["M09", "M05", "G53 G00 Z0", "M30", "%"]

    def tool_change(self, op: Operation) -> List[str]:
        out = [
            "",
            f"({op.name} - T{op.tool_number} {op.tool_name} "
            f"D{op.tool_diameter_mm:.3f}mm)",
            "M09",
            "M05",
            f"T{op.tool_number} M06",
            f"S{op.rpm} M03",
        ]
        if self.uses_tool_length_offset:
            out.append(f"G43 H{op.tool_number}")
        out.append(self._coolant(op.coolant))
        return [line for line in out if line is not None]

    def _coolant(self, coolant: str) -> Optional[str]:
        return {"flood": "M08", "mist": "M07"}.get(coolant, "M09")

    # -- motion ---------------------------------------------------------------

    def _axes(self, m: Move) -> str:
        parts = []
        if m.x is not None:
            parts.append(f"X{self._c(m.x)}")
        if m.y is not None:
            parts.append(f"Y{self._c(m.y)}")
        if m.z is not None:
            parts.append(f"Z{self._c(m.z)}")
        return " ".join(parts)

    def move(self, m: Move) -> List[str]:
        if m.kind == "rapid":
            line = f"G00 {self._axes(m)}".rstrip()
        elif m.kind == "feed":
            line = f"G01 {self._axes(m)} F{self._f(m.feed or 0)}"
        elif m.kind == "dwell":
            line = "G04 P0.5"
        elif m.kind in ("drill", "tap"):
            return self.cycle(m)
        else:
            raise ValueError(f"Unknown move kind: {m.kind}")
        if m.comment:
            line += f" ({m.comment})"
        return [line]

    def cycle(self, m: Move) -> List[str]:
        """Canned drilling or tapping cycle."""
        if not self.supports_canned_cycles:
            return self._expand_cycle(m)
        r = self._c(m.retract_z or 0)
        z = self._c(m.z or 0)
        xy = self._axes(Move("rapid", x=m.x, y=m.y))
        if m.kind == "tap":
            return [f"G84 {xy} Z{z} R{r} F{self._f(m.feed or 0)}"]
        if m.peck:
            return [
                f"G83 {xy} Z{z} R{r} Q{self._c(m.peck)} F{self._f(m.feed or 0)}"
            ]
        return [f"G81 {xy} Z{z} R{r} F{self._f(m.feed or 0)}"]

    def _expand_cycle(self, m: Move) -> List[str]:
        """Long-hand drilling for controls without canned cycles (Grbl)."""
        out = [f"G00 X{self._c(m.x or 0)} Y{self._c(m.y or 0)}"]
        retract = m.retract_z or 0.0
        target = m.z or 0.0
        out.append(f"G00 Z{self._c(retract)}")
        if m.peck:
            depth = retract
            while depth > target:
                depth = max(target, depth - m.peck)
                out.append(f"G01 Z{self._c(depth)} F{self._f(m.feed or 0)}")
                out.append(f"G00 Z{self._c(retract)}")
                if depth <= target:
                    break
                out.append(f"G00 Z{self._c(depth + 0.5)}")
        else:
            out.append(f"G01 Z{self._c(target)} F{self._f(m.feed or 0)}")
        out.append(f"G00 Z{self._c(retract)}")
        return out

    def end_cycle(self) -> List[str]:
        return ["G80"] if self.supports_canned_cycles else []

    # -- assembly -------------------------------------------------------------

    def render(self, program: Program) -> str:
        lines = self.header(program)
        for op in program.operations:
            lines.extend(self.tool_change(op))
            in_cycle = False
            for m in op.moves:
                if m.kind in ("drill", "tap"):
                    in_cycle = True
                elif in_cycle:
                    lines.extend(self.end_cycle())
                    in_cycle = False
                lines.extend(self.move(m))
            if in_cycle:
                lines.extend(self.end_cycle())
            lines.append(f"G00 Z{self._c(program.clearance_z_mm)}")
        lines.extend(self.footer(program))
        return "\n".join(lines) + "\n"


class LinuxCNCPost(Post):
    name = "linuxcnc"

    def footer(self, program: Program) -> List[str]:
        return ["M09", "M05", "G53 G00 Z0", "M30"]


class Mach3Post(LinuxCNCPost):
    name = "mach3"


class HaasPost(Post):
    name = "haas"

    def header(self, program: Program) -> List[str]:
        return [
            "%",
            f"O00001 ({program.name[:40]})",
            f"(Post: Haas  Units: {self.units})",
            "G00 G17 G40 G49 G80 G90",
            ("G20" if self.units == "inch" else "G21"),
            "G54",
        ]

    def footer(self, program: Program) -> List[str]:
        return ["M09", "M05", "G53 G00 Z0.", "G53 G00 Y0.", "M30", "%"]


class FanucPost(HaasPost):
    name = "fanuc"

    def header(self, program: Program) -> List[str]:
        return [
            "%",
            f"O0001 ({program.name[:40]})",
            f"(Post: Fanuc  Units: {self.units})",
            "G17 G40 G49 G80 G90 G94",
            ("G20" if self.units == "inch" else "G21"),
            "G54",
        ]


class GrblPost(Post):
    """Grbl and most hobby controls: no canned cycles, no tool length offsets,
    no automatic tool change — the operator swaps tools at a program pause."""

    name = "grbl"
    supports_canned_cycles = False
    uses_tool_length_offset = False

    def header(self, program: Program) -> List[str]:
        return [
            f"({program.name[:60]})",
            "(Post: Grbl - manual tool changes, no canned cycles)",
            "G17 " + ("G20" if self.units == "inch" else "G21") + " G90",
        ]

    def tool_change(self, op: Operation) -> List[str]:
        return [
            "",
            f"(--- Change to T{op.tool_number}: {op.tool_name} "
            f"D{op.tool_diameter_mm:.3f}mm ---)",
            "M05",
            "M00",  # pause for the operator
            f"S{op.rpm} M03",
        ]

    def footer(self, program: Program) -> List[str]:
        return ["M05", "M30"]


POSTS = {
    "linuxcnc": LinuxCNCPost,
    "mach3": Mach3Post,
    "haas": HaasPost,
    "fanuc": FanucPost,
    "grbl": GrblPost,
}


def get_post(name: str, units: str = "mm") -> Post:
    cls = POSTS.get((name or "").lower())
    if cls is None:
        raise ValueError(
            f"Unknown post-processor '{name}'. Available: {', '.join(sorted(POSTS))}"
        )
    return cls(units=units)
