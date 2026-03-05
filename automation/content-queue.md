## Post 1 — Launch Announcement
- status: scheduled
- platform: twitter,linkedin
- scheduled: 2026-03-05
- twitter: We just launched ForgeCadNeo — upload a 2D engineering drawing, get a manufacturing-grade 3D STEP file back in minutes. No more spending 4+ hours manually recreating legacy drawings in SolidWorks. Try it free.
- linkedin: Excited to announce ForgeCadNeo — an AI-powered platform that converts 2D engineering drawings into 3D STEP files. If you've ever spent hours manually recreating legacy paper drawings in CAD, this is built for you. Upload your drawing, our AI interprets dimensions and geometry, and you download a production-ready STEP file. We're offering free credits to early users. Would love feedback from the engineering community.
- hashtags: #CAD #Engineering #ManufacturingAI #MechanicalEngineering #STEP

---

## Post 2 — Pain Point
- status: pending
- platform: twitter,linkedin
- scheduled: 2026-03-07
- twitter: The average mechanical engineer spends 4-8 hours manually recreating ONE legacy 2D drawing in 3D CAD. Multiply that by the thousands of paper drawings sitting in filing cabinets at every manufacturing company. There has to be a better way.
- linkedin: I keep hearing the same story from mechanical engineers — "We have thousands of legacy 2D drawings that need to be digitized, but each one takes 4-8 hours to manually recreate in SolidWorks or Fusion 360." That's not an engineering problem. That's a data conversion problem. And it should be automated. What's your experience with legacy drawing conversion? How does your team handle it?
- hashtags: #Engineering #CAD #DigitalTransformation #Manufacturing

---

## Post 3 — Technical Insight
- status: pending
- platform: twitter,linkedin
- scheduled: 2026-03-10
- twitter: Most "AI CAD" tools generate approximate 3D models. ForgeCadNeo reads actual dimensions, tolerances, and GD&T from your 2D drawings to build geometrically accurate STEP files. The difference matters when you're sending parts to manufacturing.
- linkedin: There's a big difference between "AI-generated 3D model" and "manufacturing-grade 3D reconstruction." Most AI CAD tools today produce approximate geometry — good for visualization, but you'd never send those files to a CNC machine. ForgeCadNeo takes a different approach. We read actual dimensions, tolerances, and GD&T annotations from your 2D engineering drawings. The output is a STEP file with precise geometry that matches the original design intent. Because in manufacturing, close enough isn't good enough.
- hashtags: #CAD #STEP #GDandT #MechanicalEngineering #Manufacturing

---

## Post 4 — Social Proof / Use Case
- status: pending
- platform: twitter,linkedin
- scheduled: 2026-03-12
- twitter: Use case: A machine shop had 2,000+ legacy drawings from the 1990s. Manual conversion estimate = 8,000 engineer-hours. With ForgeCadNeo, they processed the first batch of 50 drawings in a single afternoon. Legacy backlog → solved.
- linkedin: Real use case we're seeing — manufacturing companies with decades of legacy 2D drawings stored in filing cabinets and flat file systems. One machine shop estimated 8,000 engineer-hours to manually convert their 2,000+ drawings to 3D CAD. That's nearly 4 full-time engineers for an entire year. With automated 2D-to-3D conversion, the first batch of 50 drawings was processed in a single afternoon. The ROI on digitizing legacy engineering data is massive — if you have the right tools. What does your legacy drawing backlog look like?
- hashtags: #Manufacturing #Engineering #DigitalTransformation #CAD #ROI

---

## Post 5 — Educational
- status: pending
- platform: twitter,linkedin
- scheduled: 2026-03-14
- twitter: Quick guide — STEP file formats explained: AP203 = geometry only. AP214 = geometry + colors + layers. AP242 = full PMI, GD&T, and manufacturing data. If you're doing serious manufacturing work, insist on AP242.
- linkedin: A quick technical reference on STEP file formats that every mechanical engineer should know. STEP AP203 — Geometry and topology only. Good for basic shape exchange. STEP AP214 — Adds colors, layers, and organizational data. Better for multi-CAD workflows. STEP AP242 — The gold standard. Includes PMI (Product Manufacturing Information), GD&T annotations, and full manufacturing data embedded in the file. If you're exchanging files with manufacturers, suppliers, or across CAD platforms, AP242 should be your default. It eliminates the "I sent them a STEP file but they lost all the tolerances" problem. What STEP format does your team standardize on?
- hashtags: #CAD #STEP #MechanicalEngineering #Manufacturing #GDandT

---

## Post 6 — Community Engagement
- status: pending
- platform: twitter,linkedin
- scheduled: 2026-03-17
- twitter: Poll for mechanical engineers — What's your biggest time sink? A) Recreating legacy drawings in 3D B) Fixing imported STEP/IGES files C) GD&T interpretation D) Drawing review/approval cycles. Reply with your answer.
- linkedin: Question for the engineering community — I'm curious what the biggest time sinks are in your CAD workflow. From conversations with hundreds of engineers, these come up repeatedly. 1. Recreating legacy 2D drawings as 3D models. 2. Fixing broken STEP/IGES imports from other CAD systems. 3. Interpreting GD&T on complex drawings. 4. Drawing review and approval bottlenecks. Which one costs you the most hours per week? And what have you tried to solve it? Genuinely curious — not pitching anything here, just want to understand the landscape better.
- hashtags: #Engineering #CAD #MechanicalEngineering #Poll

---

## Post 7 — Behind the Scenes
- status: pending
- platform: twitter,linkedin
- scheduled: 2026-03-19
- twitter: Building an AI that understands engineering drawings is hard. Dimensions have context. A "R10" near a corner means fillet radius. The same "R10" on a circular feature means full radius. Teaching AI to understand that context is the real challenge.
- linkedin: One of the hardest problems in building ForgeCadNeo — teaching AI to understand engineering drawing context. Consider a simple dimension: "R10". Near a corner, it means a fillet radius of 10mm. On a circular feature, it means the full radius of a circle. Next to a note, it might reference a bend radius for sheet metal. Same annotation, completely different geometric meaning depending on where it appears on the drawing. This is why simple OCR isn't enough for CAD conversion. You need spatial understanding of engineering conventions, ASME Y14.5 standards, and manufacturing context. It's been a fascinating technical challenge to solve.
- hashtags: #AI #Engineering #CAD #MachineLearning #MechanicalEngineering
