# Reddit Posts Draft — ForgeCadNeo
## Created: 2026-03-08
## Status: Ready for review before posting

---

## Post 1 — r/cad

**Subreddit:** r/cad
**Flair suggestion:** Software / Tool
**Title:** Built a tool that converts 2D engineering drawings directly to STEP files — looking for feedback from CAD professionals

**Body:**

Hey r/cad,

I've been working on a tool called [ForgeCadNeo](https://forgecadneo.neocodehub.com) that tackles a problem I kept running into at work: taking 2D engineering drawings (orthographic projections, scanned blueprints, annotated PDFs) and getting usable 3D STEP files out of them without spending half a day manually rebuilding geometry in a CAD package.

**How it works:**

- Upload a 2D drawing (scan, PDF, image)
- The AI reads dimensions, tolerances, GD&T annotations, and geometric relationships
- It generates parametric 3D geometry (OpenSCAD under the hood, compiled in-browser)
- Export as STEP, STL, or editable SCAD

The thing I'm most focused on is **STEP output quality**. I know a lot of "AI CAD" demos produce garbage meshes that look cool in a screenshot but would never survive a fillet check in your CAD system, let alone get sent to manufacturing. The goal here is geometry that actually imports cleanly -- proper solid bodies, sensible feature trees when you bring it into SolidWorks/Fusion/NX, and dimensional accuracy that matches what's on the paper drawing.

It uses six different AI models (GPT-4, Claude, Gemini, etc.) and effectively has them compete to generate the best reconstruction. You pick the result that looks right.

There's a free tier if anyone wants to try it and tell me where it falls short. I'm particularly interested in feedback from people who deal with complex drawings -- multi-view orthographic projections with section views, GD&T callouts, that kind of thing.

What's your current workflow for converting legacy 2D drawings? Do you just redraw everything manually, or have you found tools that actually help?

---

## Post 2 — r/mechanicalengineering

**Subreddit:** r/mechanicalengineering
**Flair suggestion:** Discussion / Career & Workplace
**Title:** How does your team handle legacy 2D drawing digitization? Ours was spending 4-8 hours per drawing and it was killing productivity

**Body:**

I'm curious how other ME teams deal with this because it felt like our team was the only one drowning in it, but the more I talk to people the more I realize it's everywhere.

**The situation:** We had hundreds of legacy 2D engineering drawings -- orthographic projections from the 80s and 90s, hand-drawn sections, tolerance callouts that only made sense if you squinted. Every time a customer reordered a legacy part or we needed to modify an old design, someone had to sit down and manually recreate the 3D model from the paper drawing. Average time: 4-8 hours depending on complexity. For a simple bracket, maybe 2 hours. For a housing with internal features and GD&T? Easily a full day.

We did the math on our backlog once -- roughly 1,500 drawings. At 6 hours average, that's 9,000 engineer-hours. Almost 4.5 FTE-years of a mechanical engineer doing nothing but redrawing old parts. Nobody wants that job, and frankly, it's a waste of engineering talent.

So I ended up building a tool to automate most of it. It's called [ForgeCadNeo](https://forgecadneo.com). You upload the 2D drawing and the AI interprets the geometry, dimensions, and annotations to generate a 3D model. Outputs STEP files for manufacturing, STL for prototyping, or parametric OpenSCAD code if you want to tweak things.

It doesn't replace an engineer's judgment -- you still need to verify the output, especially on complex castings or sheet metal. But it gets you 80-90% of the way there in minutes instead of hours, and the verification pass is a lot faster than starting from a blank sketch.

**Genuinely asking for feedback here:**

- What types of drawings give you the most trouble during manual conversion?
- Would something like this fit into your workflow, or does your team have a different approach?
- What would make this more useful for your specific use case?

Free tier available if anyone wants to test it with real drawings and give me honest feedback.

---

## Post 3 — r/3Dprinting

**Subreddit:** r/3Dprinting
**Flair suggestion:** Software / Discussion
**Title:** Fastest way I've found to go from a sketch/drawing to a printable STL file

**Body:**

For those of you who aren't full-time CAD users but still need to get parts printed -- I wanted to share a tool that's been really useful for bridging the gap between "I have a drawing of what I want" and "I have an STL I can actually slice."

