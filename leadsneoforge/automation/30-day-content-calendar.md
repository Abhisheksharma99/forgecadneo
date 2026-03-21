# ForgeCadNeo — 30-Day Social Media Content Calendar

**Period:** March 10 - April 8, 2026
**Platforms:** Reddit profile + LinkedIn + Twitter/X
**Posting cadence:** 1 post per day
**Brand voice:** Technical authority, builder transparency, conversational but precise. No hype. Show the work.
**URL:** https://forgecadneo.com

---

# WEEK 1: Core Product and Primary Use Case (2D to 3D)

---

## Day 1 — Launch: What ForgeCadNeo Does
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Clear, concise product introduction focused on the core value proposition.

### Post Content

We built ForgeCadNeo to solve a problem that costs manufacturing companies thousands of engineer-hours every year: converting legacy 2D engineering drawings into 3D CAD models.

Here is what it does. You upload a 2D engineering drawing -- orthographic projections, scanned PDFs, annotated blueprints, hand-drawn sketches -- and our AI reads the actual dimensions, tolerances, and GD&T annotations to generate a parametric 3D model. Not a traced outline with extruded depth. A dimensionally accurate solid body.

The output is a STEP file (AP214, ISO 10303-21) that imports cleanly into SolidWorks, Fusion 360, NX, or any standards-compliant CAD system. You can also export STL for 3D printing or IGES for legacy compatibility.

What makes this different from other AI CAD tools: six frontier AI models (GPT-5.2, Claude Opus 4.6, Claude Sonnet 4.6, Gemini 3.1 Pro, GPT-4o, Gemini 2.5 Flash) independently interpret your drawing and compete to produce the most accurate reconstruction. You compare results and pick the best one.

There is also a text-to-3D mode. Describe a part in plain English and get a parametric 3D model in roughly 30 seconds.

Free tier is live with 3 credits. No credit card required. I would genuinely appreciate feedback from anyone who works with engineering drawings daily.

forgecadneo.com

### Visual/Animation Suggestion
Screen recording (60 seconds): Start on the ForgeCadNeo landing page. Upload a moderately complex 2D engineering drawing (a flanged bracket or housing with multiple views). Show the upload completing, the AI processing indicator, then the 3D model appearing in the Three.js viewer. Rotate the model with orbit controls to show it from multiple angles. End by clicking the STEP export button. Keep the recording clean -- no mouse hesitation, smooth transitions.

### Hashtags
#CAD #MechanicalEngineering #ManufacturingAI #STEP #DigitalTransformation #EngineeringDesign #AIinManufacturing

### Cross-post Targets
r/cad, r/engineering, r/SideProject

---

## Day 2 — The Legacy Drawing Problem
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Agitate the pain point every manufacturing engineer recognizes but nobody talks about publicly.

### Post Content

Every manufacturing company has the same hidden liability. Filing cabinets full of 2D engineering drawings. Thousands of them. Some on vellum. Some on paper that is starting to yellow. All representing parts that are still in production.

The math on digitizing them is brutal:

- Average manual conversion time: 4-8 hours per drawing in SolidWorks or Fusion 360
- Average backlog at a mid-size manufacturer: 2,000+ drawings
- Total effort: 8,000 to 16,000 engineer-hours
- At loaded engineering cost ($75-120/hr): $600K to $1.9M just to digitize what you already designed

Most companies do not do it. The drawings stay in the cabinet. The institutional knowledge stays locked in a format that cannot be searched, modified, or fed into a modern PLM system. And every time a legacy part needs to be remanufactured or modified, someone starts from scratch.

This is not an engineering challenge. It is a data conversion bottleneck. And it should be automated.

That is the specific problem we built ForgeCadNeo to solve. Upload a 2D drawing, get a dimensionally accurate 3D STEP file in minutes instead of hours. The AI reads dimensions and GD&T -- not just geometry outlines.

What does your legacy drawing backlog look like? I am genuinely curious about the scale of this problem across different industries.

### Visual/Animation Suggestion
Split-image graphic. Left side: a photograph of an actual filing cabinet drawer pulled open with engineering drawings visible (stock photo or staged photo of real paper drawings). Right side: the ForgeCadNeo interface showing a 3D model in the viewer with the STEP export button visible. Overlay text at the bottom: "8,000 engineer-hours or 1 afternoon. Your choice." Keep the design clean -- dark background matching the ForgeCadNeo UI aesthetic.

### Hashtags
#Manufacturing #LegacyData #DigitalTransformation #MechanicalEngineering #CAD #EngineeringProblems

### Cross-post Targets
r/mechanicalengineering, r/manufacturing, r/machinists

---

## Day 3 — 7-Step Drawing Workflow Walkthrough
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Show the exact technical pipeline that makes 2D-to-3D conversion work, building credibility through transparency.

### Post Content

People ask how ForgeCadNeo actually interprets a 2D engineering drawing. Here is the exact 7-step pipeline.

Step 1 -- Upload. You provide the drawing. Scanned PDF, photograph, exported image, or digital CAD printout. Multiple orthographic views on a single sheet are expected.

Step 2 -- Crop Views. The system identifies and isolates individual views from the drawing sheet. Front view, top view, side view, section views, detail views. Each is extracted as a separate region for analysis.

Step 3 -- Extract Dimensions. This is where most AI CAD tools fail. We do not trace geometry lines. We read the dimension callouts, leader lines, and annotations. 25.4mm means 25.4mm, not "approximately this many pixels wide."

Step 4 -- Interpret GD&T. Position tolerances, surface finish symbols, datum references, material callouts. The information that tells a machinist how to actually make the part.

Step 5 -- Build Geometry. The AI synthesizes all extracted information into parametric OpenSCAD code. Solid modeling operations: extrusions, revolutions, boolean operations, fillets, chamfers.

Step 6 -- Feature Tree. The generated model has an inspectable feature tree. You can see every operation, verify dimensions, and modify parameters directly.

Step 7 -- Export. Download as STEP (AP214), STL, IGES 5.3, or raw OpenSCAD source code. The STEP output is compiled via pythonOCC for manufacturing-grade solid geometry.

Each step is visible in the UI. Nothing is a black box.

### Visual/Animation Suggestion
Screen recording (90 seconds) or a series of 7 sequential screenshots stitched into a carousel/slideshow. Walk through each step using a real drawing: (1) the upload dialog with a drawing file selected, (2) the cropped views panel showing isolated orthographic projections, (3) the dimension extraction overlay with callouts highlighted, (4) GD&T annotations being recognized, (5) the OpenSCAD code being generated in the code editor panel, (6) the 3D model appearing in the viewer with the feature tree visible, (7) the export dialog showing STEP/STL/IGES/SCAD options. Number each frame 1-7 with a brief label.

### Hashtags
#CAD #EngineeringWorkflow #AIEngineering #STEP #2Dto3D #MechanicalDesign #ManufacturingTech

### Cross-post Targets
r/cad, r/engineering, r/SolidWorks

---

## Day 4 — Multi-Model AI Architecture (6 Models Compete)
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Explain the technical differentiator of having 6 frontier AI models compete on every generation.

### Post Content

One of the most common questions I get about ForgeCadNeo: "Which AI model do you use?"

The answer is all of them. Simultaneously.

When you submit a drawing or text prompt, six frontier AI models independently generate a 3D reconstruction:

