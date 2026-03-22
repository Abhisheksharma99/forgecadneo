# STEP vs STL vs IGES: Which 3D File Format Should You Use?

**Published:** March 2026 | **Reading Time:** 12 min | **Category:** Engineering Fundamentals

**Meta Description:** STEP vs STL vs IGES vs SCAD -- comprehensive comparison of 3D CAD file formats. Learn when to use each format, conversion tips, and how to export all formats from one platform.

---

You have a 3D model. Now you need to send it to someone -- a manufacturer, a colleague, a client, a 3D printing service. They ask: "What format can you send it in?"

And suddenly you are staring at a dropdown menu with a dozen options: STEP, STL, IGES, OBJ, SCAD, 3MF, BREP, SAT, X_T, JT...

Choosing the wrong format means lost data, failed imports, manufacturing errors, or hours of rework. Choosing the right format means your file opens cleanly on the other end, retains the information that matters, and works seamlessly in the recipient's workflow.

This guide covers the four most important 3D file formats for engineering and manufacturing -- STEP, STL, IGES, and OpenSCAD -- explains when to use each one, and helps you make the right choice every time.

## The Two Fundamental Types of 3D Representation

Before comparing specific formats, you need to understand the fundamental divide in how computers represent 3D shapes.

### Boundary Representation (B-rep)

B-rep models define a solid by describing its exact surfaces, edges, and vertices using mathematical equations. A cylinder is stored as an actual cylindrical surface equation, not an approximation. This means:

- Geometry is mathematically exact
- You can measure any point on any surface with perfect precision
- Surfaces can be modified, filleted, chamfered, and combined with boolean operations
- File sizes are relatively small for the amount of geometric detail
- CNC toolpaths can be generated directly from the surfaces

STEP and IGES are B-rep formats.

### Mesh (Tessellation)

Mesh models approximate 3D shapes using a network of flat polygonal faces, almost always triangles. A cylinder is represented as a series of flat triangular strips arranged in a tube. This means:

- Geometry is always an approximation (though it can be very fine)
- Curved surfaces have visible facets if the mesh is too coarse
- Files can be very large for highly detailed models
- Simple to render and process
- Universal support across virtually all 3D software

STL is a mesh format.

### Why This Matters

If you send a B-rep file to a CNC shop, they can generate toolpaths that follow the exact mathematical surfaces. If you send a mesh file, the toolpaths follow the flat triangular approximations, which can produce visible faceting on curved surfaces.

If you send a B-rep file to a 3D printing service, their slicer needs to convert it to a mesh anyway. Sending STL directly saves them a step.

The right format depends on what the recipient needs to do with the data.

## STEP: The Engineering Standard

### What Is STEP?

STEP (Standard for the Exchange of Product Data) is an ISO standard (ISO 10303) for representing 3D CAD data. It is the most widely used format for exchanging engineering data between different CAD systems.

### Technical Details

- **Data type:** B-rep (exact geometry)
- **File extensions:** `.step`, `.stp`, `.p21`
- **Standard:** ISO 10303
- **Text-based:** Yes (human-readable, though not human-friendly)
- **Assembly support:** Yes
- **Color/material data:** Yes (in AP214 and AP242)
- **Tolerance/PMI data:** Yes (in AP242)

### STEP Application Protocols Explained

Not all STEP files are created equal. The format has evolved through several Application Protocols (APs):

**AP203 (Configuration Controlled 3D Design)** is the most widely supported version. It stores 3D geometry and basic product structure. Nearly every CAD system can read and write AP203. However, it does not include color, material, or presentation data. If your model appears gray or white when imported, it was likely saved as AP203.

**AP214 (Core Data for Automotive Mechanical Design)** extends AP203 with color, layers, and presentation data. Despite "automotive" in the name, it is used across all industries. Most modern CAD systems default to AP214 for STEP export. This is typically the best choice for general exchange.

**AP242 (Managed Model-based 3D Engineering)** is the newest and most comprehensive version. It includes everything in AP214 plus:

- **Product Manufacturing Information (PMI)** -- GD&T annotations, tolerances, surface finish callouts
- **Tessellated geometry** -- mesh data alongside B-rep for visualization
- **Composite material definitions** -- layup sequences for composite structures
- **Kinematic data** -- motion constraints for mechanisms

AP242 is increasingly required in aerospace and defense procurement (particularly for AS9100 and MIL-STD compliance) and is supported by all major CAD systems released after 2015.

### When to Use STEP

- Sharing models between different CAD systems (SolidWorks to CATIA, Fusion 360 to NX, etc.)
- Sending models to CNC machine shops
- Archiving engineering data for long-term storage
- Regulatory submissions requiring vendor-neutral formats
- Any time you need the recipient to be able to modify the geometry

### STEP Strengths

- Universal CAD system support
- Exact geometry preservation
- Assembly structure retention
- ISO-standardized (not controlled by any single vendor)
- Human-readable text format (good for version control and auditing)

### STEP Weaknesses

