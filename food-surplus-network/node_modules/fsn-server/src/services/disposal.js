/**
 * Pure decision engine for the food-recovery hierarchy.
 *
 *   animal feed -> biogas -> compost -> segregate & recycle packaging -> landfill (last resort)
 *
 * No database or clock access here, so it is fully unit-testable.
 */

export const DISPOSAL_HIERARCHY = [
  { method: 'animal_feed', rank: 1, label: 'Animal feed', dueInHours: 4 },
  { method: 'biogas', rank: 2, label: 'Biogas plant', dueInHours: 24 },
  { method: 'compost', rank: 3, label: 'Compost', dueInHours: 24 },
  { method: 'recycle_packaging', rank: 4, label: 'Segregate and recycle packaging', dueInHours: 48 },
  { method: 'landfill', rank: 5, label: 'Landfill (last resort)', dueInHours: 24 },
];

const HIERARCHY = Object.fromEntries(DISPOSAL_HIERARCHY.map((h) => [h.method, h]));

// Categories that are safe and useful for supervised animal feeding when still wholesome.
const ANIMAL_FEED_CATEGORIES = new Set(['cooked', 'bakery', 'produce', 'sweets', 'raw']);
// Wet, energy-rich food is ideal for anaerobic digestion.
const WET_CATEGORIES = new Set(['cooked', 'dairy', 'beverages', 'sweets']);
// Everything biodegradable that is not wet goes to compost.
const ORGANIC_CATEGORIES = new Set(['cooked', 'bakery', 'produce', 'dairy', 'sweets', 'raw', 'beverages']);
// Categories where the packaging itself is the recoverable material.
const PACKAGED_CATEGORIES = new Set(['packaged', 'beverages', 'dairy']);

export const MIN_ANIMAL_FEED_KG = 2;
const PACKAGING_SHARE = 0.12; // packaging is roughly 12 % of the weight of packaged food

// kg CO2e avoided per kg of food kept out of landfill by each method.
const CO2E_PER_KG = {
  animal_feed: 1.9,
  biogas: 1.6,
  compost: 1.2,
  recycle_packaging: 1.5, // applied to the packaging share only
  landfill: 0,
};

const round2 = (v) => Math.round(v * 100) / 100;

/**
 * Maps the condition recorded when the food was posted to its condition at expiry.
 * "fresh"/"good" food that simply passed its safe-to-eat window is still wholesome
 * (safe for animals, never for people). Food posted as "stale" is treated as spoiled.
 */
export function conditionAtExpiry(condition) {
  if (condition === 'stale') return 'spoiled';
  if (condition === 'contaminated' || condition === 'spoiled') return condition;
  return 'good';
}

const INSTRUCTIONS = {
  animal_feed: (kg, category) => [
    'Keep the food covered and away from direct sun until the volunteer arrives.',
    `Hand over all ${kg} kg to the assigned volunteer; do not mix in leftovers from other batches.`,
    `Serve in clean containers at a designated feeding spot; ${category} food must not be given to animals that are unwell.`,
    'Wash and return the containers, then mark the disposal as done on the Unclaimed & disposal page.',
  ],
  biogas: (kg) => [
    'Segregate the food from plastic, foil, skewers and tissues.',
    `Transfer the ${kg} kg into the wet-waste bin or the biogas plant collection drum.`,
    'Do not add oil, bones or dairy in large quantities to a community digester.',
    'Rinse the bin and mark the disposal as done on the Unclaimed & disposal page.',
  ],
  compost: (kg) => [
    'Remove any plastic, rubber bands, stickers and foil.',
    `Chop large pieces and mix the ${kg} kg with dry leaves or sawdust (about 1 part dry to 2 parts food).`,
    'Cover the pile to keep out flies and add it to the compost pit or the municipal green-waste pickup.',
    'Mark the disposal as done on the Unclaimed & disposal page.',
  ],
  recycle_packaging: () => [
    'Empty the food into the wet-waste bin; never rinse packaging that held dairy or meat.',
    'Rinse and flatten the clean packs, then keep them dry and separate from wet waste.',
    'Hand the packaging to the dry-waste / plastic recycler or the kabadiwala.',
    'Mark the disposal as done on the Unclaimed & disposal page.',
  ],
  landfill: () => [
    'Seal the waste in a bag so it cannot spill or attract pests.',
    'Keep it separate from any recyclable or compostable material.',
    'Hand it to the municipal waste collection vehicle only — never leave it in the open.',
    'Record why no recovery option was possible when you mark the disposal as done.',
  ],
};

