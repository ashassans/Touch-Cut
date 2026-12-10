# Touch-Cut Studio UI & Timeline Architecture Overhaul

A comprehensive visual, layout, and interaction overhaul of the Touch-Cut video editor that establishes a unified dark neutral design token system, fixes preview clipping and selection-handle bugs, replaces the timeline with a full-width on-demand multi-track engine, and introduces resizable panels with a horizontal inspector.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> All Phase 1 clarifying choices have been locked in and are integrated throughout this blueprint. Any previously built editing capabilities (keyframes, chroma key, masking, speed ramps, AI auto captions, silence removal, browser export, and Documentary Studio tools) are preserved in full.

- **Confirmed Decision 1 — Documentary Studio Kept on Scrollable Left Rail**: Existing Documentary tools (Ken Burns, Voiceover Recorder + Auto-Ducking, Lower Thirds/Date/Location Cards, Document Highlight & Face/Info Blur, Map/Route & Timeline Progress Bar, Markers & Notes) remain accessible via a dedicated `Doc` tab on the scrollable 72px left rail alongside the 9 core creative tabs (`Media`, `Audio`, `Text`, `Stickers`, `Effects`, `Transitions`, `Captions`, `Filters`, `Adjustment`, `Doc`).
- **Confirmed Decision 2 — Clean Empty First-Launch Workspace**: New and initial workspaces start with an empty timeline showing the dashed `"Drag media here to start"` dropzone and the centered `"Click to upload"` prompt in the preview viewport, while Stock Video, Audio, Text, Stickers, and Doc assets remain one click away in the left drawer.
- **Confirmed Decision 3 — Accent Cyan Primary Export CTA**: The primary `Export` button in the 48px top bar uses Accent Cyan (`#19D3E0` with dark high-contrast text) to match the unified token system while preserving the Export modal's resolution, frame rate, format, quality, and live progress workflow.
- **Trade-Off Choice — Typography Alignment**: The user specification explicitly requests `Inter` (13px base, 12px labels, 11px minimum) over the previous `DM Sans` / `Plus Jakarta Sans` pairing, with `tabular-nums` retained for all timecodes, sliders, and duration badges.

---

## 1. Overview & Core Concept

- **What It Does**: Touch-Cut is a browser-based multi-track video and documentary editor with local IndexedDB persistence, real-time HTML5 Canvas compositing, Web Audio DSP, AI speech-to-captions, and client-side WebM/MP4 export.
- **Target Audience / Persona**: Creators, short-form editors, and documentary storytellers who need fast, distraction-free NLE editing at 1280×720, 1920×1080, and tablet/mobile breakpoints without clipped previews or cramped controls.
- **Key Value**:
  - Eliminates layout clipping (`min-height: 0; min-width: 0` CSS Grid shell + `ResizeObserver` canvas auto-fit).
  - Fixes preview transform handles so overlays track only the currently selected, currently visible clip.
  - Declutters the default timeline to `Main` + `Audio` while dynamically revealing `Text`, `Effects`, and `Overlay` lanes on demand.
  - Standardizes every panel, slider, tooltip, and keyboard shortcut onto one cohesive token system.

---

## 2. User Experience & Visual Design

### Key User Flows
1. **Empty State to First Cut**: User lands on a calm `#0F0F11` studio with `Main` and `Audio` lanes collapsed into a clean `"Drag media here to start"` zone and `"Click to upload"` preview stage. Dropping local files, clicking upload, or scrubbing/clicking `+` on a 2-column Stock Video card inserts media onto `Main`.
2. **Preview Framing & Accurate Selection**: Regardless of window dimensions (`1280×720` or `1920×1080`) or aspect ratio (`9:16`, `16:9`, `1:1`, `4:5`), `ResizeObserver` auto-fits the canvas inside the preview container with 16–24px breathing room, or scales cleanly with `Fit` / `25%–200%` zoom. Selecting a clip highlights it in the timeline AND draws interactive corner/drag transform handles and the clamped floating quick-bar (`Split`, `Flip`, `Duplicate`, `Delete`) **only** when the playhead sits within that selected clip's visible time range.
3. **On-Demand Multi-Track Timeline**: Dragging a text preset, sticker, effect, or PiP overlay near the top of the timeline—or clicking `+ Add track`—expands `Text`, `Effects`, or `Overlay` lanes smoothly; empty extra lanes stay collapsed (`≤ 28px`) or hidden until needed. Users scrub via the sticky ruler or grabbable playhead (with live time tooltip), marquee-select or `Shift`/`Ctrl`-select clips, snap with visual alignment guides, and right-click for `Split`, `Delete`, `Duplicate`, `Copy/Paste`, `Detach audio`, `Speed`, and `Reverse`.
4. **Horizontal Parameter Inspection**: With nothing selected, the right inspector edits Canvas/Project settings (`Aspect Ratio`, `Background Color / Blur`, `Resolution`, `FPS`). With a clip selected, a clip header (`Name`, `Track`, `Duration`, `Reset`) and scrollable horizontal underline tabs (`Basic | Mask | Audio | Speed | Animation | Adjust`) expose collapsible sections (`Easing`, `Position & Size`, `Rotation`, `Anchor point`, `Opacity/Blend`) powered by a unified `SliderNumberInput` control.

