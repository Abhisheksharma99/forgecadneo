# Reddit Profile Posts — ForgeCadNeo

Post these to your own Reddit profile (u/username) to build account credibility before crossposting to engineering subreddits. Space posts 2-3 days apart. Each post is written in first person as the builder.

---

## Post 1: Introduction

**Title:** I'm building an AI tool that converts 2D engineering drawings to 3D STEP files. Here's why.

I spent years working with manufacturing teams that had filing cabinets full of legacy 2D drawings. Orthographic projections from the 80s and 90s, hand-drawn blueprints, scanned PDFs with coffee stains. Every time a supply chain partner needed a 3D model, someone had to sit down in SolidWorks and manually recreate the part. Four to eight hours per drawing, minimum.

That problem has been eating at me for a long time.

So I started building [ForgeCadNeo](https://forgecadneo.neocodehub.com) — a tool where you upload a 2D engineering drawing (orthographic projections, scanned blueprints, PDF prints) and the AI extracts dimensions, tolerances, and GD&T annotations, then generates a parametric 3D model. The output is real OpenSCAD code that compiles to STEP, STL, or IGES. Not a mesh approximation. Actual parametric geometry you can edit.

The harder problem turned out to be accuracy. Engineering drawings have so many conventions and ambiguities that even experienced engineers misread them. First-angle vs. third-angle projection. Whether "R10" means a radius or a reference dimension. Feature control frames that reference datum surfaces in specific orders. Teaching an AI to handle all of that has been the central challenge.

I also added a text-to-3D path — you can describe a part in plain English and get a parametric model back. That started as a debugging tool for me but people seem to genuinely use it.

The tool is live at [forgecadneo.com](https://forgecadneo.neocodehub.com) if anyone wants to try it. Free tier gives you 10 credits to test with.

I plan to post dev logs here as I keep building. What types of engineering drawings do you think would be hardest for AI to interpret accurately?

---

## Post 2: Dev Log #1 — Teaching AI to Read Engineering Drawings

**Title:** Dev log #1: The surprisingly hard problem of teaching AI to read engineering drawings

I have been building [ForgeCadNeo](https://forgecadneo.neocodehub.com), an AI tool that converts 2D engineering drawings to 3D STEP files. I want to share some of the technical challenges because they are genuinely interesting problems.

**The ambiguity problem.** Engineering drawings encode 3D information in 2D projections, but the encoding is lossy and convention-dependent. Consider a simple thing: "R10" on a drawing. Is it a 10mm radius on a fillet? A reference dimension that is not meant to be manufactured to? A callout on an arc? The answer depends on context — the leader line placement, whether there is a parenthetical, the drawing standard being used.

**First-angle vs. third-angle projection.** This is the one that catches even experienced engineers. The same set of orthographic views can represent two completely different parts depending on which projection convention was used. Many legacy drawings do not have the projection symbol. The AI has to infer it from geometric consistency between views.

**GD&T interpretation.** A feature control frame like `|⌖|0.05|A|B|C|` tells you that a position tolerance of 0.05mm is referenced to three datum surfaces in a specific order. The AI needs to understand not just the symbols but the datum reference frame and how it constrains the feature. Getting this wrong means the generated 3D model has incorrect tolerance zones.

**What actually worked.** I ended up with an approach where the AI generates structured CAD intent — a JSON representation of base sketches, extrusion operations, holes, fillets, chamfers, mirrors, and patterns. This intent then gets compiled to OpenSCAD code for geometry, and can also be replayed in pythonOCC for exact B-Rep STEP export.

The structured intent layer was the breakthrough. Instead of asking the AI to write CAD code directly from pixels, it reasons about the engineering meaning first.

For anyone working with legacy drawings — what drawing conventions give you the most trouble when converting manually?

---

## Post 3: Dev Log #2 — Multi-Model AI Architecture

**Title:** Dev log #2: Why I run 6 AI models on every engineering drawing and let them compete

One of the decisions I made early on with [ForgeCadNeo](https://forgecadneo.neocodehub.com) was to support multiple AI models rather than betting on a single one. Currently the system supports GPT-5.2, Claude Opus 4.6, Claude Sonnet 4.6, Gemini 3.1 Pro, GPT-4o, and Gemini 2.5 Flash.

Here is why.

**Different models have different strengths.** In my testing, Claude models tend to produce cleaner OpenSCAD code with better parametric structure. GPT models are often better at interpreting ambiguous orthographic projections and recovering correct geometry from noisy scans. Gemini models are fast and handle text-to-3D prompts well. No single model dominates across all drawing types.

**The competition approach.** Users can select which model to use, but the more interesting pattern is when someone is stuck — they try the same drawing with a different model and get a result that works. I have seen cases where one model completely misreads a first-angle projection but another nails it. Having options means fewer dead ends.

**The code generation challenge.** All six models generate OpenSCAD code, which means I need a robust parser and compiler regardless of which model produced the output. The models sometimes have different coding styles — some prefer nested difference() calls, others use sequential operations. The downstream compiler (OpenSCAD WASM in the browser) handles all of it, but the AI prompt engineering to get consistently compilable output from six different LLMs was a real grind.

**Vision capability matters.** For the drawing-to-3D pipeline, the model needs strong vision understanding. All six models support vision, but their accuracy on engineering drawing interpretation varies significantly. A complex GD&T callout that one model reads correctly, another might hallucinate.

Every model runs through the same structured intent pipeline I described in my last post. The intent layer normalizes the output so downstream processing is model-agnostic.

If you have used multiple AI models for technical tasks, which ones have surprised you with their capabilities? I am always curious about other people's experiences.

---

## Post 4: Feature Showcase — Assembly System

**Title:** Built an assembly system that auto-detects multi-part models and generates LEGO-style build instructions

This one took me longer than I expected.

When [ForgeCadNeo](https://forgecadneo.neocodehub.com) generates OpenSCAD code for a multi-part model — say a pen with a cap, body, grip section, and ink cartridge — the code naturally has multiple module definitions with an assembly section that positions them. I built a parser that detects this pattern automatically: if the generated code has 2+ modules and an assembly section (marked with `// [Assembly]`), it switches to assembly mode.

**How it works under the hood.** The assembly parser extracts each module as a standalone part with its own compilable OpenSCAD code. Each part gets compiled independently in its own WASM worker thread. The assembly section defines translate and rotate transforms that position parts relative to each other. The parser resolves all of this into a parts list with positions, rotations, and assembly step ordering.

**The viewer.** Once all parts are compiled, the assembly viewer renders them with several inspection modes:

- **Solid / X-Ray / Ghost / Wireframe** — four view modes for different inspection needs. X-Ray is translucent, Ghost is semi-transparent, Wireframe shows edges only.
- **Exploded view** — a slider that smoothly separates parts along their assembly directions so you can see how everything fits together.
- **Color-by-step** — each part gets a distinct color based on its assembly order, making it easy to see the build sequence.
- **Section cut** — clip the assembly along X, Y, or Z axis to see internal features and how parts interface.
- **Part isolation** — click any part to isolate it, or toggle visibility individually.
- **Inter-part measurements** — measure distances between any two parts.
- **BOM panel** — auto-generated bill of materials with CSV and JSON export.

The LEGO-style assembly instructions feature color-codes parts by assembly step so you can follow the build order visually.

I keep finding edge cases in the parser — nested transforms, computed positions using arithmetic expressions, modules that call other modules. The current implementation handles most real-world cases but complex kinematic assemblies still trip it up.

What kinds of assemblies would you want to generate from a text description? I am trying to build up a test suite of increasingly complex examples.

---

## Post 5: Feature Showcase — Free STEP/STL Viewer

**Title:** I built a free browser-based STEP/STL viewer with CAD editing tools — no login required

Side project within the main project: I needed a way for people to inspect their generated models, so I built a full 3D viewer. Then I realized it was useful as a standalone tool, so I made it publicly accessible at [forgecadneo.com/viewer](https://forgecadneo.neocodehub.com/viewer) with no login required.

**What it does.** Upload any STL or STEP file (up to 100MB) and get a full 3D viewer in the browser. But the interesting part is the editing toolbar — you can actually modify the geometry without any CAD software installed:

- **Boolean operations** — union, subtract, intersect. Add or cut shapes from your model.
- **Hole drilling** — specify diameter, depth, and position to add holes.
- **Fillet** — round edges with a specified radius.
- **Chamfer** — cut angled edges.
- **Shell** — hollow out a solid body with a specified wall thickness.
- **Mirror** — mirror geometry across X, Y, or Z axis.
- **Scale** — resize the entire model or along individual axes.
- **Undo** — full operation history so you can step back.

The operations run on the backend using pythonOCC (the Python binding for OpenCASCADE), which means you get real B-Rep operations, not mesh hacks. The result is downloadable as both STL and STEP.

**Why I built it.** Honestly, it started as a debugging tool for me. When the AI generates a model, I need to verify it quickly. But it turns out a lot of people just need to view a STEP file and do not want to open Fusion 360 or FreeCAD for a quick look. The editing tools are a bonus — sometimes you just need to add a mounting hole or fillet an edge without round-tripping through full CAD software.

The viewer has a feature tree that tracks every operation you apply, similar to the history tree in NX or SolidWorks.

Do you currently use any browser-based CAD viewers? What features would make one genuinely useful for your workflow?

---

## Post 6: Feature Showcase — Parametric Control

**Title:** Real-time parametric sliders for AI-generated 3D models — change dimensions without regenerating

One of the things that bothered me about other AI-to-3D tools is that you get a static mesh. Want to make the bracket 5mm wider? Regenerate the whole thing and hope the AI gives you something similar.

With [ForgeCadNeo](https://forgecadneo.neocodehub.com), the AI generates parametric OpenSCAD code. That means every dimension is a named variable at the top of the file:

```
width = 100;
height = 50;
thickness = 5;
hole_diameter = 8;
fillet_radius = 2;
```

These variables automatically become sliders in the UI. Drag a slider, the model recompiles in real-time via OpenSCAD WASM running in your browser. No server round-trip for parameter changes.

**The refinement loop.** Beyond sliders, there is a chat-based refinement system. You can say "make the walls thicker" or "add ventilation slots on the top face" and the AI modifies the OpenSCAD code while preserving your existing parameter structure. Every refinement creates a snapshot in the version timeline, so you can always go back to any previous state.

**The code editor.** For people who know OpenSCAD (or want to learn), there is a full code editor with syntax highlighting. You can manually tweak the generated code and see the preview update live. This is useful when the AI gets 90% right and you just need to adjust a dimension or move a feature.

**Why parametric matters for manufacturing.** If you are converting legacy drawings for a product family — say five sizes of the same bracket — parametric output means you convert once, then adjust parameters for each variant. That is a massive time multiplier compared to doing five separate manual conversions.

The version timeline tracks every change (AI generation, chat refinement, manual edit, parameter adjustment) with full undo capability.

What is your experience with parametric modeling? Do you find that AI-generated models need significant manual cleanup, or are they getting close to production-ready?

---

## Post 7: Feature Showcase — Text-to-3D

**Title:** "A gear with 24 teeth, module 2, 15mm thick with a 10mm center bore" — text to parametric 3D model in 30 seconds

The text-to-3D feature in [ForgeCadNeo](https://forgecadneo.neocodehub.com) started as a debugging tool. I needed a fast way to test whether the OpenSCAD compilation pipeline was working, so instead of uploading drawings, I would type a description and check if the output compiled correctly. Then people started actually using it.

**A concrete example.** I type: "A rectangular mounting bracket 100x50x5mm with 4 corner holes of 8mm diameter." The AI generates about 40 lines of parametric OpenSCAD code with variables for width, height, thickness, hole diameter, hole inset distance, and fillet radius. The model compiles in the browser via WASM and appears in the 3D viewer in roughly 30 seconds. Every dimension is adjustable via sliders.

**What surprised me.** People use this for things I did not anticipate. Fixture design — "I need a jig to hold a 50mm cylindrical part at 15 degrees." Enclosures — "a box with ventilation slots, 80mm diameter, 120mm tall." Quick prototyping — "a phone stand with adjustable angle, 100mm wide." Cable management clips, PCB standoffs, test fixtures. The common thread is parts where you know the requirements but drawing them in CAD would take 20 minutes to set up sketches and constraints.

**The quality question.** Is AI-generated geometry production-ready? Sometimes. Simple brackets, plates, enclosures — usually yes. Complex organic shapes, tight tolerance interfaces, thin-wall injection molding — usually no. The honest answer is that text-to-3D is best for rapid ideation, fixture design, and first-pass prototyping. For production parts, the drawing-to-3D pipeline with human review is more reliable.

**Multi-part works too.** You can describe assemblies in a single prompt: "A pen assembly with cap, body, grip, and ink cartridge." The system detects the multi-part intent and generates an assembly with individual components and positioning.

What parts would you generate from a text description if it actually worked well? I am building up a library of example prompts and would love to hear what people need.

---

## Post 8: Pain Point — The Legacy Drawing Backlog

**Title:** Your company probably has 10,000+ legacy 2D drawings sitting in filing cabinets. Here's what that actually costs.

I talk to a lot of manufacturing companies while building [ForgeCadNeo](https://forgecadneo.neocodehub.com), and the legacy drawing problem is almost universal. Every company over 20 years old has them. Filing cabinets, flat files, microfilm, scanned PDFs on a shared drive. Some companies have digitized images but not 3D models. A few have not even scanned them.

**The math is brutal.** A skilled mechanical engineer takes 4-8 hours to manually convert a single 2D drawing to a 3D CAD model. That includes interpreting the drawing, building the model in SolidWorks or NX, applying tolerances, and validating against the original. For a company with 5,000 legacy drawings:

- 5,000 drawings x 6 hours average = 30,000 engineer-hours
- At $75/hour fully loaded cost = $2.25 million
- One engineer working full-time = 15 years
- Team of 5 engineers = 3 years

Most companies cannot justify this cost, so the drawings stay in the cabinet. Then someone needs to manufacture a replacement part for a machine from 1995, and an engineer spends a day recreating the model from a wrinkled blueprint.

**The hidden costs nobody counts.** Every time an engineer manually references a paper drawing, that is lost productivity. Supply chain partners need STEP files, not paper — every manual conversion is a bottleneck. Insurance and compliance audits increasingly demand digital records. And the tribal knowledge embedded in those drawings (notes in the margins, non-standard callouts) is at risk every time a senior engineer retires.

**This is why I am building what I am building.** AI will not replace the engineer reviewing the output, but it can turn an 8-hour manual conversion into a 30-minute review-and-adjust cycle. The economics change completely when the per-drawing cost drops from $450 to $50.

Is your company sitting on a legacy drawing backlog? How do you currently handle it when someone needs a 3D model of an old part?

---

## Post 9: ROI Case Study

**Title:** Back-of-napkin ROI: 2,000 legacy drawings, 8,000 engineer-hours, and what AI assistance actually changes

I have been running the numbers on legacy drawing conversion with several companies while building [ForgeCadNeo](https://forgecadneo.neocodehub.com), and I want to share a realistic scenario. Not a marketing fantasy — an honest assessment of what AI can and cannot do here.

**The baseline.** A mid-size manufacturer with 2,000 legacy 2D drawings that need 3D STEP models for their PLM migration. Manual conversion estimate from their engineering team: 4 hours average per drawing (some are simple plates, some are complex multi-feature castings).

- 2,000 x 4 hours = 8,000 engineer-hours
- At $80/hour fully loaded = $640,000
- Timeline with 3 dedicated engineers: ~16 months

**With AI assistance.** Here is where I try to be honest. AI does not eliminate the engineer. What it changes is the workflow:

- AI generates a first-pass 3D model from the drawing: ~2 minutes
- Engineer reviews, adjusts parameters, refines via chat: ~45 minutes average
- Engineer validates dimensions against original drawing: ~15 minutes
- Total per drawing with AI: ~1 hour vs ~4 hours manual

That is roughly a 75% reduction in time, not 95%. The AI handles the tedious part (building the base geometry, adding standard features) and the engineer handles the judgment calls (ambiguous dimensions, non-standard features, tolerance interpretation).

**Revised numbers:**
- 2,000 x 1 hour = 2,000 engineer-hours
- At $80/hour = $160,000
- Timeline with 3 engineers: ~4 months
- Savings: $480,000 and 12 months

**The catch.** Not all drawings convert equally. Simple machined parts with clear orthographic views — 85%+ accuracy on first pass. Complex castings with multiple sections and hidden features — maybe 50% accuracy, requiring more manual intervention. Handwritten drawings with coffee stains — the AI struggles, and honestly so would most junior engineers.

Has anyone here been through a PLM migration that required mass drawing conversion? What was the actual per-drawing time and cost?

---

## Post 10: Behind the Scenes — Export Pipeline

**Title:** Behind the scenes: why your STEP file quality matters more than you think, and how I built the export pipeline

Most people treat file export as a solved problem. Click "Export as STEP" and you are done. But the quality difference between STEP files from different sources is massive, and it directly impacts downstream manufacturing workflows. Here is how the export pipeline works in [ForgeCadNeo](https://forgecadneo.neocodehub.com).

**The three approaches to STEP export.** When the AI generates a 3D model, it produces OpenSCAD code. OpenSCAD natively outputs STL (triangulated mesh). Getting from there to a manufacturing-grade STEP file is the interesting engineering problem.

1. **Intent replay via pythonOCC (best quality).** The AI generates a structured CAD intent — a JSON describing base sketches, extrusions, holes, fillets, chamfers, mirrors, and patterns. This intent gets replayed in pythonOCC (the Python binding for OpenCASCADE) to build a proper B-Rep solid. The STEP exporter writes AP214 format with sub-micron precision (1e-6 mm tolerance), exact 3D surface curves, and metadata compatible with NX, SolidWorks, Fusion 360, Creo, and CATIA.

2. **STL via WASM (fastest).** For quick preview and 3D printing, OpenSCAD compiles to STL directly in the browser via WebAssembly. No server round-trip. The mesh quality is controlled by the `$fn` parameter in the generated code.

3. **STL-to-STEP fallback.** When intent replay is not possible (complex AI-generated code that does not map cleanly to structured operations), the system sews the STL mesh into a solid body and exports STEP. This preserves dimensions but loses the sharp B-Rep edges — flat faces become faceted approximations. It works, but intent replay is always preferred.

**Why this matters.** A STEP file with exact B-Rep surfaces machines differently than one with tessellated approximations. CNC toolpath generators produce cleaner, more efficient cuts from exact surfaces. Injection mold tooling requires exact surface definitions. FEA simulations mesh more reliably from clean B-Rep geometry.

What CAD interchange formats do you use most in your workflow? Is STEP still the universal standard, or are you seeing more adoption of STEP AP242 or 3MF?

---

## Post 11: Community Question

**Title:** What's the hardest type of engineering drawing to convert to 3D? I want to stress-test my tool.

I have been building [ForgeCadNeo](https://forgecadneo.neocodehub.com) — an AI tool that converts 2D engineering drawings to 3D STEP files — and I have reached the point where I need harder test cases.

The easy stuff works well: machined prismatic parts with clear orthographic views, standard dimensioning, well-formatted title blocks. Brackets, plates, simple housings. The AI handles these with 80-90% accuracy on the first pass.

But I know there are drawing types that will break it, and I would rather find those failure modes now than have users discover them.

**What I already know is hard:**

- **Sheet metal with bend tables.** The flat pattern to folded state transformation requires interpreting K-factors and bend allowances that vary by material and thickness. The AI sometimes gets the folded geometry right but the flat pattern wrong, or vice versa.
- **Castings with draft angles and parting lines.** Multiple section views, hidden lines everywhere, complex internal geometry. These drawings were hard for humans too.
- **Weldment drawings.** Multi-piece fabrications where the drawing shows the welded assembly but you need individual part models.
- **Drawings with extensive GD&T.** Feature control frames with composite tolerances, projected tolerance zones, or profile callouts that define complex surface boundaries.
- **First-angle projection without the symbol.** If the drawing does not explicitly state the projection convention, the AI has to figure it out from geometric consistency, and it does not always get it right.
- **Scanned blueprints with poor quality.** Faded dimensions, coffee stains, handwritten notes over printed text.

**What I want from you:** What is the hardest drawing type you have had to interpret in your career? Not necessarily to stump the AI — I genuinely want to understand where the difficult cases are so I can improve the system.

If you have a non-proprietary drawing that would make a good stress test, I would happily run it through the system and share the results.

---

## Post 12: Milestone/Update Post

**Title:** 6-month update on building an AI tool for engineering drawing conversion — what shipped, what failed, and what's next

I have been posting dev logs here about [ForgeCadNeo](https://forgecadneo.neocodehub.com), the AI tool I am building to convert 2D engineering drawings to 3D STEP files. Time for a progress update.

**What shipped and works well:**
- Six AI models (GPT-5.2, Claude Opus 4.6, Claude Sonnet 4.6, Gemini 3.1 Pro, GPT-4o, Gemini 2.5 Flash) available for generation — users can pick the model that works best for their drawing type
- Multi-part assembly detection and viewer with exploded views, X-Ray mode, section cuts, BOM export, and color-coded assembly instructions
- Free public STEP/STL viewer with CAD editing tools (boolean ops, fillets, chamfers, shell, mirror, scale) at /viewer — no login required
- Parametric slider control with real-time WASM compilation in the browser
- Chat-based model refinement with version history and full undo
- STEP AP214 export via pythonOCC intent replay with sub-micron precision
- Organization and team features with role-based access control
- API keys for programmatic access

**What failed or needed major rework:**
- My first approach to STEP export (direct mesh conversion) produced terrible quality. Had to build the structured intent system and pythonOCC replay pipeline from scratch.
- Assembly detection initially used regex pattern matching on the OpenSCAD output. Broke constantly. Rewrote it as a proper parser with brace-depth tracking and transform extraction.
- Early AI prompts produced inconsistent OpenSCAD code. Spent weeks on prompt engineering to get reliable, compilable output across all six models.

**What is next:**
- Batch processing for bulk legacy drawing conversion
- Improved sheet metal and weldment support
- Better handling of scanned drawings with OCR preprocessing
- Assembly constraint solver (right now positioning is based on AI-generated transforms, not geometric constraints)

If you are a mechanical engineer, manufacturing engineer, or CAD/PLM professional and want to beta test any of these upcoming features, I would genuinely appreciate the feedback. You can try the current version at [forgecadneo.com](https://forgecadneo.neocodehub.com) — the free tier gives you 10 credits.

What feature would be most valuable for your workflow? I want to prioritize based on what real engineers actually need.
