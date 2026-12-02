export const ROLES = ['citizen', 'provider', 'recipient', 'volunteer', 'ngo', 'admin'];
export const PUBLIC_ROLES = ['citizen', 'provider', 'recipient', 'volunteer', 'ngo'];

export const PROVIDER_TYPES = ['restaurant', 'pg', 'hostel', 'canteen', 'caterer', 'other'];

export const FOOD_CATEGORIES = ['cooked', 'bakery', 'produce', 'dairy', 'packaged', 'sweets', 'raw', 'beverages'];
export const DIETS = ['veg', 'non-veg', 'vegan', 'jain', 'eggetarian'];
export const FOOD_CONDITIONS = ['fresh', 'good', 'stale'];
export const PACKAGING_TYPES = ['loose', 'packed', 'mixed'];

export const LISTING_STATUSES = ['available', 'claimed', 'collected', 'expired', 'disposed'];

export const TIMELINE_TYPES = [
  'posted',
  'edited',
  'escalated',
  'last_call',
  'claimed',
  'released',
  'collected',
  'expired',
  'disposal_planned',
  'disposed',
  'reserved',
  'reservation_collected',
  'reservation_cancelled',
];

export const RESERVATION_STATUSES = ['active', 'collected', 'cancelled', 'expired'];

export const NEED_STATUSES = ['open', 'assigned', 'delivered', 'closed', 'rejected'];
export const URGENCY_LEVELS = ['normal', 'priority', 'urgent'];

export const DISPOSAL_METHODS = ['animal_feed', 'biogas', 'compost', 'recycle_packaging', 'landfill'];
export const DISPOSAL_STATUSES = ['scheduled', 'overdue', 'completed'];
export const TASK_STATUSES = ['open', 'assigned', 'completed'];

// One nutritious Indian meal is roughly 400 g of cooked food.
export const MEAL_KG = 0.4;

// Avoided emissions when 1 kg of food is kept out of landfill (methane) and replaces production.
export const RESCUE_CO2E_PER_KG = 2.5;

// Reputation points
export const POINTS = {
  listingPosted: 5,
  listingCollected: 20,
  reservationCollected: 5,
  needDelivered: 30,
  urgentNeedDelivered: 40,
  animalFeeding: 15,
};

// How the population is spread over the day (hours, IST) for the demo seed.
export const DEFAULT_PORTION_KG = 0.4;