### Visual Identity & Theme
- **Aesthetic Direction**: Precision NLE studio dark mode—flat layered neutral surfaces, sharp 1px structural dividers, zero neon glow clutter, single-icon-set clarity.
- **Color Palette (CSS Variables)**:
  - `--bg-app`: `#0F0F11` (shell canvas, timeline lane well)
  - `--bg-panel`: `#18181B` (top bar, left drawer, right inspector, timeline toolbar, track gutter, modals)
  - `--bg-raised`: `#222226` (cards, inputs, secondary buttons, context menu, tooltips)
  - `--border-subtle`: `#2C2C31` (1px structural hairlines & dividers)
  - `--text-primary`: `#F2F2F3`
  - `--text-secondary`: `#A0A0A8` (verified ≥ 4.5:1 contrast on `#0F0F11`, `#18181B`, and `#222226`)
  - `--accent`: `#19D3E0` (selected borders, active tabs, Export CTA, magnet/ripple active states, playhead accent)
  - `--danger`: `#FF4D4F` (delete actions, recording indicator, destructive confirmations, validation errors)
- **Typography & Spacing Grid**:
  - Font family: `'Inter', system-ui, -apple-system, sans-serif` with `font-variant-numeric: tabular-nums` for timecodes, frame rates, percentages, and numeric inputs.
  - Type scale: `13px` base body, `12px` labels/tabs/buttons, `11px` strict minimum for micro-metadata (rail labels, badges, ticks).
  - 4/8px spacing grid (`4px`, `8px`, `12px`, `16px`, `24px`); `6px` radius for controls/buttons/inputs/clips and `8px` radius for cards/modals.
  - Icons: Single `lucide-react` icon set at `18px–20px` (1.5px stroke) in rails/toolbars, `14px–16px` inside compact controls.
- **Interactive Feedback & Motion**:
  - Consistent `120–160ms ease-out` transitions on interactive hover, active press (`scale-[0.98]`), `focus-visible` cyan outlines, and disabled states (`opacity-40`).
  - Shared delayed Tooltip wrapper (`~400ms` hover delay) displaying action name + keyboard shortcut hint.
  - Skeleton shimmer on lazy-loaded media thumbnails, upload progress bars, toast notifications for save/export/errors, and enlarged `≥ 40px` touch targets + wider trim handles under `@media (pointer: coarse)`.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Decoupled Playhead Position Updates (`requestAnimationFrame` + Imperative Sync)**:
  - *Chosen Approach*: Keep `TimelinePanel` clip rows memoized independently from high-frequency playback ticks, updating the playhead line and floating time tooltip smoothly via `requestAnimationFrame` and CSS `translateX` during playback while throttling React state snapshots for UI readouts.
  - *Why*: Eliminates full multi-track DOM re-renders on every animation frame, keeping 60fps scrubbing and playback responsive even with many clips and filmstrips.
  - *Alternatives Considered*: Driving every clip component through React state on every frame (causes layout jank on larger timelines).
- **Decision 2 — On-Demand Extra Track Visibility**:
  - *Chosen Approach*: Default projects initialize and display only `Main` (`~60px`) and `Audio` (`~40px`). Any `Text`, `Effects`, or `Overlay` track automatically expands when clips occupy it, when a drag operation approaches the track header/upper drop zone, or when triggered from `+ Add track`; empty extra tracks collapse to `≤ 28px` or remain hidden until needed.
  - *Why*: Maximizes vertical space for the preview stage at `1280×720` while keeping full 5+ track power one drag or click away.
  - *Alternatives Considered*: Always showing 5 fixed tracks (wastes vertical timeline height and crowds the 720p viewport).
- **Decision 3 — Clamped Floating Clip Toolbar + Exact Normalized Bounding Box Overlay**:
  - *Chosen Approach*: Compute the selected clip's projected screen rectangle (accounting for aspect ratio, clip transform `x/y/scale/rotation`, and text/card bounds) inside `PreviewPlayer`, render corner transform handles strictly around that projected box only when `playheadTime` intersects `[startTime, startTime + duration]`, and clamp the floating `Split / Flip / Duplicate / Delete` bar inside the preview container bounds.
  - *Why*: Resolves both the preview clipping bug and the selection-handle mismatch bug in one geometric source of truth.
