// Shared art direction + per-asset briefs for the asset-loop orchestrator.
// Vibe target: RollerCoaster Tycoon / early Age of Empires-era management-sim
// sprites (~1998-2000) - chunky flat color blocks, one highlight + one shadow
// tone per major color (no gradients/dithering), silhouette-first readability
// at tiny scale, saturated but not neon. Everything is healthcare-themed.
export const STYLE_PREAMBLE = `Art direction: RollerCoaster Tycoon / early Age of Empires-era management-sim sprite style (~1998-2000).
- Chunky, high-contrast flat color blocks. No gradients, no dithering, no anti-aliasing tricks.
- Where you want depth, use exactly one highlight shade and one shadow shade per major color area (e.g. a lighter fillRect strip along one edge, a darker strip along the opposite edge) - not smooth blends.
- Favor bold color-contrast boundaries over literal outline strokes; use strokeCircle/lineBetween sparingly, only where a black outline genuinely improves silhouette read.
- Saturated but not neon. Must read instantly as its subject at a glance, at tiny scale, before any fine detail is visible - silhouette first, detail second.
- Everything in this game is hospital/healthcare themed - lean into medical iconography (crosses, coats, scrubs, medical equipment) rather than generic office/civilian details.`;

const PERSON = (w = 20, h = 24) => ({ width: w, height: h, scale: 16 });
const TILE = (size = 32) => ({ width: size, height: size, scale: 10, tileable: true, previewRepeat: 3 });
const DEVICE = (size = 24) => ({ width: size, height: size, scale: 14 });

export const TILE_ADDENDUM = `CRITICAL - this canvas is repeated edge-to-edge with copies of ITSELF, no gaps, to form a floor (you will be shown a 3x3 tiled preview of your own output). Any highlight/shadow band, border stroke, or outline drawn along the OUTER boundary of the canvas will create a visible grid/halo at every seam once tiled - this is a hard failure, not a style choice. Rules:
- Do NOT draw a strokeRect/border around the tile edge.
- Do NOT put a highlight or shadow strip touching row 0, column 0, the last row, or the last column.
- Any highlight/shadow/accent must stay strictly INSIDE the tile, at least 1px away from all four edges.
- The leftmost column of pixels must be visually compatible with the rightmost column (they'll sit adjacent to a copy of themselves), and same for top/bottom rows.`;