- Larger file sizes than binary formats
- No built-in compression
- Feature history is lost (you get the final shape, not how it was built)
- Some CAD systems produce non-compliant STEP files that cause import issues

## STL: The 3D Printing Standard

### What Is STL?

STL (Stereolithography, sometimes backronymed as Standard Tessellation Language) is the oldest and most widely used format for 3D printing. It was created by 3D Systems in 1987 for their stereolithography machines.

### Technical Details

- **Data type:** Triangular mesh
- **File extensions:** `.stl`
- **Standard:** De facto (no formal ISO/ANSI standard)
- **Text-based:** Both ASCII and binary versions exist
- **Assembly support:** No (single body only)
- **Color/material data:** No
- **Tolerance/PMI data:** No

### How STL Represents Geometry

An STL file is simply a list of triangles. Each triangle is defined by three vertices (x, y, z coordinates) and a normal vector (which side is "outside"). That is it. No curves, no surfaces, no metadata. Just triangles.

This extreme simplicity is both its greatest strength and its greatest weakness.

A sphere in STL is not a sphere -- it is a polyhedron made of flat triangular faces. The more triangles you use, the smoother it looks, but it is never mathematically exact. A high-resolution STL of a golf ball might contain 500,000 triangles and be 25 MB, while the STEP equivalent might be 200 KB.

### When to Use STL

- 3D printing (FDM, SLA, SLS, MJF, DMLS)
- 3D scanning output (most scanners produce mesh data)
- Visual rendering and animation (gaming, VFX)
- Finite element analysis (FEA) mesh generation
- Any time exact geometry is not critical

### STL Strengths

- Universal support across 3D printers and slicers
- Simple format that is easy to process programmatically
- Works well for visual applications
- Small file size for simple geometry
- Supported by every 3D software tool ever made

### STL Weaknesses

- Geometry is approximate, not exact
- No assembly support (one body per file)
- No color, material, or metadata
- File size grows rapidly with geometric complexity
- Not suitable for CNC machining of precision parts
- Cannot be easily modified (adding a hole to an STL is much harder than adding one to a STEP)

## IGES: The Legacy Format

### What Is IGES?

IGES (Initial Graphics Exchange Specification) was the original standard for CAD data exchange, first published in 1980. It predates STEP by over a decade and was the go-to format for interoperability for nearly 20 years.

### Technical Details

- **Data type:** B-rep and wireframe
- **File extensions:** `.igs`, `.iges`
- **Standard:** ANSI/US PRO/IPO-100 (last updated 1996)
- **Text-based:** Yes (fixed-width column format)
- **Assembly support:** Limited
- **Color/material data:** Basic
- **Tolerance/PMI data:** No

### The Current State of IGES

IGES has been officially superseded by STEP. The IGES committee formally recommended migration to STEP in 1996, and no new versions of the IGES standard have been published since.

However, IGES refuses to die. Many legacy systems, particularly in aerospace, defense, and heavy industry, still use IGES as their primary exchange format. Some older CNC controllers only accept IGES. And many long-term archival systems have decades of IGES files that cannot be easily migrated.

### When to Use IGES

- Interfacing with legacy CAD/CAM systems that do not support STEP
- Working with older CNC controllers
- Exchanging surface data (IGES handles individual surfaces well)
- When a vendor or customer specifically requests it

### When NOT to Use IGES

- Any new project where STEP is an option
- When you need assembly data
- When you need PMI or tolerance data
- For long-term archival of new designs (use STEP AP242 instead)

### IGES Strengths

- Extremely broad legacy support
- Good surface data representation
- Well-understood format with decades of implementation experience

### IGES Weaknesses

- No longer maintained or updated
- Weaker solid model support than STEP
- Inconsistent implementations across vendors
- Larger files than STEP for equivalent geometry
- Assembly support is unreliable

## OpenSCAD: The Programmer's Format

### What Is OpenSCAD?

OpenSCAD is unique among CAD formats because it is not really a data format -- it is a programming language for creating 3D geometry. An OpenSCAD file is a script that *describes how to build* a model, not the model itself.

### Technical Details

- **Data type:** Constructive Solid Geometry (CSG) script
- **File extensions:** `.scad`
- **Standard:** Open source
- **Text-based:** Yes (source code)
- **Assembly support:** Yes (through modules)
- **Color/material data:** Basic
- **Parametric:** Fully parametric by nature

### Why OpenSCAD Matters

OpenSCAD is relevant to this comparison because it offers something no other format does: **full parametric control through code.** When ForgeCadNeo generates a 3D model from a text description or 2D drawing, it produces OpenSCAD code. This means:

- Every dimension is a variable that can be changed
- The model can be regenerated with different parameters instantly
- The design intent is captured in the code, not just the final shape
- The file is version-controllable with Git (unlike binary CAD files)

### When to Use OpenSCAD

- Parametric designs where dimensions need to change frequently
- Parts that need to be customized for different configurations
- Open-source hardware projects
- Programmatic generation of geometry
- When you want full design history and rationale in a text file

### OpenSCAD Strengths

- Fully parametric
- Text-based (great for version control)
- Open source and free
- Reproducible (same script always produces the same model)
- Excellent for automated generation