- **Decision 4 — Stickers & Adjustment Rail Tabs**:
  - *Chosen Approach*: Implement `Stickers` (vector/SVG-backed crisp canvas overlays placed on `Overlay` with full transform/keyframe support) and `Adjustment` (global/clip LUTs, presets, and color balance adjustments) directly inside the left drawer, while keeping `Doc` on the scrollable rail.
  - *Why*: Delivers every requested left-rail destination with real compositor rendering and zero dead tabs.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### System Architecture & Shell Grid
```
┌──────────────────────────────────────────────────────────────────────────────┐
│ TopBar (48px): [Logo + File] │ [Title + "Saved HH:MM AM/PM"] │ [? + Export] │
├────────┬───────────────┬───────────────────────────────┬─────────────────────┤
│ Rail   │ Left Drawer   │ Preview Viewport (1fr)        │ Right Inspector     │
│ (72px) │ (320–360px,   │ ┌───────────────────────────┐ │ (300–320px,         │
│ Scroll │ resizable &   │ │ Clamped Clip Toolbar      │ │ resizable &         │
│ w/fade │ collapsible)  │ │ Auto-Fit Canvas (16-24px  │ │ collapsible)        │
│        │               │ │ pad via ResizeObserver)   │ │                     │
│ Media  │ Stock/Uploads │ │ Selection Handles ONLY    │ │ Nothing Selected:   │
│ Audio  │ Search & Cat  │ │ when visible at playhead  │ │  Canvas/Project     │
│ Text   │ 2-Col Grid +  │ └───────────────────────────┘ │ Clip Selected:      │
│ Stickr │ Scrub Preview │ Player Bar:                   │  Header + Horiz Tabs│
│ Effect │ Drag Ghost    │ [TC] │ [|< ▶ >|] │ [Ratio/Vol │  Basic|Mask|Audio|  │
│ Trans  │               │      │           │ Zoom/FS]   │  Speed|Anim|Adjust  │
│ Captns │               │                               │  SliderNumberInput  │
│ Filter ├───────────────┴───────────────────────────────┴─────────────────────┤
│ Adjust │ ═══════════════ Resizable Horizontal Drag Handle ═══════════════════ │
│ Doc    ├─────────────────────────────────────────────────────────────────────┤
│        │ Timeline Toolbar (36-40px): [Undo/Redo]│[Edit] ... [Snap/Ripple]│[Z]│
│        │ Track Gutter (64px) │ Sticky Ruler + Playhead (2px rAF)             │
│        │ Main (~60px)        │ Clips (Filmstrip/Wave/Marquee/TransitionBtn)  │
│        │ Audio (~40px)       │ Or Empty Dropzone ("Drag media here to start")│
└────────┴─────────────────────┴───────────────────────────────────────────────┘
  (<1100px: Left Drawer & Right Inspector collapse to overlays / slide drawers)
```

### Data Model & State Strategy
- **CSS Theme Tokens & Reusable UI Primitives**:
  - Define global CSS custom properties (`--bg-app`, `--bg-panel`, `--bg-raised`, `--border-subtle`, `--text-primary`, `--text-secondary`, `--accent`, `--danger`), base 13px `Inter` typography, coarse-pointer media queries (`>= 40px` touch targets), and shared `Tooltip` (400ms delay with shortcut pill) and `SliderNumberInput` (label drag-to-scrub, unit numeric input, double-click reset, keyframe toggle diamond).
- **Project & Track State**:
  - Extend `ProjectDocument` / `TimelineClip` state cleanly to support `reverse` playback toggle (in addition to `speed`, `speedRamp`, `blur`, `canvasResolution` / `fps` presets in project settings, sticker assets/metadata, and dynamic track visibility/collapse state).
  - Track drag-and-drop ghost state and timeline marquee selection bounds (`selectionRect`) live as transient UI state inside the timeline controller without polluting undo/redo history.
- **Responsive Shell Layout State**:
  - Persist user-resized widths (`leftPanelWidth` 320–360px, `inspectorWidth` 300–320px, `timelineHeight` 200px–60vh) and collapsed booleans, automatically switching below `1100px` to overlay drawers and coarse-pointer enlargement on touch devices.

### Interactive Component & State Mapping
- **TopBar (`48px`)**:
  - *File Menu* → New Project, Open Projects modal, Import Media.
  - *Editable Title + Save Timestamp* → inline commit updates `project.name` and renders `"Saved HH:MM AM/PM"` from `project.updatedAt`.
  - *Shortcuts Icon + Export CTA (`#19D3E0`)* → opens Keyboard Shortcuts modal or Export modal (`resolution`, `fps`, `format`, `quality`, live render progress bar).