- GPT-5.2 (OpenAI's latest)
- Claude Opus 4.6 (Anthropic's strongest reasoning model)
- Claude Sonnet 4.6 (fast, with extended thinking)
- Gemini 3.1 Pro (Google's flagship)
- GPT-4o (multimodal, fast)
- Gemini 2.5 Flash (with extended thinking, optimized for speed)

Each model has different strengths. Some excel at interpreting complex geometric relationships. Others are better at reading dimension callouts from noisy scans. Some produce cleaner feature trees. Others handle assemblies with more precision.

Rather than betting on a single model and hoping it handles every edge case, we let them compete. You see all the results, compare the 3D outputs in the viewer, and pick the one that best matches your drawing.

This matters because AI model performance varies significantly depending on part complexity, drawing quality, and geometric features. A model that perfectly reconstructs a turned shaft might struggle with sheet metal. Having six options means you are never stuck with a single model's blind spots.

The models generate parametric OpenSCAD code that compiles in your browser via WASM. No server-side rendering bottleneck. The 3D preview is instant.

### Visual/Animation Suggestion
Screen recording (45-60 seconds): Show the generation interface after submitting a prompt or drawing. Display the model selection panel where all 6 AI models are listed with their generation status (loading indicators, then completed). Click through 3-4 of the model outputs, showing the 3D viewer updating with each model's different interpretation of the same input. Highlight the visual differences between outputs -- one might have sharper fillets, another might interpret a feature differently. End on the best result selected.

### Hashtags
#AIModels #GPT5 #Claude #Gemini #CAD #GenerativeAI #MechanicalEngineering

### Cross-post Targets
r/MachineLearning, r/artificial, r/engineering

---

## Day 5 — Dimension and GD&T Extraction Deep Dive
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Technical deep dive that demonstrates the difference between "AI traces shapes" and "AI reads engineering data."

### Post Content

The hardest technical challenge in converting 2D drawings to 3D is not generating geometry. It is reading the drawing correctly.

A 2D engineering drawing is dense with information that requires domain expertise to interpret:

Dimension callouts are not decoration. They are the ground truth. When a drawing says a bore diameter is 12.70mm with a tolerance of plus 0.02 minus 0.00, that is a press-fit specification. Getting it wrong by 0.1mm means the part does not work.

GD&T symbols encode manufacturing intent. A position tolerance of 0.05mm referenced to datum A-B-C tells you exactly how that feature must relate to the rest of the part. Without interpreting this, you have a pretty shape but not a manufacturable part.

Drawing conventions matter. First-angle versus third-angle projection changes how views map to 3D space. Section views (A-A, B-B) reveal internal features. Detail views show small features at magnified scale. Auxiliary views show true lengths of angled surfaces.

ForgeCadNeo's AI is trained to interpret all of this. It does not just detect lines and arcs. It reads the annotations, understands the projection system, correlates dimensions across views, and builds geometry that matches the design intent.

The output is parametric. Every dimension in the generated OpenSCAD code corresponds to a dimension on your drawing. You can verify them one by one, and you can adjust them with parametric sliders if the AI misreads something.

This is what separates a demo from a production tool.

### Visual/Animation Suggestion
Annotated screenshot or screen recording. Start with a 2D engineering drawing loaded in ForgeCadNeo that has visible dimension callouts, GD&T symbols, and multiple views. Use arrows or highlight boxes to call out specific elements the AI is reading: a dimension callout being mapped to a parameter in the code, a GD&T position symbol being interpreted, section view lines corresponding to internal features in the 3D model. Show the split view with the drawing on one side and the parametric code on the other, with matching dimensions highlighted in the same color.

### Hashtags
#GDandT #DimensionExtraction #MechanicalEngineering #CADAutomation #PrecisionManufacturing #EngineeringDrawings

### Cross-post Targets
r/mechanicalengineering, r/GDandT (if exists), r/manufacturing

---

## Day 6 — STEP Export Quality: Why Format Matters
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Educational content that positions ForgeCadNeo's STEP output as manufacturing-grade, not demo-grade.

### Post Content

A quick technical reference on 3D file formats that matters more than most engineers realize.

STL (stereolithography): A mesh of triangles. No curves, no feature history, no tolerances. Good for 3D printing. Terrible for manufacturing. When you send an STL to a machine shop, someone has to rebuild the model from scratch before they can program the CNC.

IGES (Initial Graphics Exchange Specification): Version 5.3, from 1996. Still widely used, especially in legacy systems. Supports curves and surfaces but not solid bodies. Data loss during translation is common. You have probably experienced "IGES heal" operations in your CAD system.

STEP AP214 (ISO 10303-21): The current standard for manufacturing data exchange. Proper B-rep solid geometry. Colors, layers, organizational data. Imports cleanly into SolidWorks, Fusion 360, NX, CATIA, Creo. When you open a well-formed STEP file, you get a real solid body you can fillet, chamfer, and feature-recognize.

ForgeCadNeo exports STEP via pythonOCC, which is the Python binding for Open CASCADE -- the same geometry kernel used in FreeCAD. The output is a proper B-rep solid, not a tessellated mesh wrapped in a STEP container.

This means the files we generate can go directly into your manufacturing workflow. They boolean correctly. They fillet without failures. They import without the "1,247 surfaces need stitching" warning.

We also export STL (compiled via WASM in-browser for instant download), IGES 5.3, and raw OpenSCAD source code for full parametric control.

### Visual/Animation Suggestion
Side-by-side comparison graphic or screen recording. Show the same part in three formats: (1) STL view in the ForgeCadNeo viewer with wireframe mode enabled, showing the triangulated mesh -- zoom in to show faceted curves, (2) the same part as a STEP file opened in the viewer with smooth shaded mode -- curves are clean and continuous, (3) the export dialog showing all four format options (STEP, STL, IGES, SCAD) with STEP highlighted. Optionally include a brief clip of the exported STEP file being opened in a separate CAD tool (FreeCAD or an online STEP viewer) to prove import quality.

### Hashtags
#STEP #STL #IGES #CADFormats #ManufacturingData #MechanicalEngineering #FileFormats

### Cross-post Targets
r/cad, r/3Dprinting, r/engineering

---

## Day 7 — ROI Case Study: 2,000 Drawings, 8,000 Hours
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Concrete business case with real numbers that resonates with engineering managers and operations leaders.

### Post Content

Let me walk through the ROI math on legacy drawing conversion because the numbers are genuinely staggering.

The scenario: a mid-size machine shop with 2,000 legacy 2D engineering drawings from the 1980s and 1990s. Parts still in production. Customers still ordering them. But every time a modification is needed or a new quote is requested, someone manually recreates the 3D model from the paper drawing.

Manual conversion cost:
- Average time per drawing: 4 hours (simple parts faster, complex housings take a full day)
- Total engineer-hours: 8,000
- Loaded engineering cost at $100/hr: $800,000
- Calendar time with 2 dedicated engineers: approximately 2 years
- Opportunity cost: those engineers are not designing new products

With automated 2D-to-3D conversion:
- Average processing time per drawing: 5-15 minutes for AI generation plus engineer verification
- Engineering review: 15-30 minutes per part (checking dimensions, verifying features)
- Total time per drawing: approximately 30-45 minutes
- Total hours for 2,000 drawings: approximately 1,000-1,500 hours
- Time savings: 80-85%

The first batch of 50 drawings processed in a single afternoon. Not because the AI is perfect on every part -- it is not. But getting 80-90% of the geometry correct in minutes and then spending 15 minutes verifying and adjusting is dramatically faster than starting from a blank sketch in SolidWorks.

The biggest surprise: the hardest drawings for humans (complex multi-view projections with section views and dozens of dimensions) are often where the AI saves the most time, because correlating information across views is exactly what large language models are good at.

### Visual/Animation Suggestion
Infographic-style image with the ROI comparison. Two columns: "Manual" and "ForgeCadNeo." Rows for time per drawing, total hours, cost, and calendar time. Use the ForgeCadNeo dark UI color scheme. Include a simple bar chart showing 8,000 hours vs. 1,250 hours. At the bottom, a small screenshot of the ForgeCadNeo viewer with a completed 3D model and the text "Same part. 85% less time."

### Hashtags
#ROI #ManufacturingEfficiency #DigitalTransformation #EngineeringManagement #CAD #LegacyModernization #IndustrialProductivity

### Cross-post Targets
r/manufacturing, r/engineering, r/IndustrialEngineering

---

# WEEK 2: Text-to-3D and Refinement Features

---

## Day 8 — Text-to-3D Showcase with Concrete Example
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Demonstrate the text-to-3D feature with a specific, relatable engineering part.

### Post Content

Sometimes you do not have a drawing. You have an idea. And you need a 3D model of it in the next five minutes.

ForgeCadNeo's text-to-3D mode takes a plain-English description and generates a parametric 3D model in roughly 30 seconds.

Here is a real example. I typed:

"Create a flanged bearing housing with a 25mm bore, 60mm flange diameter, 4 M6 mounting holes on a 50mm bolt circle, 35mm overall height, and a 3mm fillet on the bore-to-flange transition."

Thirty seconds later: a complete parametric model with every dimension matching the specification. The bore is 25mm. The flange is 60mm. The bolt holes are M6 on a 50mm BCD. The fillet is 3mm.

The model is fully parametric OpenSCAD code. I can open the code editor and change the bore to 30mm. I can drag the parametric sliders to adjust the flange diameter. Every modification recompiles in the browser via WASM instantly.

Then I export it as STEP for my CNC workflow, or STL for a quick 3D print prototype.

This is not a replacement for proper engineering design. But for quick concepts, fixture design, tooling, jigs, brackets, adapters, and the hundred small parts that do not justify opening SolidWorks -- it is remarkably effective.

The key is that the output is parametric, not frozen geometry. You can refine it conversationally: "Make the walls thicker" or "Add a keyway to the bore." The AI modifies the existing model rather than starting over.

### Visual/Animation Suggestion
Screen recording (60-75 seconds): Show the ForgeCadNeo prompt input field. Type (or paste) the flanged bearing housing description from the post. Submit it. Show the AI model selection and generation in progress. When the 3D model appears in the viewer, slowly orbit it to show all features -- the flange, mounting holes, bore, fillet. Then switch to the code editor panel briefly to show the parametric OpenSCAD code. Finally, drag one of the parametric sliders (e.g., bore diameter) and show the model updating in real time. End on the export dialog.

### Hashtags
#TextTo3D #ParametricDesign #RapidPrototyping #CAD #AIEngineering #MechanicalDesign #GenerativeDesign

### Cross-post Targets
r/3Dprinting, r/cad, r/engineering

---

## Day 9 — Chat-Based Refinement Loop
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Show that ForgeCadNeo is not "generate once and hope" -- it is an iterative design conversation.

### Post Content

The first AI-generated 3D model is almost never the final one. That is by design.

ForgeCadNeo has a chat-based refinement system. After the initial generation, you can describe modifications in natural language and the AI updates the existing model rather than starting from scratch.

Here is what a real refinement session looks like:

Initial prompt: "Create a motor mount plate, 120mm x 80mm, 5mm thick, with a central 40mm bore and four M8 corner mounting holes."

The AI generates the base part. I inspect it in the 3D viewer. The geometry is correct, but I realize I need a few changes.

Refinement 1: "Add a 10mm raised boss around the central bore, 8mm tall."
The AI adds the boss. The rest of the geometry stays intact.

Refinement 2: "Add 2mm fillets to all exterior edges."
Fillets applied. Model recompiles instantly in the browser.

Refinement 3: "Make the plate 6mm thick instead of 5mm."
Single parameter change. The entire model adjusts, including the boss height relative to the base.

Each refinement is a new version in the timeline. You can scroll back to any previous state and branch from there. If refinement 3 went in the wrong direction, you restore version 2 and try a different approach.

On the Pro tier, you get 5 free refinements per session. Enterprise gets unlimited. This makes the refinement loop practical for real design iteration, not just a demo feature.

The conversational interface means you do not need to know OpenSCAD syntax. But if you do, the code editor is right there for direct parametric control.

### Visual/Animation Suggestion
Screen recording (75-90 seconds): Start with a generated motor mount plate in the viewer. Show the chat input panel on the left side. Type the first refinement ("Add a 10mm raised boss around the central bore, 8mm tall"), submit it, and show the model updating with the boss appearing. Type the second refinement about fillets, show them being applied. Then demonstrate the version timeline -- click back to a previous version, showing the model reverting, then click forward to the latest version. Keep the focus on the chat panel and the model updating in tandem.

### Hashtags
#IterativeDesign #AIRefinement #CAD #ParametricModeling #DesignIteration #EngineeringWorkflow #ConversationalAI

### Cross-post Targets
r/cad, r/SolidWorks, r/Fusion360

---

## Day 10 — Parametric Sliders in Action
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Highlight the parametric slider feature that gives engineers direct, real-time control over every dimension.

### Post Content

One of the features I am most proud of in ForgeCadNeo is something deceptively simple: parametric sliders.

Every dimension in a generated 3D model has a corresponding slider in the UI. Drag the slider and the model recompiles and updates in real time. No waiting. No re-prompting. No regeneration.

Bore diameter: slide from 25mm to 32mm and watch the hole resize.
Wall thickness: slide from 3mm to 5mm and see the part bulk up.
Fillet radius: slide from 1mm to 4mm and watch sharp edges smooth out.
Number of bolt holes: slide from 4 to 6 and watch additional holes appear on the bolt circle.

This works because the underlying representation is parametric OpenSCAD code, compiled in your browser via WebAssembly. When you move a slider, the corresponding variable in the code changes, the model recompiles in milliseconds, and the Three.js viewer updates.

Why this matters for engineering:

Design exploration. You are trying to decide between 4mm and 6mm wall thickness. Instead of regenerating or editing code, you drag a slider and visually assess the result. Repeat for every critical dimension.

Sensitivity analysis. How does changing one parameter affect the overall geometry? Sliders make this intuitive.

Quick adjustments. The AI got the bore 2mm too large. One slider fix, no need for a chat refinement or code edit.

The sliders work alongside the chat refinement and code editor. Use whichever interface fits the modification you need. Small parameter tweaks get sliders. Structural changes get chat. Precise code-level control gets the editor.

### Visual/Animation Suggestion
Screen recording (45-60 seconds): Focus tightly on the parametric slider panel and the 3D viewer side by side. Start with a moderately complex part (e.g., a bearing housing or bracket). Slowly drag the bore diameter slider -- show the model updating smoothly in real time as the slider moves. Then drag wall thickness. Then fillet radius. Make the movements deliberate so the viewer can see each dimension changing. Optionally show the OpenSCAD code panel briefly where the corresponding variable value changes as the slider moves. This should feel tactile and responsive.

### Hashtags
#ParametricDesign #RealTimeCAD #DesignExploration #CAD #EngineeringTools #WebAssembly #3DModeling

### Cross-post Targets
r/cad, r/3Dprinting, r/webdev (for the WASM angle)

---

## Day 11 — Code Editor and OpenSCAD Integration
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Appeal to engineers who want full control -- the code editor with syntax highlighting bridges AI generation and manual precision.

### Post Content

For engineers who want to look under the hood, every 3D model in ForgeCadNeo is fully editable OpenSCAD code with syntax highlighting.

OpenSCAD is a programmer's CAD tool. Instead of clicking and dragging in a GUI, you describe geometry with code. A cylinder is cylinder(h=25, r=12.5). A boolean subtraction is difference(). It is explicit, version-controllable, and entirely parametric.

When ForgeCadNeo's AI generates a 3D model, the output is clean, commented OpenSCAD code. You can:

Read it to understand exactly how the geometry was constructed. Every operation is visible. No hidden features, no suppressed sketches.

Edit it directly. Change a dimension, add a feature, restructure the boolean tree. The syntax highlighting makes the code readable even for complex parts.

Copy it. The OpenSCAD source is exportable as a .scad file. Open it in desktop OpenSCAD, integrate it into your existing parametric library, or version-control it in Git alongside your other engineering assets.

Learn from it. If you are new to parametric modeling, reading AI-generated OpenSCAD code is a surprisingly effective way to learn solid modeling concepts. The code is a readable sequence of geometric operations: "start with a cube, subtract a cylinder for the bore, add fillets, cut mounting holes."

The code editor, parametric sliders, and chat refinement are three interfaces to the same underlying model. Edit the code and the sliders update. Move a slider and the code changes. Ask the AI for a refinement and both update. Pick the interface that matches the task.

### Visual/Animation Suggestion
Screen recording (60 seconds): Show the ForgeCadNeo workspace in split view -- 3D viewer on the right, code editor on the left. The code editor should have a generated OpenSCAD file with syntax highlighting visible (keywords in one color, numbers in another, comments in gray). Scroll through the code briefly to show its structure. Then make a manual edit -- change a dimension value in the code (e.g., change `bore_diameter = 25` to `bore_diameter = 30`). Show the model recompiling and updating in the viewer. Then show the .scad export button being clicked.

### Hashtags
#OpenSCAD #ParametricCAD #CodeDrivenDesign #CAD #EngineeringTools #OpenSource #MechanicalEngineering

### Cross-post Targets
r/openscad, r/cad, r/programming

---

## Day 12 — Version Timeline and Snapshot History
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Version control for 3D models -- a feature every engineer wishes their CAD tool had.

### Post Content

Every engineering project has that moment. You made six refinements to a part, and refinement number four was actually the best version. But you kept going and now you cannot get back to it.

ForgeCadNeo has a version timeline built into every design session.

Every generation and every refinement creates a snapshot. The timeline shows your complete design history -- initial generation, each chat refinement, each code edit. You can click on any point in the timeline and the model, code, and parameters all revert to that exact state.

This is not just undo. This is branching design exploration.

You generate a bracket. Refine it three times. Then you want to try a completely different approach to the mounting holes. Click back to version 1, branch from there, and explore an alternative. Your original refinement path is still intact. You can switch between branches and compare.

The undo/redo system works at the session level. Every action is recorded. Nothing is lost.

For teams, this means design decisions are documented. You can show a colleague exactly how a part evolved from initial concept to final geometry. "Here is where we changed the wall thickness. Here is where we added the reinforcing ribs. Here is the version before and after."

Version control is standard practice for software code. It should be standard practice for CAD models too. We built it in from day one.

### Visual/Animation Suggestion
Screen recording (60 seconds): Show a part that has been through several refinement iterations. Focus on the version timeline panel -- it should show multiple snapshots listed chronologically. Click on an earlier version and show the 3D model reverting to that state in the viewer. Then click on the latest version and show it returning to the current state. Then click on an intermediate version to show you can jump to any point. If the UI supports it, briefly show the comparison between two versions by clicking back and forth quickly so the viewer updates between them.

### Hashtags
#VersionControl #DesignHistory #CAD #EngineeringWorkflow #ParametricDesign #IterativeDesign #ProductDevelopment

### Cross-post Targets
r/cad, r/engineering, r/PLM

---

## Day 13 — Multi-Model Comparison: Same Prompt, 6 Different Outputs
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Fascinating visual comparison showing how different AI models interpret the same engineering prompt differently.

### Post Content

I ran the same text prompt through all 6 AI models in ForgeCadNeo and the results are genuinely interesting.

The prompt: "Create a gear pump housing with inlet and outlet ports, a bearing pocket on each end, and an internal cavity for two meshing gears. Overall dimensions approximately 80mm x 60mm x 50mm."

Here is what happened:

GPT-5.2 produced the most geometrically complex result. Detailed port geometry with proper counterbores, chamfered edges. But the internal gear cavity was slightly oversized.

Claude Opus 4.6 nailed the functional dimensions. Bearing pockets were precisely positioned, gear cavity geometry was the most accurate. Slightly less cosmetic detail on the exterior.

Gemini 3.1 Pro produced the cleanest OpenSCAD code. Well-structured, heavily commented. The geometry was good but the port angles were unconventional.

Claude Sonnet 4.6 with extended thinking generated the fastest result. The geometry was solid for a quick concept model, though less refined than Opus.

GPT-4o handled the multi-view interpretation well. Good balance of speed and accuracy.

Gemini 2.5 Flash was the fastest by far. The geometry was simplified but dimensionally accurate for a rapid concept check.

No single model wins every time. That is exactly why ForgeCadNeo runs all six. The best model depends on the part type, geometric complexity, and what you are optimizing for -- visual fidelity, dimensional accuracy, code quality, or speed.

You compare all six outputs in the same 3D viewer and export whichever one you want.

### Visual/Animation Suggestion
Create a 2x3 grid image or carousel showing the same part (gear pump housing) as generated by each of the 6 AI models. Each cell should be a screenshot of the 3D viewer showing that model's output, labeled with the model name. Use the same camera angle for all six so the differences are immediately visible. Alternatively, record a screen capture scrolling through the model selection panel, clicking each model name and showing the viewer update with that model's interpretation. The visual differences between outputs are the entire point of this post.

### Hashtags
#AIComparison #GPT5 #Claude #Gemini #GenerativeAI #CAD #MechanicalEngineering

### Cross-post Targets
r/MachineLearning, r/artificial, r/cad, r/LocalLLaMA

---

## Day 14 — Educational: STEP vs STL vs IGES Explained
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Pure educational content that positions ForgeCadNeo as a thought leader while explaining why file format choice matters.

### Post Content

I see engineers use the wrong file format constantly. Here is a practical reference.

STL -- Triangulated mesh. No curves. No parametric data. No tolerances. Every curved surface is approximated by flat triangles. The more triangles, the smoother it looks, but it is never mathematically exact. Use for: 3D printing, visual prototyping, FEA mesh input. Never use for: manufacturing, CNC programming, design exchange between CAD systems.

IGES 5.3 -- Surface-based format from 1996. Supports NURBS curves and surfaces, but not solid bodies. Translation frequently produces gaps between surfaces that require "healing" in the receiving CAD system. Use for: legacy system compatibility when STEP is not supported. Avoid when: you need guaranteed watertight solid geometry.

STEP AP203 -- Geometry and topology only. A proper B-rep solid body. Reliable import across CAD systems. Use for: basic geometry exchange when you do not need color or organizational data.

STEP AP214 -- Geometry plus colors, layers, and organizational data. The practical standard for manufacturing data exchange. This is what most engineers should default to. Use for: sending files to manufacturers, cross-CAD collaboration, long-term archival.

STEP AP242 -- The gold standard. Everything in AP214 plus embedded PMI (Product Manufacturing Information), GD&T annotations in the 3D file, and full manufacturing semantics. Use for: MBD (Model-Based Definition) workflows, defense/aerospace, and when you never want to lose tolerance data during translation.

ForgeCadNeo exports STEP AP214 via pythonOCC. The output is a proper B-rep solid, not a tessellated mesh in a STEP wrapper. We also export STL (for 3D printing workflows) and IGES 5.3 (for legacy compatibility).

What format does your team standardize on?

### Visual/Animation Suggestion
Infographic comparing the three formats in a clean table layout. Columns: Format, Geometry Type, Curves, Solid Bodies, Colors/Layers, Tolerances/GD&T, Best For. Rows for STL, IGES, STEP AP203, STEP AP214, STEP AP242. Use checkmarks and X marks. Include a zoomed-in comparison showing the same curved surface in STL (faceted triangles visible) vs. STEP (smooth mathematical curve). Use the ForgeCadNeo color scheme (dark background, accent colors for highlights).

### Hashtags
#STEP #STL #IGES #CADFormats #MechanicalEngineering #ManufacturingData #EngineeringEducation

### Cross-post Targets
r/cad, r/mechanicalengineering, r/3Dprinting, r/engineering

---

# WEEK 3: Assembly System and 3D Viewer

---

## Day 15 — Assembly System: Multi-Part from Single Prompt
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Introduce the assembly system as a major capability -- generate entire multi-part assemblies from one description.

### Post Content

Single parts are useful. Assemblies are where real engineering happens.

ForgeCadNeo can generate multi-part assemblies from a single text prompt. Describe an assembly in plain English and the AI generates separate parts with proper spatial relationships, then compiles them together.

Here is how it works under the hood:

The AI generates multi-module OpenSCAD code with an `// [Assembly]` marker. Each module represents a distinct part -- a housing, a shaft, a bearing, a cover plate. The assembly section defines how the parts relate to each other spatially.

ForgeCadNeo's parser detects 2 or more modules plus assembly calls and automatically switches from single-part mode to assembly mode. Each part gets its own dedicated WebAssembly compilation worker, so complex assemblies compile in parallel rather than sequentially.

The assembly viewer is a full-featured environment:

- Part tree showing every component with visibility toggles
- Color-coded parts for easy identification
- Part isolation -- click to highlight and inspect individual components
- Assembly statistics overlay showing part count, total volume, and bounding dimensions

You can rotate, pan, zoom the entire assembly, or isolate individual parts to inspect their geometry. Select any two parts and measure the distance between them.

The output is not just a visual. Each part exports independently as STEP, STL, or OpenSCAD. The BOM (Bill of Materials) exports as CSV or JSON with part names, quantities, and dimensions.

Describe a gearbox, a clamp assembly, a fixture with locating pins -- the system handles multi-body geometry natively.

### Visual/Animation Suggestion
Screen recording (75 seconds): Start by typing an assembly prompt, such as "Create a simple clamp assembly with a C-frame body, a threaded screw, a swivel pad, and a flat base plate." Show the generation completing and the assembly viewer activating automatically. The viewer should show multiple color-coded parts. Click on individual parts in the part tree to isolate them. Toggle visibility of parts on and off. Rotate the full assembly. Show the assembly statistics overlay briefly. Then open the BOM panel to show the parts list. This recording should emphasize that multiple distinct parts were generated from a single prompt.

### Hashtags
#AssemblyDesign #MultiPartCAD #AIEngineering #MechanicalDesign #BillOfMaterials #CAD #ParametricAssembly

### Cross-post Targets
r/cad, r/mechanicalengineering, r/engineering

---

## Day 16 — Assembly View Modes: X-Ray, Ghost, Wireframe
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Showcase the professional visualization modes that let engineers inspect assemblies like they would in SolidWorks or NX.

### Post Content

Generating an assembly is step one. Understanding it is step two.

ForgeCadNeo's assembly viewer has five visualization modes designed for engineering inspection, not just pretty screenshots.

Shaded: The default. Solid rendering with material colors and lighting. Good for overall appearance review and presentation. This is what you show to a project manager.

Wireframe: All edges visible, no surfaces. The classic engineering view. Lets you see through parts to understand internal relationships. Useful for checking clearances between components that are hidden in solid view.

Transparent: Semi-transparent surfaces with visible edges. You can see internal parts through external housings. Essential for verifying that internal components are properly positioned without disassembling the view.

X-Ray: Similar to transparent but with enhanced edge visibility and depth cueing. Internal features pop out. This is the mode I use most for assembly verification -- you can see bearing pockets, internal bores, and mating surfaces without hiding any parts.

Ghost: Minimal surface rendering with prominent edges. Reduces visual clutter on complex assemblies with many parts. Good for assemblies with 10+ components where solid rendering becomes visually overwhelming.

Each mode is one click in the assembly toolbar. You can switch between them instantly. The orbit, pan, and zoom controls work identically in all modes.

These are not novelty features. They are the same visualization modes used in professional CAD systems because engineers need them to verify assemblies before committing to manufacturing.

### Visual/Animation Suggestion
Screen recording (45-60 seconds) or a 5-image carousel. Load a moderately complex assembly (5-8 parts). Show it in shaded mode first. Then click through each view mode in the toolbar: wireframe, transparent, X-ray, ghost. Pause for 2-3 seconds on each mode so the viewer can appreciate the difference. Keep the camera angle consistent across all modes so the only thing changing is the rendering style. If using a carousel format, take a screenshot at the same camera angle for each mode and label them clearly.

### Hashtags
#CADVisualization #XRayView #Wireframe #AssemblyDesign #EngineeringTools #3DViewer #MechanicalDesign

### Cross-post Targets
r/cad, r/engineering, r/SolidWorks

---

## Day 17 — BOM Export and LEGO-Style Assembly Instructions
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Highlight the BOM panel and step-by-step assembly instructions as features that bridge digital design and physical assembly.

### Post Content

Two assembly features in ForgeCadNeo that people consistently underestimate until they use them.

Feature 1: Bill of Materials (BOM) Panel

Every assembly automatically generates a BOM with part names, quantities, material designations, and key dimensions. The BOM exports to CSV for spreadsheets and ERP systems, or JSON for programmatic integration.

This is not a manually maintained parts list. It is generated directly from the assembly definition. When you modify the assembly -- add a part, change a dimension, remove a component -- the BOM updates automatically. No version mismatch between your 3D model and your parts list.

Feature 2: LEGO-Style Step-by-Step Assembly Instructions

ForgeCadNeo generates sequential assembly instructions that show how parts come together step by step. Each step highlights the part being added, dims the previously assembled components, and shows the spatial relationship.

Color-by-step visualization assigns each assembly step a distinct color, so you can see the build sequence at a glance. The assembly timeline panel lets you play through the sequence, pause at any step, and go backward.

Why this matters:

For manufacturing, assembly instructions reduce errors on the shop floor. A technician can follow the visual sequence rather than interpreting a 2D assembly drawing.

For documentation, the step-by-step views export as individual images for inclusion in work instructions, training materials, or maintenance manuals.

For design review, stepping through the assembly sequence reveals interference issues and access problems that are invisible in the fully assembled view.

These features turn a 3D model into a communication tool.

### Visual/Animation Suggestion
Screen recording (75 seconds): Open an assembly in ForgeCadNeo. First, open the BOM panel and show the parts list with columns visible. Click the CSV export button, then the JSON export button. Close the BOM panel. Then open the assembly instructions panel. Show the step-by-step sequence: step 1 shows just the base part, step 2 adds the next component (highlighted in a distinct color), step 3 adds another. Use the timeline slider to scrub through the steps. Show the color-by-step mode where each part is colored according to its assembly order. This should feel like watching LEGO instructions for an engineering assembly.

### Hashtags
#BillOfMaterials #AssemblyInstructions #ManufacturingDocumentation #CAD #WorkInstructions #MechanicalEngineering #ProductionPlanning

### Cross-post Targets
r/cad, r/manufacturing, r/mechanicalengineering

---

## Day 18 — Section Cut and Inter-Part Measurements
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Deep technical features that demonstrate ForgeCadNeo is a serious inspection tool, not just a viewer.

### Post Content

Two inspection tools in ForgeCadNeo's assembly viewer that save significant time during design review.

Section Cut Plane

A movable cutting plane slices through the entire assembly to reveal internal geometry. Slide the plane through a gearbox housing and see the gear mesh, bearing pockets, and seal grooves in cross-section. Rotate the cut plane to any orientation -- axial, radial, or arbitrary angles.

This is how you verify internal clearances without creating a separate section view in your CAD system. Is the bearing pocket deep enough? Is there sufficient wall thickness between the bore and the outer surface? Is the oil passage properly routed? One drag of the section plane and you have your answer.

The cross-section rendering shows clean cut faces with distinct coloring so you can identify which part you are looking at in the section.

Inter-Part Distance Measurement

Select any two parts in the assembly and ForgeCadNeo calculates the minimum distance between them. This is critical for clearance verification, tolerance stack-up assessment, and interference checking.

Click part A. Click part B. The measurement appears as an overlay with the distance value displayed. No need to export the assembly to your desktop CAD system just to run a measurement.

Combined with the bounding box display for individual parts, these tools give you a complete dimensional inspection capability within the browser. You can verify critical dimensions, check clearances, and measure relationships without leaving ForgeCadNeo.

These are not features for marketing screenshots. These are features for the engineer who needs to verify that the assembly actually works before approving it for production.

### Visual/Animation Suggestion
Screen recording (60-75 seconds): Load an assembly with internal features (e.g., a housing with internal components). First, activate the section cut tool. Drag the section plane through the assembly, pausing when the internal geometry is clearly visible in cross-section. Rotate the view to show the cut face clearly. Then deactivate the section cut. Next, demonstrate inter-part measurement: click on one part (it highlights), click on another part, and show the distance measurement overlay appearing with the numerical value. Measure between 2-3 different part pairs to show it works across the assembly.

### Hashtags
#SectionView #CADInspection #ClearanceCheck #AssemblyDesign #EngineeringTools #MechanicalEngineering #DesignVerification

### Cross-post Targets
r/cad, r/mechanicalengineering, r/engineering

---

## Day 19 — 3D Viewer Deep Dive: All View Modes and Model Analysis
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Comprehensive showcase of the Three.js-based 3D viewer as a standalone powerful tool, not just an output window.

### Post Content

ForgeCadNeo's 3D viewer is not a simple preview window. It is a full inspection environment running in your browser.

Rendering modes: shaded, wireframe, transparent, X-ray, and ghost. Each serves a specific engineering purpose. Shaded for presentation. Wireframe for edge analysis. Transparent for internal feature visibility. X-ray and ghost for complex geometry inspection.

Camera presets: one-click access to top, front, right, and isometric views. These match standard engineering drawing projection angles. When you need the front orthographic view for comparison against the original drawing, it is one click away.

Orbit, pan, zoom: Three.js-powered navigation with smooth interpolation. Mouse wheel zooms. Right-click pans. Left-click orbits. Standard 3D viewport controls that any CAD user will recognize immediately.

Model analysis: this is where the viewer goes beyond simple visualization. Select a model and see:

- Surface area in square millimeters
- Volume in cubic millimeters
- Vertex count (useful for assessing model complexity)
- Weight estimation (based on material density)
- Center of mass location
- Bounding box dimensions

The bounding box can be toggled on as a visual overlay, showing the minimum enclosing box around the part. Useful for quick packaging assessments and shipping calculations.

All of this runs client-side. No server round-trips for rendering. The OpenSCAD compilation happens in WebAssembly in your browser, and Three.js handles rendering. The result is responsive, real-time 3D interaction with no latency.

### Visual/Animation Suggestion
Screen recording (75-90 seconds): Load a part in the viewer. Demonstrate each rendering mode by clicking through the toolbar buttons -- pause briefly on each. Then show camera presets: click top view, front view, right view, isometric. Show orbit, pan, zoom gestures. Then open the model analysis panel and show the surface area, volume, vertex count, weight estimate, and center of mass values. Toggle the bounding box on and show it overlaid on the model. This should be a comprehensive tour of the viewer's capabilities, moving methodically through each feature.

### Hashtags
#3DViewer #ThreeJS #WebAssembly #CADVisualization #ModelAnalysis #BrowserBasedCAD #MechanicalEngineering

### Cross-post Targets
r/cad, r/threejs, r/webdev

---

## Day 20 — Free Public STEP/STL Viewer
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Promote the free, no-login-required STEP and STL viewer as a standalone valuable tool.

### Post Content

We built a free STEP and STL file viewer that requires no login, no download, and no account.

Go to forgecadneo.com/viewer. Drag and drop a file. Done.

It handles STEP files and STL files up to 100MB. The viewer runs entirely in your browser -- your files are not uploaded to our servers for rendering.

Here is why we built this as a free tool. Every mechanical engineer has been in this situation: someone sends you a STEP file and you need to look at it. Maybe your CAD license is on another machine. Maybe you are on your phone. Maybe you are a project manager who does not have a CAD license at all. You should not need a $5,000/year SolidWorks license just to view a file.

But the free viewer is not just a viewer. It includes CAD operations:

Boolean operations: union, subtract, intersect. Combine or cut geometry without a CAD system.
Hole addition: add holes at specified locations and diameters.
Fillet and chamfer: round or bevel edges.
Shell: hollow out a solid body to a specified wall thickness.
Mirror: create symmetric geometry.
Scale: resize uniformly or along individual axes.

Every operation is recorded in an operation history with full undo support. You can make modifications, undo them, try different approaches.

No login is required for any of this. We capture leads after 15 seconds of use, but the tool remains fully functional regardless.

If you work with STEP or STL files and need a quick, reliable viewer with basic editing, bookmark forgecadneo.com/viewer.

### Visual/Animation Suggestion
Screen recording (60-75 seconds): Open forgecadneo.com/viewer in a clean browser window (no logged-in state visible). Drag and drop a STEP file onto the viewer. Show the 3D model loading and rendering. Orbit the model. Then demonstrate one or two CAD operations: apply a fillet to an edge, add a hole. Show the operation history panel with the operations listed. Click undo to revert the last operation. Then demonstrate loading an STL file by dropping it onto the viewer. Show it rendering. The key message is: no login screen, no signup prompt blocking the viewer, just immediate utility.

### Hashtags
#FreeCADViewer #STEP #STL #OnlineViewer #EngineeringTools #NoSignupRequired #MechanicalEngineering

### Cross-post Targets
r/cad, r/3Dprinting, r/SolidWorks, r/Fusion360, r/FreeCAD

---

## Day 21 — CAD Operations in Viewer: Booleans, Fillets, Chamfers
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Deep dive into the free viewer's CAD operations, showing it is more than a viewer -- it is a lightweight CAD tool.

### Post Content

The free viewer at forgecadneo.com/viewer quietly includes CAD operations that would normally require a full CAD system.

Boolean Operations: Union combines two bodies into one. Subtract cuts one body from another. Intersect keeps only the overlapping volume. These are the fundamental solid modeling operations. If you need to combine imported components or cut an opening in a housing, you can do it directly in the viewer.

Hole Addition: Specify diameter and location, punch through. Useful for adding mounting holes to an existing part without opening your full CAD system.

Fillet: Select edges, specify radius, round them. The fillet operation handles single edges or edge chains. Critical for removing sharp edges before manufacturing or making a part 3D-print friendly.

Chamfer: Select edges, specify distance, bevel them. Standard manufacturing preparation for deburring and assembly clearance.

Shell: Select a face, specify wall thickness, hollow out the solid. Turns a solid block into a hollow housing in one operation.

Mirror: Select a plane, create a symmetric copy. Useful for parts with bilateral symmetry where you only need to model half.

Scale: Resize uniformly or along individual axes. Useful for adapting imported geometry to different sizing requirements.

Every operation has an undo. The operation history shows what you have done and lets you revert any step. This is non-destructive editing in a browser, on files up to 100MB, with no account required.

This is not meant to replace SolidWorks or Fusion 360. It is meant to handle the quick edits that do not justify launching a full CAD system.

### Visual/Animation Suggestion
Screen recording (75-90 seconds): Load a simple solid part (like a rectangular block or a cylinder) in the free viewer. Demonstrate each CAD operation sequentially: (1) Add a hole -- show the hole dialog, set diameter, apply, and see the hole appear. (2) Apply a fillet to an edge -- select the edge, set radius, apply. (3) Apply a chamfer to another edge. (4) Perform a boolean subtract by adding a second body and cutting it from the first. (5) Show the operation history panel with all operations listed. (6) Click undo twice to revert the last two operations. The recording should be methodical, showing each operation clearly with the result visible before moving to the next.

### Hashtags
#CADOperations #BooleanModeling #Fillet #Chamfer #FreeTool #OnlineCAD #MechanicalEngineering

### Cross-post Targets
r/cad, r/3Dprinting, r/FreeCAD, r/engineering

---

# WEEK 4: Platform, Team Features, and Thought Leadership

---

## Day 22 — Credit System and Pricing Transparency
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Transparent pricing discussion that builds trust and addresses the "how much does this cost" question directly.

### Post Content

I want to be straightforward about how ForgeCadNeo pricing works because opaque SaaS pricing frustrates everyone, including me.

Free tier: 3 credits. One credit per generation (drawing-to-3D or text-to-3D). This is enough to evaluate the tool on real drawings and decide if it fits your workflow. No credit card required. No 14-day trial that auto-charges. Three credits, use them whenever.

Pro tier: 50 credits per month. Plus 5 free refinements per session. This means you generate a part and can refine it 5 times via chat without spending additional credits. For most engineering workflows -- where you generate, refine 2-3 times, export, and move on -- the 50 credits cover significant volume. Rate limit: 30 requests per minute.

Enterprise tier: 200 credits per month. Unlimited refinements per session. Iterate as much as you need. Rate limit: 100 requests per minute. This tier also includes organization and team management features.

What costs a credit:
- One 2D-to-3D conversion: 1 credit
- One text-to-3D generation: 1 credit
- Refinements: free up to tier limit, then 1 credit each

What is free for everyone:
- The STEP/STL viewer at /viewer (no login needed)
- All export formats (STEP, STL, IGES, OpenSCAD)
- All visualization modes
- Parametric sliders and code editing
- Assembly viewer with all inspection tools

We deliberately made the output features free. You should not pay extra to download a file in the format you need. The credit cost is for AI generation only.

If the free tier is not enough for evaluation, reach out. I would rather give you extra credits than have you judge the tool on only three generations.

### Visual/Animation Suggestion
Clean pricing comparison graphic. Three columns: Free, Pro, Enterprise. List credits, refinements, rate limits, and included features for each tier. Use the ForgeCadNeo dark UI color scheme. Keep the design minimal and readable -- this is about clarity, not marketing flair. Optionally include a small annotation noting "All export formats included in every tier" and "Free viewer at /viewer -- no account needed" at the bottom.

### Hashtags
#SaaSPricing #TransparentPricing #CAD #EngineeringTools #FreeTier #Startup #ProductLedGrowth

### Cross-post Targets
r/SaaS, r/startups, r/cad

---

## Day 23 — Organization/Team Features: Multi-Tenancy and RBAC
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Enterprise-ready team features for engineering organizations.

### Post Content

ForgeCadNeo is not just a single-user tool. It has full organization and team management built in.

Multi-tenancy: Create an organization, invite team members, manage everything from a central dashboard. Each organization has its own workspace, credit pool, and member list. Seat limits are configurable per organization.

Role-Based Access Control (RBAC): Three roles with clear permission boundaries.

Super Admin: full platform access, can manage all organizations. This is for platform operators.

Org Admin: manages their organization's members, invitations, settings, and credit allocation. Can add and remove members, assign roles, and configure organization settings including geofencing restrictions.

Member: standard access. Can generate models, use credits from the organization pool, and manage their own work. Cannot modify organization settings or manage other members.

Organization credit pool: Credits are shared across the organization. An Org Admin can monitor usage and see which team members are consuming credits. This prevents the scenario where one team has unused licenses while another team is out of credits.

Geofencing: Organizations can restrict access to specific geographic regions. If your engineering data cannot leave certain jurisdictions for compliance reasons, geofencing is configured at the organization level.

API keys: Every organization can generate API keys with the `fcn_` prefix for programmatic access. Integrate ForgeCadNeo into your existing automation pipelines, batch processing scripts, or internal tools. Keys are SHA-256 hashed -- we never store the plaintext.

Invitations, email verification, password reset, and account lockout are all built in. This is not a prototype feature. It is production-ready team infrastructure.

### Visual/Animation Suggestion
Screen recording (60 seconds): Log in as an Org Admin. Show the organization management page with the member list visible. Show the role assignment dropdown (super_admin, org_admin, member). Demonstrate inviting a new member -- enter an email, select a role, send the invitation. Show the credit usage overview for the organization. Briefly show the geofencing configuration section. Then navigate to the API keys page and show the key list (with keys partially masked). This should demonstrate that ForgeCadNeo is ready for team deployment, not just individual use.

### Hashtags
#EnterpriseCAD #TeamManagement #RBAC #MultiTenancy #EngineeringTeams #SaaS #OrganizationManagement

### Cross-post Targets
r/SaaS, r/cad, r/engineering

---

## Day 24 — API Keys for Programmatic Access
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Developer-focused content showing how ForgeCadNeo can be integrated into automation pipelines.

### Post Content

ForgeCadNeo has a REST API for programmatic access. If you have a batch of drawings to process or want to integrate 3D generation into your existing workflow, you do not need to use the web UI.

API keys use the `fcn_` prefix for easy identification in your codebase and configuration files. Keys are SHA-256 hashed on our side -- we never store the plaintext key after initial generation. Standard security practice, but worth stating explicitly.

Here is what the API enables:

Batch processing: Write a script that iterates through a folder of 2D drawing scans, submits each to ForgeCadNeo, and downloads the resulting STEP files. Process 50 legacy drawings overnight without manual intervention.

Pipeline integration: Connect ForgeCadNeo to your PLM system. When a new 2D drawing is uploaded to your document management system, automatically trigger a 3D conversion and store the result alongside the original.

Custom interfaces: Build an internal tool that wraps ForgeCadNeo's API with your company-specific workflows. Add approval gates, custom validation steps, or integration with your ERP system.

Text-to-3D automation: Programmatically generate 3D models from parametric specifications stored in a database or spreadsheet. Useful for product configurators or custom part generators.

Rate limits are tier-based: 10 requests per minute on Free, 30 on Pro, 100 on Enterprise. The rate limiter returns standard HTTP 429 responses so your client can implement proper retry logic.

The API documentation is available after generating your first key. If you are building an integration, I am happy to help debug -- reach out directly.

### Visual/Animation Suggestion
Screen recording (45-60 seconds): Navigate to the API keys page in ForgeCadNeo. Click "Generate New Key." Show the key being created with the `fcn_` prefix visible. Copy the key. Then show a terminal window with a simple curl command or Python script that uses the API key to submit a text-to-3D request and receive a response. Show the response containing the generated model data. This bridges the web UI and the programmatic interface, demonstrating that ForgeCadNeo is developer-friendly.

### Hashtags
#API #DeveloperTools #Automation #BatchProcessing #CADIntegration #PLM #EngineeringAutomation

### Cross-post Targets
r/cad, r/programming, r/Python, r/devops

---

## Day 25 — Behind the Scenes: The AI Challenge of Reading Drawings
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Transparent builder narrative about the hardest technical challenges, building credibility through honesty about limitations.

### Post Content

Building ForgeCadNeo taught me that reading engineering drawings is one of the hardest visual interpretation tasks in AI. Here is why.

Ambiguity in projection. A circle in the front view could be a cylinder, a sphere, a cone, or a hemisphere. You need the corresponding view (top or side) to disambiguate. The AI has to correlate features across views -- the same way a human engineer does, but programmatically.

Hidden lines. Dashed lines represent features that are not visible from the current viewing direction. They carry critical geometric information (internal bores, pockets, recesses) but look visually similar to other line types. Correctly interpreting hidden lines versus center lines versus dimension leader lines is non-trivial.

Dimension extraction is harder than OCR. Reading "25.4" from a scanned drawing is easy. Understanding that "25.4" refers to the distance between these two specific geometry features, in this specific direction, with this tolerance, referenced to this datum -- that requires spatial reasoning, not just character recognition.

Drawing quality varies enormously. A clean digital export from AutoCAD and a faded scan of a 1985 hand-drawn vellum original are both "2D engineering drawings." The AI has to handle the full spectrum.

GD&T is a language. Position tolerances, profile callouts, runout specifications -- each symbol has precise mathematical meaning defined in ASME Y14.5 or ISO 1101. The AI needs to parse these symbols and translate them into geometric constraints.

We do not claim 100% accuracy. No honest tool would. Complex parts with section views, auxiliary views, and dense GD&T still need human verification. But the AI handles the heavy lifting -- geometry reconstruction and dimension extraction -- so the engineer's time is spent verifying, not recreating.

### Visual/Animation Suggestion
Static image or annotated screenshot showing a complex engineering drawing with callout annotations explaining the challenges. Draw arrows pointing to: (1) a dashed hidden line labeled "Hidden line -- internal bore or surface line?", (2) a dimension callout labeled "25.4 -- but between which features?", (3) a GD&T feature control frame labeled "Position tolerance to datum A-B-C", (4) two orthographic views labeled "Front and top views must be correlated." This should be educational and honest, showing the actual complexity of the problem space.

### Hashtags
#AIEngineering #ComputerVision #EngineeringDrawings #TechnicalChallenges #BuildInPublic #MechanicalEngineering #StartupLessons

### Cross-post Targets
r/MachineLearning, r/artificial, r/engineering, r/cad

---

## Day 26 — Industry Trend: AI in CAD and Manufacturing
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Thought leadership on where AI in CAD/manufacturing is heading, positioning ForgeCadNeo within the broader industry shift.

### Post Content

AI in CAD and manufacturing is at an inflection point. Here is what I see happening and where I think the industry is heading.

Where we are today. AI can generate 3D geometry from text descriptions and 2D drawings. It is not perfect, but it is functional enough to save significant time on routine modeling tasks. The models need human verification -- but the verification takes minutes, not the hours required for manual recreation.

What is changing in 2026. Frontier models (GPT-5 class, Claude Opus 4.6, Gemini 3.1) have crossed a threshold in spatial reasoning. They can interpret multi-view orthographic projections, understand geometric constraints across views, and generate parametric code that compiles into valid solid geometry. Two years ago, this was unreliable. Today, it works on the majority of standard engineering parts.

Where this goes next. Three predictions:

First, AI will handle 80% of routine CAD tasks within 18 months. Brackets, housings, adapters, fixtures -- the parts that make up most of an engineer's workload but do not require creative design. Engineers will spend more time on novel design and less on reconstruction.

Second, the 2D-to-3D conversion bottleneck at manufacturing companies will largely dissolve. Legacy drawing digitization will shift from "multi-year capital project" to "quarterly batch process." Companies that have been sitting on paper drawing archives will finally digitize them.

Third, the competitive advantage will shift from CAD operation speed to design judgment. When anyone can generate a 3D model in 30 seconds, the value is in knowing what to generate -- engineering judgment, requirements analysis, material selection, tolerance specification.

The engineers who thrive will be the ones who treat AI as a power tool, not a threat. The drafting work gets automated. The engineering thinking does not.

### Visual/Animation Suggestion
Clean infographic or text-based graphic with a timeline or progression layout. Three sections: "2024: AI generates approximate geometry" then "2026: AI reads drawings and generates parametric solids" then "2028: AI handles 80% of routine CAD tasks." Use minimal design with the ForgeCadNeo color scheme. Optionally include a simple bar chart showing projected time savings. Keep it professional and credible -- no overhyped futurism graphics. This should read as an informed industry perspective, not marketing.

### Hashtags
#AIinManufacturing #FutureOfCAD #Industry40 #DigitalTransformation #MechanicalEngineering #ManufacturingTrends #EngineeringFuture

### Cross-post Targets
r/engineering, r/manufacturing, r/Futurology, r/cad

---

## Day 27 — Community Engagement: "What Drawings Should I Test?"
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Direct community engagement that generates user interaction, feedback, and real-world test cases.

### Post Content

I have a request for the engineering community.

I want to stress-test ForgeCadNeo on the types of drawings that give real engineers real problems. Not the clean demo parts I use in screenshots. The messy ones. The hard ones.

Send me your challenging 2D drawings and I will run them through the system, share the results publicly, and be honest about where it succeeds and where it fails.

What I am looking for:

Legacy scans. The faded 1980s vellum originals with hand-lettered dimensions. Do our dimension extraction algorithms handle degraded image quality?

Complex multi-view projections. Parts with 4+ orthographic views, section cuts through section cuts, auxiliary views at odd angles. Does the AI correctly correlate features across views?

Dense GD&T. Drawings with 20+ feature control frames, composite position tolerances, datum reference frames that chain through multiple features. Can the AI parse all of it?

Unusual part types. Sheet metal with bend lines and K-factor callouts. Castings with draft angles and parting lines. Weldments with weld symbols. These are the edge cases that most demos avoid.

Industry-specific drawings. Aerospace parts with MIL-spec callouts. Medical device components with biocompatibility notes. Automotive parts with PPAP references.

I will share the results -- successes and failures -- in follow-up posts. Nothing builds credibility like showing where a tool works and where it does not.

Drop your test case suggestions in the comments, or DM me directly if the drawings are proprietary. Even describing the type of drawing and its challenges is helpful.

### Visual/Animation Suggestion
Simple text-based graphic or image with a clean layout. White or dark background with the text: "Stress Test Challenge -- Send us your hardest engineering drawings." Below that, a bulleted list: "Legacy scans / Complex multi-view / Dense GD&T / Sheet metal / Castings / Weldments." Include the ForgeCadNeo logo and URL at the bottom. Keep it clean and direct -- this is a call to action, not a feature showcase.

### Hashtags
#EngineeringCommunity #CADChallenge #StressTest #MechanicalEngineering #EngineeringDrawings #CommunityFeedback #BuildInPublic

### Cross-post Targets
r/cad, r/mechanicalengineering, r/manufacturing, r/engineering, r/machinists

---

## Day 28 — 3D Printing Use Case: Text to Printable STL
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Directly address the 3D printing community with a practical workflow from text description to physical printed part.

### Post Content

Here is a practical workflow for 3D printing enthusiasts: go from a text description to a printable STL file in under two minutes.

The scenario: you need a custom cable management clip for your desk. It needs to hold three cables, mount with a single screw, and have a snap-fit lid.

Step 1: Open ForgeCadNeo. Type: "Create a cable management clip for 3 cables (8mm diameter each), with a single M4 countersunk mounting hole, and a snap-fit hinged lid. Overall width 50mm, height 20mm, depth 25mm. Add 1mm fillets on all exterior edges for comfortable handling."

Step 2: The AI generates a parametric 3D model in about 30 seconds. Six models compete -- pick the one that looks best for your needs.

Step 3: Inspect it in the 3D viewer. Check the cable channel diameters with the model analysis panel. Verify the snap-fit geometry in wireframe or X-ray mode. If something needs adjustment, use the parametric sliders to tweak dimensions or chat to refine.

Step 4: Export as STL. The STL is compiled via WebAssembly in your browser -- the download is instant, no server processing delay.

Step 5: Open in your slicer. Print it.

The STL output is a proper manifold mesh -- watertight, no non-manifold edges, no inverted normals. It should slice without errors in Cura, PrusaSlicer, or whatever slicer you use.

For more complex prints, the same workflow applies. Parametric enclosures, mounting brackets, adapters, jigs, fixtures, tool holders. Describe it, generate it, tweak it, print it.

The free tier gives you 3 generations. That is 3 custom parts designed and ready to print without opening any CAD software.

### Visual/Animation Suggestion
Screen recording (60-75 seconds): Type the cable management clip prompt in ForgeCadNeo. Show the generation completing and the 3D model appearing. Orbit the model to show the cable channels, mounting hole, and snap-fit lid. Switch to wireframe mode briefly to show the internal geometry. Click the STL export button and show the file downloading. Then (if possible) show a quick cut to the STL file opened in a slicer (Cura or PrusaSlicer) with the model on the build plate, ready to print. The workflow should feel seamless: describe, generate, export, slice.

### Hashtags
#3DPrinting #STL #RapidPrototyping #CustomParts #FDM #3DPrintingCommunity #MakerMovement

### Cross-post Targets
r/3Dprinting, r/functionalprint, r/ender3, r/prusa3d, r/3Dmodeling

---

# DAYS 29-30: Wrap-Up

---

## Day 29 — 30 Days of Features Recap and What Is Next
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Comprehensive recap that serves as a feature index and roadmap teaser.

### Post Content

Over the past 30 days I have walked through every major feature in ForgeCadNeo. Here is the complete index for anyone catching up.

Core generation: 2D drawing to 3D STEP conversion using 6 competing AI models. 7-step pipeline from upload through dimension extraction to export. Text-to-3D for rapid parametric modeling from plain English descriptions. (Days 1-8)

Refinement and iteration: Chat-based natural language refinement. Parametric sliders for real-time dimension adjustment. Full OpenSCAD code editor with syntax highlighting. Version timeline with snapshot restore and branching. (Days 9-12)

Multi-model architecture: 6 frontier AI models (GPT-5.2, Claude Opus 4.6, Claude Sonnet 4.6, Gemini 3.1 Pro, GPT-4o, Gemini 2.5 Flash) independently generate outputs for every request. Visual comparison in the same viewer. (Days 4, 13)

Assembly system: Multi-part assemblies from single prompts. Per-part WASM compilation. 5 visualization modes. BOM export. LEGO-style assembly instructions. Section cut planes. Inter-part measurements. Assembly statistics. (Days 15-18)

3D viewer and inspection: Full Three.js environment with all view modes. Model analysis including surface area, volume, weight estimation, center of mass. Bounding box display. Camera presets. (Day 19)

Free public viewer: STEP and STL viewing with no login. Boolean operations, fillets, chamfers, shells, holes, mirror, scale. Operation history with undo. 100MB file limit. (Days 20-21)

Platform: Credit-based pricing with transparent tiers. Organization and team management with RBAC. API keys for programmatic access. Geofencing and seat limits. (Days 22-24)

What is next: We are working on AP242 STEP export with embedded PMI, direct CAD plugin integrations, and expanded sheet metal and casting interpretation. More details soon.

### Visual/Animation Suggestion
Create a clean summary graphic or infographic. Organize the features into labeled categories (Core, Refinement, Assembly, Viewer, Platform) with brief descriptions. Use icons or small thumbnails for each category. Include the ForgeCadNeo URL and a "Day 30: Join the beta" teaser at the bottom. Alternatively, create a 30-second montage video stitching together brief clips (2-3 seconds each) from the screen recordings made during the previous 29 days, showing one highlight per feature category.

### Hashtags
#ProductRecap #CAD #AIEngineering #MechanicalEngineering #BuildInPublic #StartupJourney #FeatureIndex

### Cross-post Targets
r/cad, r/engineering, r/SideProject

---

## Day 30 — Call for Beta Testers, Feedback, and Roadmap Preview
**Platform:** Reddit profile + LinkedIn + Twitter
**Theme:** Direct call to action for community participation, honest request for feedback, and a preview of what is coming.

### Post Content

Day 30. Thank you for following along.

This series was an experiment in radical transparency about what ForgeCadNeo can do, how it works, and where it falls short. Here is where we go from here.

We are looking for beta testers. Specifically:

Mechanical engineers who work with legacy 2D drawings regularly. If you have a backlog of paper drawings that need to be digitized, we want to process a batch for you and learn from the results.

Manufacturing engineers who can evaluate STEP file quality in their actual CNC and CMM workflows. The real test is not whether the file looks good in a viewer -- it is whether it machines correctly.

Design engineers who push the text-to-3D system with complex, real-world part descriptions. We need edge cases to improve the models.

3D printing enthusiasts who will take the STL output, print it, and tell us where the geometry fails in physical reality.

Teams who want to pilot the organization features. Multi-user workflows, shared credit pools, API integrations.

What beta testers get: extended credits beyond the free tier, direct access to me for support and feedback, and priority consideration for feature requests.

What we get: honest, unfiltered feedback on where the tool works and where it breaks.

The roadmap items we are actively developing:

- STEP AP242 export with embedded PMI and GD&T in the 3D file
- Sheet metal unfolding and bend allowance calculation
- Casting geometry interpretation with draft angles
- Direct plugins for SolidWorks, Fusion 360, and FreeCAD
- Batch processing API with webhook callbacks

If any of this resonates, sign up at forgecadneo.com. The free tier is live now with 3 credits. Or reach out to me directly -- I respond to every message.

Thank you for the engagement, the challenging questions, and the honest feedback over these 30 days. Building in public is the only way to build something engineers actually want to use.

### Visual/Animation Suggestion
Clean graphic with a clear call to action. Dark background (matching ForgeCadNeo UI). Text: "Join the ForgeCadNeo Beta" centered at the top. Below that, five bullet points listing the types of testers being sought (legacy drawings, STEP quality, text-to-3D, 3D printing, teams). At the bottom: "forgecadneo.com -- Free tier live now. No credit card required." Include the ForgeCadNeo logo. This is the most important CTA image of the entire series -- it should be clean, direct, and easy to screenshot/share.

### Hashtags
#BetaTesters #BuildInPublic #CAD #MechanicalEngineering #StartupLaunch #EngineeringCommunity #FeedbackWanted

### Cross-post Targets
r/cad, r/mechanicalengineering, r/3Dprinting, r/engineering, r/SideProject, r/startups

---

# APPENDIX: Cross-Posting Strategy

## Subreddit Targeting Guide

| Subreddit | Best Days | Content Type | Notes |
|---|---|---|---|
| r/cad | 1, 3, 6, 10, 11, 13, 14, 16, 19, 20, 21, 29 | Product features, technical | Core audience. Max 2 posts/week to avoid spam perception. |
| r/mechanicalengineering | 2, 5, 9, 17, 18, 27, 30 | Pain points, workflows, technical depth | Engage in comments. Answer questions. Do not just post and leave. |
| r/engineering | 1, 3, 7, 12, 15, 25, 26, 29 | Broad engineering interest, ROI, trends | More general audience. Lead with the problem, not the product. |
| r/manufacturing | 2, 7, 17, 26, 27 | ROI, workflow, industry trends | Decision-maker audience. Focus on business impact. |
| r/3Dprinting | 6, 8, 14, 20, 21, 28, 30 | STL workflow, practical prints, free viewer | Highly engaged community. Show physical results when possible. |
| r/MachineLearning | 4, 13, 25 | AI architecture, multi-model, technical challenges | Technical audience. Focus on the ML angle, not the product pitch. |
| r/SideProject | 1, 29, 30 | Builder story, launch, milestones | Supportive community. Be honest about what works and what does not. |
| r/startups | 22, 30 | Pricing, growth, beta testing | Business-focused. Frame around startup decisions and learnings. |
| r/openscad | 11 | Code editor, parametric design | Niche but highly relevant. Show respect for the tool. |
| r/SolidWorks / r/Fusion360 | 6, 9, 16, 20 | File compatibility, workflow integration | Frame as complementary, not replacement. |
| r/webdev / r/threejs | 10, 19 | WASM compilation, Three.js viewer | Developer audience. Focus on the technical implementation. |

## Posting Frequency Rules
- No more than 2 posts per subreddit per week
- Space posts to the same subreddit at least 3 days apart
- Always engage with comments within the first 2 hours
- If a post gets traction, delay the next post to that subreddit by an extra day
- Never cross-post to more than 3 subreddits on the same day

## LinkedIn vs. Reddit vs. Twitter Adaptation
- **LinkedIn:** Full-length post (150-300 words). Professional tone. End with a question to drive comments. Include relevant hashtags.
- **Reddit:** Adapt title for the specific subreddit culture. Use the body text as-is but adjust framing. Lead with value/problem, not product name. Include [OC] tag where appropriate.
- **Twitter/X:** Condense to 2-3 tweet thread. First tweet is the hook (problem or surprising stat). Second tweet is the solution/feature. Third tweet is the CTA with link. Use 2-3 hashtags maximum.

## Content Repurposing
- Days 3, 5, 14, 25: Can be repurposed as blog posts with expanded technical detail
- Days 4, 13, 16: Can be repurposed as YouTube shorts or Reels (visual comparison content)
- Days 7, 22: Can be repurposed as case study PDFs for sales collateral
- Days 8, 10, 28: Can be repurposed as tutorial/how-to videos
- Day 27: Community responses can be repurposed as future content topics