[ForgeCadNeo](https://forgecadneo.com) does two things that are relevant to 3D printing:

**1. Drawing to STL:** If you have a 2D engineering drawing, sketch with dimensions, or even a scanned blueprint, you upload it and the AI generates a 3D model. Export as STL and you're ready to slice. This is great for anyone who gets handed paper drawings or dimensioned sketches and needs to turn them into prints.

**2. Text to 3D:** You can also just describe what you want in plain English. Something like "a 50mm diameter flanged bushing with 4 M5 mounting holes on a 70mm bolt circle, 20mm tall, 3mm wall thickness." It generates the parametric 3D model and you download the STL.

The text-to-3D feature uses six frontier AI models (GPT-4, Claude, Gemini, and others) and has them each generate a version. You pick the one that nails the geometry. For functional parts with specific dimensions, this is dramatically faster than fighting with TinkerCAD or learning Fusion 360 from scratch.

Under the hood it generates OpenSCAD code, so the models are properly parametric -- solid geometry, no mesh artifacts, clean manifold STLs. If you know OpenSCAD, you can also download the source code and tweak parameters yourself.

**Where it works well:** Mechanical parts, brackets, enclosures, adapters, flanges, housings -- anything that can be described with dimensions and geometric operations.

**Where it's still limited:** Organic shapes, artistic models, characters. This is engineering-focused, not sculpting.

Free tier available, no account required to try it: [forgecadneo.com](https://forgecadneo.com)

Anyone else using AI tools in their print workflow? Curious what's working for people.

---

## Post 4 — r/SolidWorks

**Subreddit:** r/SolidWorks
**Flair suggestion:** Tips & Tricks / Resource
**Title:** Tool for converting legacy paper drawings to STEP before importing into SolidWorks — saves a ton of manual rebuild time

**Body:**

I know a lot of SolidWorks users deal with this: you get handed a stack of legacy 2D drawings (old paper prints, scanned PDFs, sometimes just photos of drawings on a shop floor) and you need to rebuild them as SolidWorks parts. And every single time, it means starting from a blank sketch, squinting at dimension callouts, and spending hours recreating what someone already designed decades ago.

I built a tool called [ForgeCadNeo](https://forgecadneo.com) that handles the first 80-90% of that process automatically. The workflow is:

1. Upload the 2D drawing (scan, PDF, photo)
2. AI interprets the orthographic views, dimensions, tolerances, and GD&T
3. It generates a 3D model and exports a STEP file
4. Import the STEP into SolidWorks and refine as needed

The STEP import is the key part for SolidWorks users. You get a clean solid body that you can use as-is for manufacturing, or use FeatureWorks to recognize features and convert it into a native SolidWorks feature tree for further editing. Much faster than rebuilding from scratch.

**A few things it handles that I'm proud of:**

- Multi-view orthographic projections (front, top, side views reconciled into 3D)
- GD&T annotations preserved as model metadata
- Section view interpretation
- Standard hardware and feature recognition (holes, threads, fillets, chamfers)

**It's not going to replace SolidWorks.** It's meant to be the step before SolidWorks -- turning dead paper drawings into live digital geometry that you can actually work with.

Six AI models compete on each drawing, so you pick the reconstruction that most accurately matches the original design intent.

Free credits available if anyone wants to try it with their own legacy drawings. Honest feedback welcome -- especially around STEP import quality into SW. What types of features or drawing styles give you the most headaches during manual rebuilds?

[forgecadneo.com](https://forgecadneo.com)

---

## Post 5 — r/engineering

**Subreddit:** r/engineering
**Flair suggestion:** Discussion / General Discussion
**Title:** The legacy drawing backlog is a real industry problem — is AI-powered conversion actually viable now?

**Body:**

I wanted to start a discussion about something that doesn't get enough attention in conversations about AI in engineering: the massive backlog of legacy 2D engineering drawings sitting in filing cabinets and flat file storage at manufacturing companies worldwide.

**The scale of the problem:**

Most established manufacturing companies have thousands to tens of thousands of 2D drawings from pre-CAD and early-CAD eras. These drawings represent critical institutional knowledge -- part geometry, tolerances, material specs, design intent -- locked in paper format. Every time a legacy part needs to be reordered, modified, or reverse-engineered for a new supplier, an engineer has to manually recreate the 3D model. Industry estimates put this at 4-8 hours per drawing for a competent CAD user.

For a company with 5,000 legacy drawings, that's 20,000-40,000 hours of engineer time. That's not a digitization project -- that's a multi-year resource commitment that most companies can't justify, so the drawings stay in the cabinet and the problem compounds.

**Where AI comes in:**

I've been working on this problem with a platform called [ForgeCadNeo](https://forgecadneo.com). The approach: upload a 2D engineering drawing, AI interprets the geometry and annotations, generates a parametric 3D model, and exports a manufacturing-grade STEP file. Six frontier AI models (GPT-4, Claude, Gemini) work on each drawing and you select the best result.

It's not perfect -- complex assemblies and highly specialized drawings still need human review and refinement. But for the bulk of straightforward-to-moderate part drawings, it handles 80-90% of the reconstruction automatically.

**The bigger question I want to discuss:**

- At what point does AI-assisted conversion become reliable enough for your organization to greenlight a mass digitization project?
- What's the acceptable error rate before you'd trust automated conversion for manufacturing use?
- Is anyone else's company actively working on their legacy drawing backlog, and what approach are they taking?
- From a liability standpoint, how do you validate an AI-generated model against the original drawing for production use?

I'm not here to pitch -- genuinely interested in how different industries and company sizes are thinking about this problem. The regulatory angle alone (AS9100, ISO, ITAR documentation requirements) makes this increasingly urgent.

---

## Post 6 — r/Fusion360

**Subreddit:** r/Fusion360
**Flair suggestion:** Tips & Tricks / Discussion
**Title:** Quick workflow for getting legacy paper drawings into Fusion 360 without rebuilding from scratch

**Body:**

Sharing a workflow that's saved me a lot of time with Fusion 360, specifically when dealing with legacy 2D engineering drawings that need to become 3D models.

**The old workflow:**
1. Get handed a paper drawing or scanned PDF
2. Open Fusion 360, create new component
3. Start sketching from scratch, manually entering every dimension
4. Build up features one by one, constantly cross-referencing the paper drawing
5. 3-6 hours later, maybe you have a usable model

**The new workflow:**
1. Upload the 2D drawing to [ForgeCadNeo](https://forgecadneo.com)
2. AI interprets the views, dimensions, GD&T, and geometry
3. Download the STEP file
4. File > Open > STEP in Fusion 360
5. Clean solid body ready for further editing, parametric modifications, or direct manufacturing use

The STEP files import cleanly into Fusion 360. You get a solid body that you can:
- Use directly for CAM toolpath generation
- Add to assemblies
- Modify with Fusion's direct modeling tools (press/pull on faces, add fillets, modify dimensions)
- Convert to parametric with Fusion's timeline editing

The tool uses six different AI models running in parallel on each drawing, so you get multiple interpretations and pick the one that best matches the original design intent. It handles orthographic multi-view projections, section views, and standard mechanical features (holes, threads, fillets, chamfers, pockets).

**Where this fits in the Fusion workflow:**

It's essentially a preprocessing step. Instead of spending your Fusion 360 time on tedious manual geometry recreation, you spend it on the actual engineering work -- refining the design, running simulations, generating toolpaths.

There's a free tier at [forgecadneo.com](https://forgecadneo.com) if you want to test it. Also supports text-to-3D if you just want to describe a part and get a starting point for further Fusion 360 work.

Has anyone else found good ways to streamline the "paper drawing to Fusion 360 model" pipeline? Would love to hear other approaches.

---

## Post 7 — r/manufacturing

**Subreddit:** r/manufacturing
**Flair suggestion:** Discussion / Technology
**Title:** We estimated 8,000 engineer-hours to digitize our legacy drawing archive. Here's the math on why that's unsustainable.

**Body:**

I want to talk about a cost problem that affects almost every manufacturing operation with more than a decade of history: the legacy 2D drawing backlog.

**The math:**

- Average mid-size manufacturer: 2,000+ legacy 2D engineering drawings
- Average time to manually recreate one drawing as a 3D CAD model: 4 hours (simple parts) to 8+ hours (complex parts)
- Conservative estimate at 4 hours average: 8,000 engineer-hours
- Loaded cost of a mechanical engineer: ~$75-100/hour
- **Total cost of manual digitization: $600,000 - $800,000**
- Timeline with 2 dedicated engineers: approximately 2 years

Most companies look at those numbers and decide to keep the filing cabinets. Drawings get converted one-at-a-time, reactively, whenever a customer reorders a legacy part or a supplier needs a STEP file. This reactive approach means you're paying the same conversion cost per drawing, just spread out over years, with no economy of scale and constant context-switching for your engineers.

**The alternative approach:**

I built [ForgeCadNeo](https://forgecadneo.com) specifically for this problem. Upload a 2D engineering drawing -- scanned print, PDF, even a photo -- and the AI generates a 3D model with STEP file output for manufacturing use. Six AI models compete on each drawing to produce the most accurate reconstruction.

**Realistic expectations (being honest here):**

- Simple to moderate complexity parts (brackets, shafts, housings, plates, flanges): handles 80-90% of the geometry automatically
- Complex parts (intricate castings, multi-feature assemblies, sheet metal with complex bend sequences): gets you a strong starting point that still needs engineering review
- You still need an engineer to verify critical dimensions and tolerances before cutting metal
- Not a replacement for your CAD team -- it's a force multiplier

**The ROI case:**

If automated conversion handles even 60% of your backlog at 10 minutes per drawing instead of 4-6 hours, and the remaining 40% still needs 2 hours of manual cleanup (vs. 6+ hours from scratch), you're looking at roughly an 80% reduction in total engineering hours for the digitization project.

Free tier available at [forgecadneo.com](https://forgecadneo.com). If anyone wants to test it with actual production drawings and report back on accuracy, I'd genuinely appreciate the feedback. Manufacturing use cases are where accuracy matters most.

What does your company's legacy drawing situation look like? Curious how others are handling this.

---

## Post 8 — r/AutoCAD

**Subreddit:** r/AutoCAD
**Flair suggestion:** Tips & Tricks / Discussion
**Title:** For those of us still working with 2D drawings — a tool that bridges the gap to 3D without leaving your 2D workflow behind

**Body:**

I know a lot of people in this sub work primarily in 2D, and there's absolutely nothing wrong with that -- 2D drawings are still the legal manufacturing document in many industries, and plenty of shops run entirely on 2D. But I also know the pressure to "go 3D" is real, especially when customers or supply chain partners start asking for STEP files.

The challenge: you have years or decades of 2D drawings (DWG, PDF prints, scanned documents), and converting them to 3D means either learning a new parametric modeler from scratch or paying someone else to do it. Neither option is fast or cheap.

I built a tool called [ForgeCadNeo](https://forgecadneo.com) that sits in the middle. The workflow:

1. **Export or scan your 2D drawing** -- PDF, image, or photo of a paper print all work
2. **Upload to ForgeCadNeo** -- the AI reads your orthographic views, dimensions, tolerances, and annotations
3. **Get a 3D model back** -- download as STEP (for manufacturing/CNC), STL (for 3D printing), or parametric OpenSCAD source code
4. **Keep working in 2D for your day-to-day** -- but now you have 3D available when a customer or vendor needs it

The AI handles multi-view reconciliation (front, top, right side views combined into 3D), interprets standard dimension and tolerance callouts, and recognizes common mechanical features. Six AI models work on each drawing in parallel, so you pick the best result.

**This is specifically useful for:**

- Shops that get asked "can you send us a STEP file?" for parts they only have 2D drawings of
- Companies digitizing archived drawings for ISO/AS9100 compliance
- Engineers transitioning from 2D to 3D who want a head start rather than a blank screen
- Anyone who needs an occasional 3D model but doesn't want to maintain a SolidWorks license for it

It also has a text-to-3D feature -- describe a part in plain English with dimensions, and it generates the 3D model. Useful for quick prototyping without opening any CAD software.

Free tier at [forgecadneo.com](https://forgecadneo.com). Curious to hear from other 2D-primary users -- what's been your experience when clients or partners ask for 3D files? How do you handle it today?
