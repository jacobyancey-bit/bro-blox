import { BuildingScienceSpec } from '../types/architecture';

export const BUILDING_SCIENCE_DB: Record<string, BuildingScienceSpec> = {
  floor_finish: {
    id: 'floor_finish',
    name: 'Finished Flooring',
    role: 'aesthetic',
    loadBearing: false,
    dimensionsImperial: "Laid in 1' or ½' squares over the slab",
    whyNeeded: 'Gives a warm, cleanable walking surface and protects the concrete from wear.',
    whatIfRemoved: 'You would walk on bare concrete: cold, hard, and it stains easily.',
    funFact: 'Wet rooms get tile or vinyl because wood swells when water soaks in!',
  },
  porch_deck: {
    id: 'porch_deck',
    name: 'Porch Slab',
    role: 'structural',
    loadBearing: true,
    dimensionsImperial: 'Set ~1" lower than the house slab so rain runs away from the door',
    whyNeeded: 'Carries the porch columns and gives a dry step up into the house.',
    whatIfRemoved: 'Columns would sink and rain would pool against the front wall.',
    funFact: 'Porches slope about 1/8" per foot away from the house to shed water.',
  },
  foundation_slab: {
    id: 'foundation_slab',
    name: 'Concrete Foundation Slab',
    role: 'structural',
    loadBearing: true,
    dimensionsImperial: '4"–6" thick slab with 12" thickened perimeter footings',
    whyNeeded:
      'Distributes the entire weight of the house evenly into the ground and keeps soil moisture from wicking up into the wooden frame.',
    whatIfRemoved:
      'The wooden walls would sink unevenly into the soil, doors would jam, and moisture would quickly rot the framing lumber.',
    funFact:
      'Concrete is super strong when squished (compression), so builders embed steel rebar inside to help it resist bending too!',
  },
  sole_plate: {
    id: 'sole_plate',
    name: 'Bottom Plate (Sole Plate)',
    role: 'structural',
    loadBearing: true,
    dimensionsImperial: '2×4 lumber (actual 1½" × 3½")',
    whyNeeded:
      'Anchors the bottom of every vertical wall stud to the foundation or floor deck, tying the whole wall into one rigid frame.',
    whatIfRemoved:
      'Individual studs would slide or kick out under wind or roof weight because nothing anchors their feet together.',
    funFact:
      'On concrete slabs, the bottom plate is made from pressure-treated wood with a foam sill sealer underneath so it never rots.',
  },
  top_plate: {
    id: 'top_plate',
    name: 'Double Top Plate',
    role: 'structural',
    loadBearing: true,
    dimensionsImperial: 'Two stacked 2×4s (3" tall × 3½" wide)',
    whyNeeded:
      'Links the tops of all studs together, locks intersecting walls at corners, and spreads roof rafter loads across multiple studs.',
    whatIfRemoved:
      'Roof rafters that land between studs would bend the wall downward, and corners could pull apart in strong winds.',
    funFact:
      'Carpenters overlap the second top plate at every corner like interlocking LEGO bricks to lock walls together!',
  },
  wall_stud: {
    id: 'wall_stud',
    name: 'Wall Stud (16" On-Center)',
    role: 'structural',
    loadBearing: true,
    dimensionsImperial: '2×4 × 8\' (actual 1½" × 3½" × 92⅝")',
    whyNeeded:
      'Vertical columns that carry the weight of upper floors and the roof down to the foundation—and give drywall and siding solid wood to screw into.',
    whatIfRemoved:
      'Removing studs creates an unsupported gap where the top plate can sag and drywall has nothing solid to fasten to.',
    funFact:
      'Why 16 inches apart? Because 16 divides evenly into 48 inches (4 feet) and 96 inches (8 feet)—the exact size of standard plywood and drywall sheets!',
  },
  window_header: {
    id: 'window_header',
    name: 'Window / Door Header',
    role: 'structural',
    loadBearing: true,
    dimensionsImperial: 'Double 2×8 beam (3½" thick × 7¼" tall)',
    whyNeeded:
      'Acts like a mini bridge over a window or door opening, carrying roof and floor weight sideways around the glass and down into the jack studs.',
    whatIfRemoved:
      'Gravity pushes straight down onto the window frame—cracking the drywall, sticking the door, or even shattering the glass!',
    funFact:
      'The wider the window, the taller the header beam needs to be—big picture windows sometimes use engineered LVL beams or steel.',
  },
  king_jack_stud: {
    id: 'king_jack_stud',
    name: 'King & Jack (Trimmer) Studs',
    role: 'structural',
    loadBearing: true,
    dimensionsImperial: 'Paired 2×4s flanking each opening',
    whyNeeded:
      'Jack studs sit directly underneath each end of the header to hold it up, while full-height King studs stiffen the opening from floor to ceiling.',
    whatIfRemoved:
      'The header would only be held up by nails in shear instead of resting on solid wood, causing the opening to sag.',
    funFact:
      'Carpenters always say "wood-to-wood bearing"—meaning heavy beams should rest on top of posts, never hang from nails alone.',
  },
  osb_sheathing: {
    id: 'osb_sheathing',
    name: 'OSB Structural Sheathing',
    role: 'hybrid',
    loadBearing: true,
    dimensionsImperial: '4\' × 8\' sheets, 7/16" thick',
    whyNeeded:
      'Nailed across the outside of the studs to stop the house from leaning sideways like a parallelogram during windstorms (called "shear strength").',
    whatIfRemoved:
      'A framed wall without sheathing can rack or lean sideways like an open cardboard box with no back panel.',
    funFact:
      'OSB stands for Oriented Strand Board—wood strands are glued in cross-layered directions so it is strong both vertically and horizontally.',
  },
  insulation_batt: {
    id: 'insulation_batt',
    name: 'Fiberglass Batt Insulation',
    role: 'thermal',
    loadBearing: false,
    dimensionsImperial: '3½" thick (R-13 to R-15) × 15" wide bays',
    whyNeeded:
      'Traps millions of tiny still-air pockets between the studs to slow heat flow—keeping the house cozy in winter and cool in summer.',
    whatIfRemoved:
      'The house would stay standing, but rooms would feel drafty, noisy, and lose heat rapidly through the empty wall cavities.',
    funFact:
      'Never squish insulation too tightly! It is actually the trapped air inside the fluffy fibers that insulates, not the glass itself.',
  },
  drywall_sheet: {
    id: 'drywall_sheet',
    name: 'Gypsum Drywall Sheet',
    role: 'hybrid',
    loadBearing: false,
    dimensionsImperial: '4\' × 8\' × ½" gypsum board',
    whyNeeded:
      'Creates smooth interior walls, dampens sound between rooms, and adds vital fire resistance because gypsum rock naturally contains locked-in water molecules.',
    whatIfRemoved:
      'You would see exposed studs and fluffy insulation, and fire could spread much faster through open framing.',
    funFact:
      'Drywall screws are driven just deep enough to dimple the paper without tearing it—tearing the paper weakens the hold!',
  },
  drywall_mud: {
    id: 'drywall_mud',
    name: 'Joint Tape & Compound ("Mud")',
    role: 'aesthetic',
    loadBearing: false,
    dimensionsImperial: '2" paper tape + 3 feathered coats of joint compound',
    whyNeeded:
      'Hides the seams and screw dimples between 4\'×8\' drywall sheets so the wall looks like one seamless, continuous surface once painted.',
    whatIfRemoved:
      'Every vertical seam and screw head would show right through your paint, and seasonal humidity changes could open hairline cracks.',
    funFact:
      'Pro drywall finishers feather each coat wider than the last—up to 12 inches wide—to trick your eyes into seeing a perfectly flat wall!',
  },
  wall_primer: {
    id: 'wall_primer',
    name: 'Drywall Sealer Primer',
    role: 'hybrid',
    loadBearing: false,
    dimensionsImperial: '1 even coat (~350 sq ft per gallon)',
    whyNeeded:
      'Seals porous drywall paper and dusty joint mud so your topcoat paint absorbs evenly and sticks tightly without peeling.',
    whatIfRemoved:
      'If you paint directly on raw drywall, the mud seams soak up paint differently than the paper, leaving blotchy dull spots called "flashing"!',
    funFact:
      'Priming first actually saves money and time because you need fewer coats of expensive colored paint to get a rich, even finish.',
  },
  interior_paint: {
    id: 'interior_paint',
    name: 'Interior Architectural Paint',
    role: 'aesthetic',
    loadBearing: false,
    dimensionsImperial: '2 finish coats (Matte, Eggshell, Satin, or Semi-Gloss)',
    whyNeeded:
      'Brings color, mood, and personality to a room while protecting the drywall surface from scuffs, fingerprints, and everyday splashes.',
    whatIfRemoved:
      'Primer alone is chalky and scuffs easily—finish paint adds a washable, durable protective film in any color you imagine.',
    funFact:
      'Painters "cut in" corners and trim with an angled paintbrush first, then roll the big middle area with a paint roller for a smooth texture.',
  },
  baseboard_trim: {
    id: 'baseboard_trim',
    name: 'Baseboard Molding',
    role: 'aesthetic',
    loadBearing: false,
    dimensionsImperial: '½" × 4½" painted wood trim',
    whyNeeded:
      'Covers the tiny expansion gap left between the bottom of the drywall and the flooring, and protects walls from vacuums, shoes, and furniture.',
    whatIfRemoved:
      'Nothing falls down, but you would see the rough raw edge where the drywall meets the floor.',
    funFact:
      'Wood flooring naturally expands in humid summers and shrinks in dry winters—baseboards hide the breathing room it needs!',
  },
  exterior_siding: {
    id: 'exterior_siding',
    name: 'Exterior Cladding & Siding',
    role: 'envelope',
    loadBearing: false,
    dimensionsImperial: 'Overlapping clapboard, cedar, or stucco rainscreen',
    whyNeeded:
      'Acts like the house\'s raincoat—shedding rain, snow, and UV sunlight away from the wooden sheathing while giving the home its signature style.',
    whatIfRemoved:
      'Rainwater would soak the OSB sheathing and leak into the wall framing, eventually causing mold and wood rot.',
    funFact:
      'Horizontal clapboard siding overlaps like fish scales so gravity always pulls rainwater down and away from the wall!',
  },
  window_unit: {
    id: 'window_unit',
    name: 'Double-Pane Insulated Window',
    role: 'hybrid',
    loadBearing: false,
    dimensionsImperial: 'Tempered double glazing with perimeter flashing',
    whyNeeded:
      'Brings natural daylight, fresh air, and outdoor views inside while two panes of glass trap insulating gas to keep indoor heat in.',
    whatIfRemoved:
      'The room loses natural light and ventilation—or leaves an open hole to the weather!',
    funFact:
      'Real windows have waterproof tape called "flashing" tucked around their edges so any stray water drains back outside.',
  },
  door_unit: {
    id: 'door_unit',
    name: 'Entry / Interior Door Assembly',
    role: 'hybrid',
    loadBearing: false,
    dimensionsImperial: '3\'-0" × 6\'-8" standard door slab in jamb',
    whyNeeded:
      'Provides safe entry, privacy, sound control, and weather-stripping seals against outdoor drafts.',
    whatIfRemoved:
      'You lose security, privacy, and climate control between spaces.',
    funFact:
      'Standard residential doors in the US are 6 feet 8 inches tall (80 inches) so almost everyone can walk through comfortably.',
  },
  roof_rafter: {
    id: 'roof_rafter',
    name: 'Roof Rafters & Trusses',
    role: 'structural',
    loadBearing: true,
    dimensionsImperial: '2×8 rafters spaced 16"–24" O.C.',
    whyNeeded:
      'Forms the sloped skeleton of the roof, transferring the heavy weight of shingles, rain, and winter snow outward to the load-bearing walls.',
    whatIfRemoved:
      'The roof covering would have nothing rigid to rest on and would cave inward under its own weight.',
    funFact:
      'Triangles are the strongest shape in architecture—that is why pitched roof trusses use triangular geometry!',
  },
  roof_shingles: {
    id: 'roof_shingles',
    name: 'Roofing Shingles / Membrane',
    role: 'envelope',
    loadBearing: false,
    dimensionsImperial: 'Layered weatherproof roofing over underlayment',
    whyNeeded:
      'The primary umbrella of the house—sheds rain, snow, and hail off the sloped roof and into the gutters.',
    whatIfRemoved:
      'Rain would pour straight through the attic framing and ruin the insulation and ceilings below.',
    funFact:
      'Lighter-colored roofs reflect more summer sunlight, helping keep upstairs bedrooms noticeably cooler!',
  },
  porch_column: {
    id: 'porch_column',
    name: 'Structural Porch Column',
    role: 'hybrid',
    loadBearing: true,
    dimensionsImperial: '6×6 timber post with decorative Craftsman wrap',
    whyNeeded:
      'Carries the weight of the front porch roof down to concrete piers while giving the entryway classic architectural charm.',
    whatIfRemoved:
      'The porch roof overhang would lose its front support and sag downward!',
    funFact:
      'Craftsman bungalow columns taper slightly narrower toward the top—a design trick borrowed from ancient Greek temples to look graceful.',
  },
  interior_furniture: {
    id: 'interior_furniture',
    name: 'Interior Decor & Furnishings',
    role: 'aesthetic',
    loadBearing: false,
    dimensionsImperial: 'Human-scale movable furnishings',
    whyNeeded:
      'Turns an engineered shelter into a warm, livable home—defining conversation zones, scale, comfort, and personal style.',
    whatIfRemoved:
      'The building stays completely safe and structurally sound, just empty and echoey!',
    funFact:
      'Architects always place furniture on floor plans early to check "circulation paths"—making sure you have at least 3 feet of walking space.',
  },
};

export const ROLE_META: Record<
  BuildingScienceSpec['role'],
  { label: string; color: string; bg: string; border: string }
> = {
  structural: {
    label: 'Structural',
    color: '#9a3412',
    bg: '#ffedd5',
    border: '#fdba74',
  },
  envelope: {
    label: 'Weather Envelope',
    color: '#1e40af',
    bg: '#dbeafe',
    border: '#93c5fd',
  },
  thermal: {
    label: 'Thermal & Comfort',
    color: '#0f766e',
    bg: '#ccfbf1',
    border: '#5eead4',
  },
  aesthetic: {
    label: 'Aesthetic & Style',
    color: '#86198f',
    bg: '#fae8ff',
    border: '#f0abfc',
  },
  hybrid: {
    label: 'Structural + Style',
    color: '#3f6212',
    bg: '#ecfccb',
    border: '#bef264',
  },
};