- **Left Rail (`72px`) & Drawer (`320–360px`)**:
  - Scrollable icon+label rail with bottom fade gradient; clicking an active tab toggles collapse; resizing drag handle adjusts drawer width within `320–360px`.
  - *Media Tab*: `Stock` / `Uploads` segmented header + `Upload` button; live search input; no-scrollbar horizontal category chips with left/right fade masks; 2-column 16:9 grid with lazy-loaded image/canvas thumbnails, skeleton shimmer, bottom-left duration badge, bottom-right hover `+`, pointer-scrub hover preview across filmstrip/video frames, drag-to-timeline ghost preview, and Uploads dropzone with per-file progress state.
  - *Stickers & Adjustment Tabs*: Click/drag Stickers onto Overlay track with full canvas rendering; Adjustment tab applies quick LUT/color grade presets onto selected visual clips or creates an adjustment overlay.
- **Preview Viewport & Player Bar**:
  - `ResizeObserver` measures the inner preview stage (excluding player bar and accounting for 16–24px padding) so `Fit` always contains the full canvas (`9:16`, `16:9`, `1:1`, `4:5`) at both `1280×720` and `1920×1080`; Zoom dropdown supports `Fit`, `25%`, `50%`, `75%`, `100%`, `125%`, `150%`, `200%`.
  - Selection overlay checks `selectedClip && playheadTime >= selectedClip.startTime && playheadTime <= selectedClip.startTime + selectedClip.duration && !track.hidden && selectedClip.trackType !== 'audio'` and maps the clip's transform rectangle to preview coordinates; floating toolbar (`Split`, `Flip`, `Duplicate`, `Delete`) clamps within stage edges.
  - Player Bar houses left timecode (`00:09.0 / 00:14.0`), center frame-step (`← 1 frame`, `Play/Pause`, `→ 1 frame`), and right controls (`Ratio` selector, `Grid/Guides/Safe/Ruler/Snap` toggles, `Zoom` dropdown, `Volume/Mute`, `Fullscreen`).
- **Timeline Overhaul**:
  - `ResizeObserver` tracks timeline scroll viewport width so ruler and lanes always fill 100% width and extend at least one full viewport width past the last clip (`max(viewportWidth, lastClipEnd * pxPerSec + viewportWidth)`).
  - Toolbar (`36–40px`): `[Undo, Redo] | [Split, Delete, Duplicate, Mirror, Link/Unlink] | [⋯ Overflow: Mark, Record VO, Compact, +Video, +Audio]` and conditional `Auto Sync` (visible only when audio clips exist), plus right-aligned `[Ripple, Magnetic Snap] | [Zoom Out, Slider, Zoom In, Fit to Width]`.
  - Track headers (`64px` sticky column): Lucide type icon + label (`Text`, `Effects`, `Overlay`, `Main`, `Audio`), hover lock/hide/mute toggles, and `+` button for adding extra tracks.
  - Lane & Clip interactions: `Ctrl/Cmd + Wheel` zoom, marquee box selection on lane background, `Shift/Ctrl` multi-select, vertical snap guide line, adjacent-clip transition button (`hover` or `always visible when applied`), `rAF`-driven 2px playhead with scrubbing time tooltip, and right-click context menu (`Split`, `Delete`, `Duplicate`, `Copy`, `Paste`, `Detach audio`, `Speed`, `Reverse`).
- **Right Inspector (`300–320px`)**:
  - Empty selection → Canvas/Project settings (`Aspect Ratio`, `Background Color`, `Canvas Blur`, `Resolution`, `FPS`).
  - Selected clip → Header (`Clip Name`, `Track Badge`, `Duration`, `Reset`) + horizontal underline tabs (`Basic | Mask | Audio | Speed | Animation | Adjust`) + collapsible `Basic` groups (`Easing`, `Position & Size`, `Rotation`, `Anchor point`, `Opacity/Blend`) using `SliderNumberInput`.
- **Keyboard Shortcuts & Accessibility**:
  - Global shortcuts (disabled when typing in inputs): `Space` Play/Pause, `Ctrl/Cmd+B` or `S` Split, `Delete`/`Backspace` Delete, `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z` Undo/Redo, `Ctrl/Cmd+C`/`V`/`D` Copy/Paste/Duplicate, `←`/`→` Frame step, `+`/`-` Timeline zoom, `M` Marker.
  - Full `aria-label` coverage, visible `focus-visible` cyan focus rings, and documented Shortcuts modal.