### OpenSCAD Weaknesses

- Not directly usable by CNC machines or 3D printers (must be exported to STEP or STL)
- Steep learning curve for non-programmers
- Limited freeform surface capabilities
- Rendering can be slow for complex models
- Not supported by mainstream CAD systems for import

## Format Comparison Table

| Feature | STEP | STL | IGES | OpenSCAD |
|---|---|---|---|---|
| Geometry type | B-rep (exact) | Mesh (approximate) | B-rep (exact) | CSG (exact) |
| Precision | Exact | Resolution-dependent | Exact | Exact |
| Assembly support | Yes | No | Limited | Yes (modules) |
| Color/material | AP214+ | No | Basic | Basic |
| Tolerances/PMI | AP242 | No | No | No |
| Parametric | No | No | No | Yes |
| File size (typical bracket) | 50-200 KB | 500 KB-5 MB | 100-400 KB | 1-10 KB |
| CNC machining | Excellent | Poor | Good | Via export |
| 3D printing | Via conversion | Excellent | Via conversion | Via export |
| Version control | Possible (text) | Difficult (binary) | Possible (text) | Excellent (text) |
| Actively maintained | Yes (AP242) | De facto | No (since 1996) | Yes |

## Decision Flowchart

Use this guide to choose the right format:

**What is the recipient going to do with this file?**

- **CNC machining or precision manufacturing** --> STEP (AP214 or AP242)
- **3D printing** --> STL (or 3MF if supported)
- **Import into their CAD system for modification** --> STEP (AP214)
- **Regulatory archival or compliance submission** --> STEP (AP242)
- **Legacy system that only reads IGES** --> IGES
- **Parametric customization or open-source sharing** --> OpenSCAD
- **Visual rendering or animation** --> STL or OBJ
- **Not sure** --> STEP (it is the safest default)

**If you can only remember one rule:** when in doubt, send STEP. It preserves the most information and is the most widely supported format for engineering data.

## Format Conversion Tips

### STEP to STL

This is a one-way, lossy conversion. You are converting exact geometry to an approximation. Key settings:

- **Chord tolerance** controls how closely the triangles follow the original curves. Lower values mean more triangles and larger files but better accuracy. For 3D printing, 0.01 mm is usually sufficient.
- **Angle tolerance** controls the maximum angle between adjacent triangle normals. 15 degrees is a good default.

### STL to STEP

This is the hard direction. Converting triangles back to exact surfaces requires surface fitting algorithms and is never perfect. Tools exist (MeshLab, Geomagic, SpaceClaim), but results vary. Avoid this conversion if possible by keeping the original STEP file.

### IGES to STEP

Generally straightforward. Most CAD systems can open IGES and save as STEP. Some surface stitching may be required if the IGES file contains individual surfaces rather than a complete solid.

### OpenSCAD to STEP/STL

OpenSCAD can export directly to STL. For STEP export, ForgeCadNeo's platform handles the conversion from OpenSCAD source code to STEP using a dedicated compilation pipeline.

## Export Every Format from ForgeCadNeo

One of the practical challenges with format conversion is having the right tools. Different export formats often require different software. ForgeCadNeo eliminates this by supporting export in all four major formats from a single platform:

- **STEP** -- for CAD exchange and CNC machining
- **STL** -- for 3D printing
- **IGES** -- for legacy system compatibility
- **OpenSCAD** -- for parametric editing and version control

Whether you created the model through 2D-to-3D conversion, text-to-3D generation, or editing in the free viewer, you can export in any format with a single click.

**[Export any format at forgecadneo.com](https://forgecadneo.com)**

## Frequently Asked Questions

### Can I open a STEP file in a 3D printing slicer?

Most slicers (Cura, PrusaSlicer, Bambu Studio) do not natively open STEP files. You need to convert to STL first. ForgeCadNeo's free viewer can do this conversion for you: open the STEP file at [forgecadneo.com/viewer](https://forgecadneo.com/viewer) and export as STL.

### Is IGES being phased out?

Slowly, yes. No new versions have been published since 1996, and the industry is migrating to STEP. However, IGES will likely remain in use for decades due to the vast installed base of legacy systems.

### What is 3MF and should I use it instead of STL?

3MF (3D Manufacturing Format) is a modern replacement for STL that supports color, materials, and multiple objects in a single file. It is increasingly supported by 3D printers and slicers. For 3D printing, 3MF is technically superior to STL. However, STL's universal support means it remains the safest choice when you are unsure what the recipient can handle.

### Does converting to STEP lose my feature history?

Yes. STEP stores the final geometry, not the sequence of features used to create it. If you need to preserve the modeling history, you must use the native format of your CAD system (e.g., `.SLDPRT` for SolidWorks, `.ipt` for Inventor).

---

*ForgeCadNeo is an AI-powered CAD platform that exports in STEP, STL, IGES, and OpenSCAD formats. Convert 2D drawings to 3D, generate parts from text, or use the free viewer at [forgecadneo.com](https://forgecadneo.com).*