/**
 * Picks the responsible disposal route.
 *
 * @param {object} input
 * @param {string} input.category     cooked | bakery | produce | dairy | packaged | sweets | raw | beverages
 * @param {number} input.quantityKg   estimated weight in kg
 * @param {string} [input.condition]  condition at expiry: good | stale | spoiled | contaminated
 * @param {string} [input.packaging]  loose | packed | mixed
 * @returns {{method:string, hierarchyRank:number, label:string, reason:string, instructions:string[],
 *            estimatedKg:number, co2eAvoidedKg:number, dueInHours:number, condition:string}}
 */
export function decideDisposal(input = {}) {
  const category = String(input.category || '').toLowerCase();
  const kg = Math.max(0, Number(input.quantityKg) || 0);
  const condition = conditionAtExpiry(input.condition);
  const rawPackaging = String(input.packaging || '').toLowerCase();
  const packaging =
    rawPackaging === 'sealed' || rawPackaging === 'packed' || rawPackaging === 'packaged'
      ? 'packed'
      : rawPackaging === 'mixed'
        ? 'mixed'
        : 'loose';
  const contaminated = condition === 'contaminated';

  let method;
  let reason;

  // 1. Animal feed — only wholesome, sufficiently large batches of suitable food.
  if (condition === 'good' && ANIMAL_FEED_CATEGORIES.has(category) && kg >= MIN_ANIMAL_FEED_KG) {
    method = 'animal_feed';
    reason = `The food is past its safe-to-eat window for people but is still wholesome and large enough (${round2(kg)} kg) for a supervised animal-feeding drive.`;
  } else if (ORGANIC_CATEGORIES.has(category) && !contaminated) {
    // 2. Biogas for wet food, 3. compost for everything else that is biodegradable.
    const wet = WET_CATEGORIES.has(category);
    method = wet ? 'biogas' : 'compost';
    if (condition === 'good' && ANIMAL_FEED_CATEGORIES.has(category)) {
      reason = `Only ${round2(kg)} kg — too small for a safe animal-feeding drive, so it is routed to ${wet ? 'a biogas plant' : 'compost'}.`;
    } else if (condition === 'spoiled') {
      reason = `The food has spoiled, so it must not be fed to animals; ${wet ? 'wet food is ideal for biogas' : 'it composts cleanly'}.`;
    } else {
      reason = `${category} food is not suitable for animal feed; ${wet ? 'wet, energy-rich food is best sent to a biogas plant' : 'dry plant-based food composts cleanly'}.`;
    }
  } else if (
    PACKAGED_CATEGORIES.has(category) &&
    packaging !== 'loose' &&
    !contaminated &&
    !(condition === 'spoiled' && packaging === 'mixed')
  ) {
    // 4. The food itself is unrecoverable, but clean packaging can be recycled.
    method = 'recycle_packaging';
    reason = 'The food inside is not recoverable, but the sealed packaging can be segregated, rinsed and sent for recycling.';
  } else {
    // 5. Landfill — only when nothing safer is possible.
    method = 'landfill';
    reason = contaminated
      ? 'The food is contaminated and cannot be safely fed to animals, composted or digested.'
      : condition === 'spoiled' && packaging === 'mixed'
        ? 'Spoiled food has soiled mixed packaging that cannot be separated for recycling.'
        : 'No safe recovery route is available for this mix of materials; landfill is the last resort.';
  }

  const meta = HIERARCHY[method];
  const kgRounded = round2(kg);
  const co2e = method === 'recycle_packaging' ? kg * PACKAGING_SHARE * CO2E_PER_KG[method] : kg * CO2E_PER_KG[method];

  return {
    method,
    hierarchyRank: meta.rank,
    label: meta.label,
    reason,
    instructions: INSTRUCTIONS[method](kgRounded, category),
    estimatedKg: kgRounded,
    co2eAvoidedKg: round2(co2e),
    dueInHours: meta.dueInHours,
    condition,
  };
}

export function disposalLabel(method) {
  return HIERARCHY[method]?.label || method;
}