export const ASSETS = {
  nurse: {
    ...PERSON(),
    brief: `Nurse character token, top-down RPG-overworld view (like the existing doctor sprite you may be shown as reference).
Silhouette: scrub top in a medium teal-green (distinct from the doctor's white coat), simple rounded nurse cap or neatly-tied hair on the skin-tone head, and one small clear medical accent (a white cross badge on the chest, OR a clipboard held at the side) - pick ONE accent and make it legible, not both.
Must be immediately distinguishable from the doctor sprite by silhouette color alone (teal scrubs vs white coat), not just by a tiny badge.
Keep it grounded in the ${20}x${24}px canvas with the head occupying roughly the top quarter.`,
  },
  patient: {
    ...PERSON(),
    brief: `Patient character token, top-down RPG-overworld view.
Silhouette: pale hospital gown in a soft light blue, tied/open at the back implied by a simple center seam line down the torso, skin-tone head with a slightly duller/desaturated tone than staff (patients look a little unwell, not sickly-green - just slightly muted). Optional tiny detail: a white hospital ID wristband as a single light-colored pixel accent on one side of the body, no more than that.
Should look visually distinct from all staff sprites - looser/softer silhouette, no coat/scrub structure, no badges.`,
  },
  receptionist: {
    ...PERSON(),
    brief: `Receptionist character token, top-down RPG-overworld view.
Silhouette: business-casual top in a warm pink/rose tone, skin-tone head, one small clear accent showing "front desk staff" - a thin dark headset arc on the head (small black line hugging one side of the head) OR a lanyard/badge as a single vertical accent line down the chest - pick ONE.
Must read as clearly non-clinical (no coat, no scrubs, no medical cross) while still clearly staff (tidy, structured silhouette, not a patient gown).`,
  },
  technician: {
    ...PERSON(),
    brief: `Lab/equipment technician character token, top-down RPG-overworld view.
Silhouette: orange-toned jumpsuit/coveralls (utilitarian, boxier silhouette than the nurse/doctor), skin-tone head, one small clear accent implying "hands-on technical work" - a tool (small wrench shape) at the side, OR safety goggles pushed up on the head as a small dark band - pick ONE.
Should feel more "industrial/maintenance" than clinical - avoid anything that reads as a coat or scrubs.`,
  },

  room_er: {
    ...TILE(),
    brief: `ER (Emergency Room) floor tile, ${32}x${32}px, meant to be tiled edge-to-edge many times to form a room floor - it must look like clean, seamless flooring from a short repeating distance, NOT a single big sticker/icon centered on the tile.
Base tone: urgent red-orange, high-alert clinical floor. Use a subtle repeating structure (e.g. a fine grid of floor tile seams, or a thin diagonal hazard-stripe accent along just one edge) rather than a large centered symbol. A tiny corner accent (like a single small cross corner-mark) is fine; a big centered icon is not.`,
  },
  room_or: {
    ...TILE(),
    brief: `OR (Operating Room) floor tile, ${32}x${32}px, seamlessly tileable flooring, not a centered sticker.
Base tone: sterile green. Should feel clean and surgical - a fine even tile-seam grid, cool highlight strip, no clutter. This is the calmest, most orderly-looking floor in the hospital.`,
  },
  room_icu: {
    ...TILE(),
    brief: `ICU floor tile, ${32}x${32}px, seamlessly tileable flooring, not a centered sticker.
Base tone: alert orange, but calmer/more monitored-feeling than the ER tile (less "hazard," more "watched closely"). Subtle grid seams, maybe one thin monitoring-line accent along an edge.`,
  },
  room_exam: {
    ...TILE(),
    brief: `Exam Room floor tile, ${32}x${32}px, seamlessly tileable flooring, not a centered sticker.
Base tone: calm clinical blue. Plain, orderly, slightly cooler/friendlier than OR - fine tile-seam grid, minimal accents. This should look like the most "everyday, low-stakes" clinical floor.`,
  },
  room_waiting: {
    ...TILE(),
    brief: `Waiting Room floor tile, ${32}x${32}px, seamlessly tileable flooring, not a centered sticker.
Base tone: neutral light gray, carpet/lobby feel rather than clinical tile - softer texture implied via a subtle fine crosshatch or speckle rather than hard tile seams. Should feel the least "medical" of all the floors.`,
  },
  room_pharmacy: {
    ...TILE(),
    brief: `Pharmacy floor tile, ${32}x${32}px, seamlessly tileable flooring, not a centered sticker.
Base tone: purple. Clean retail-clinical feel. Fine tile-seam grid; a very small corner accent suggesting a pill/capsule shape is acceptable if it stays small and in one corner, not centered.`,
  },
  room_lab: {
    ...TILE(),
    brief: `Lab floor tile, ${32}x${32}px, seamlessly tileable flooring, not a centered sticker.
Base tone: cyan. Should feel technical/sterile - fine tile-seam grid, cool highlight. A tiny corner accent suggesting a beaker/vial outline is acceptable if small and cornered, not centered.`,
  },
  room_office: {
    ...TILE(),
    brief: `Administrative Office floor tile, ${32}x${32}px, seamlessly tileable flooring, not a centered sticker.
Base tone: warm yellow. Should feel the most "generic building interior" of the clinical-adjacent rooms - plain seam grid, no medical iconography at all.`,
  },
  room_hallway: {
    ...TILE(),
    brief: `Hallway floor tile, ${32}x${32}px, seamlessly tileable flooring, not a centered sticker.
Base tone: neutral gray, slightly darker/cooler than the waiting room. Should read as a thoroughfare - consider a subtle directional stripe or seam pattern that still tiles cleanly in a long corridor, not just a flat block.`,
  },
  room_reception: {
    ...TILE(),
    brief: `Reception floor tile, ${32}x${32}px, seamlessly tileable flooring, not a centered sticker.
Base tone: pink. Should feel like a front-desk/lobby floor - fine seam grid with a slightly warmer, more "welcoming" highlight than the clinical rooms.`,
  },
  room_staffroom: {
    ...TILE(),
    brief: `Staff Room floor tile, ${32}x${32}px, seamlessly tileable flooring, not a centered sticker.
Base tone: muted blue-gray. Should feel like a break room - calmer, slightly warmer/softer texture than clinical floors (subtle speckle rather than hard tile seams), least "sterile" of the staff-facing rooms.`,
  },
  room_imaging: {
    ...TILE(),
    brief: `Imaging (X-ray/CT) floor tile, ${32}x${32}px, seamlessly tileable flooring, not a centered sticker.
Base tone: orange, distinct from ICU/ER - should feel technical/radiological rather than urgent. Fine tile-seam grid, maybe a very subtle thin ring/arc accent in one corner suggesting scanner equipment, small and cornered only.`,
  },

  device_monitor: {
    ...DEVICE(),
    brief: `Patient Monitor device icon, ${24}x${24}px, top-down view of a small wheeled medical cart/console (like the other device icons in this set - a chunky equipment box, not a character).
Base tone: green (0x00ff88 family). Silhouette: a boxy console body with a small darker screen rectangle on its face showing a simple 2-3 segment zigzag "heartbeat line" in a bright contrasting color (white or light green) - this is the single most important detail, it must be legible at tiny scale. One highlight strip along the top edge, one shadow strip along the bottom edge of the main body.`,
  },
  device_ventilator: {
    ...DEVICE(),
    brief: `Ventilator device icon, ${24}x${24}px, top-down equipment-box view.
Base tone: blue (0x0088ff family). Silhouette: a taller/boxier console than the monitor, with one or two small circular "port" details (like tubing connectors) on the front face in a lighter accent color, and a small readout rectangle. Should look more "mechanical/industrial" than the monitor - fewer soft details, more hard right angles.`,
  },
  device_imagingmachine: {
    ...DEVICE(),
    brief: `Imaging Machine (X-ray/CT) device icon, ${24}x${24}px, top-down equipment-box view.
Base tone: orange (0xff8800 family). Silhouette: the largest/widest of the device icons - suggest a scanning arc or ring shape (a partial circle/arc in a darker or lighter accent color across part of the body) to imply a scanner gantry, distinct from the boxier monitor/ventilator/pump shapes.`,
  },
  device_infusionpump: {
    ...DEVICE(),
    brief: `Infusion Pump device icon, ${24}x${24}px, top-down equipment-box view.
Base tone: magenta/pink (0xff00ff family). Silhouette: the smallest/most compact device icon (infusion pumps are small bedside units) - a simple boxy body with one or two small vertical tube-line details in a light accent color running down the front face suggesting IV tubing.`,
  },
  device_labanalyzer: {
    ...DEVICE(),
    brief: `Lab Analyzer device icon, ${24}x${24}px, top-down equipment-box view.
Base tone: cyan (0x44ffff family). Silhouette: a wider, flatter console than the others, with a small row of 2-3 tiny square "sample slot" details along the front edge in a darker accent color, suggesting sample trays/wells.`,
  },
};
