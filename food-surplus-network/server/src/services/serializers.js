import { fromPoint, haversineKm, roundKm } from '../utils/geo.js';
import { disposalLabel } from './disposal.js';

const idOf = (v) => (v ? String(v._id || v.id || v) : null);

/** Freshness as a 0-100 percentage of the safe-to-eat window that is left. */
export function freshnessPercent(listing, now = new Date()) {
  const start = new Date(listing.preparedAt).getTime();
  const end = new Date(listing.expiresAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  const pct = ((end - now.getTime()) / (end - start)) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

export function minutesUntil(date, now = new Date()) {
  const t = new Date(date).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.round((t - now.getTime()) / 60000);
}

/**
 * Turns a listing document into the JSON the client receives.
 * Phone numbers and live tracking are only exposed to the provider, the
 * claimer and admins.
 */
export function serializeListing(listing, viewer, { distanceKm = null, includeTimeline = false, now = new Date() } = {}) {
  const l = listing.toObject ? listing.toObject() : listing;
  const viewerId = viewer ? idOf(viewer) : null;
  const isOwner = Boolean(viewerId && idOf(l.provider) === viewerId);
  const isClaimer = Boolean(viewerId && l.claimedBy && idOf(l.claimedBy) === viewerId);
  const isAdmin = viewer?.role === 'admin';
  const canSeeContact = isOwner || isClaimer || isAdmin;
  const loc = fromPoint(l.location);

  const viewerLoc = viewer?.location ? fromPoint(viewer.location) : null;
  const distance =
    distanceKm != null
      ? roundKm(distanceKm)
      : viewerLoc && loc
        ? roundKm(haversineKm(viewerLoc, loc))
        : null;

  const isLive = l.status === 'available' && new Date(l.expiresAt).getTime() > now.getTime();

  return {
    id: idOf(l),
    title: l.title,
    description: l.description,
    category: l.category,
    diet: l.diet,
    condition: l.condition,
    packaging: l.packaging,
    quantityKg: l.quantityKg,
    servings: l.servings,
    reservedServings: l.reservedServings || 0,
    availableServings: Math.max(0, (l.servings || 0) - (l.reservedServings || 0)),
    photo: l.photo,
    preparedAt: l.preparedAt,
    safeForHours: l.safeForHours,
    expiresAt: l.expiresAt,
    escalateAt: l.escalateAt,
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
    status: l.status,
    isLive,
    provider: {
      id: idOf(l.provider),
      name: l.providerName,
      org: l.providerOrg,
      type: l.providerType,
      ...(canSeeContact ? { phone: l.provider?.phone || '' } : {}),
    },
    location: loc,
    address: l.address,
    area: l.area,
    distanceKm: distance,
    alertRadiusKm: l.alertRadiusKm,
    escalated: Boolean(l.escalatedAt),
    escalatedAt: l.escalatedAt,
    lastCall: Boolean(l.lastCallAt) && isLive,
    lastCallAt: l.lastCallAt,
    freshness: freshnessPercent(l, now),
    minutesLeft: minutesUntil(l.expiresAt, now),
    claimed: Boolean(l.claimedBy) || l.status === 'claimed',
    claimedBy: canSeeContact && l.claimedBy ? { id: idOf(l.claimedBy), name: l.claimedByName, role: l.claimedByRole, phone: l.claimedBy?.phone || '' } : null,
    claimedAt: l.claimedAt,
    claimDeadline: l.claimDeadline,
    claimMinutesLeft: l.claimDeadline ? minutesUntil(l.claimDeadline, now) : null,
    claimServings: l.claimServings || 0,
    releasedCount: l.releasedCount || 0,
    collectedAt: l.collectedAt,
    expiredAt: l.expiredAt,
    disposedAt: l.disposedAt,
    disposalId: idOf(l.disposal),
    permissions: {
      canEdit: isOwner && l.status === 'available',
      canDelete: (isOwner || isAdmin) && ['available', 'expired'].includes(l.status),
      canClaim: ['volunteer', 'ngo'].includes(viewer?.role) && isLive && (l.servings || 0) > (l.reservedServings || 0),
      canReserve: viewer?.role === 'recipient' && isLive && (l.servings || 0) > (l.reservedServings || 0),
      canCollect: (isOwner || isAdmin) && l.status === 'claimed',
      canRelease: (isClaimer || isAdmin) && l.status === 'claimed',
      canTrack: (isOwner || isClaimer || isAdmin) && l.status === 'claimed',
      canViewContact: canSeeContact,
    },
    ...(includeTimeline ? { timeline: l.timeline || [] } : {}),
  };
}

export function serializeReservation(r, viewer, { listing = null, now = new Date() } = {}) {
  const doc = r.toObject ? r.toObject() : r;
  const l = listing || doc.listing || {};
  const viewerId = viewer ? idOf(viewer) : null;
  const isRecipient = viewerId && idOf(doc.recipient) === viewerId;
  const isProvider = viewerId && idOf(doc.provider) === viewerId;
  const isAdmin = viewer?.role === 'admin';
  const canSeeCode = isRecipient || isProvider || isAdmin;
  const loc = fromPoint(l.location);
  const viewerLoc = viewer?.location ? fromPoint(viewer.location) : null;

  return {
    id: idOf(doc),
    listingId: idOf(doc.listing),
    listingTitle: l.title || doc.listingTitle || '',
    listingCategory: l.category || '',
    listingDiet: l.diet || '',
    listingPhoto: l.photo || '',
    listingStatus: l.status || '',
    listingArea: l.area || '',
    listingAddress: l.address || '',
    listingLocation: loc,
    distanceKm: viewerLoc && loc ? roundKm(haversineKm(viewerLoc, loc)) : null,
    providerId: idOf(doc.provider),
    providerName: l.providerName || '',
    providerOrg: l.providerOrg || '',
    providerPhone: isRecipient || isAdmin ? l.providerPhone || '' : '',
    recipientId: idOf(doc.recipient),
    recipientName: doc.recipientName,
    recipientPhone: isProvider || isAdmin ? doc.recipientPhone || '' : '',
    portions: doc.portions,
    portionKg: doc.portionKg,
    code: canSeeCode ? doc.code : undefined,
    status: doc.status,
    pickupBy: doc.pickupBy,
    minutesLeft: doc.status === 'active' ? minutesUntil(doc.pickupBy, now) : null,
    collectedAt: doc.collectedAt,
    cancelledAt: doc.cancelledAt,
    expiredAt: doc.expiredAt,
    createdAt: doc.createdAt,
    canCancel: isRecipient && doc.status === 'active' && new Date(doc.pickupBy).getTime() > now.getTime(),
    canVerify: (isProvider || isAdmin) && doc.status === 'active',
  };
}


/**
 * Disposal plan as the client sees it.
 *
 * Shared by GET /api/disposal and the listing detail endpoint so the shape is
 * identical everywhere (and `id` is always a string, never a raw `_id`).
 */
export function serializeDisposal(doc, viewer, now = new Date()) {
  const d = doc.toObject ? doc.toObject() : doc;
  const viewerId = viewer ? idOf(viewer) : null;
  const isOwner = Boolean(viewerId && idOf(d.provider) === viewerId);
  const isAdmin = viewer?.role === 'admin';
  const listing = d.listing && typeof d.listing === 'object' ? d.listing : null;
  const task = d.animalFeeding && typeof d.animalFeeding === 'object' ? d.animalFeeding : null;
  const dueAt = d.dueAt ? new Date(d.dueAt) : null;

  return {
    id: idOf(d),
    listingId: listing ? idOf(listing) : idOf(d.listing),
    listing: listing
      ? {
          id: idOf(listing),
          title: listing.title,
          category: listing.category,
          diet: listing.diet,
          quantityKg: listing.quantityKg,
          servings: listing.servings,
          photo: listing.photo,
          area: listing.area,
          address: listing.address,
          expiredAt: listing.expiredAt,
          status: listing.status,
        }
      : null,
    providerId: idOf(d.provider),
    providerName: d.providerName,
    category: d.category,
    condition: d.condition,
    method: d.method,
    methodLabel: disposalLabel(d.method),
    hierarchyRank: d.hierarchyRank,
    reason: d.reason,
    instructions: d.instructions || [],
    estimatedKg: d.estimatedKg,
    co2eAvoidedKg: d.co2eAvoidedKg,
    status: d.status,
    dueAt: d.dueAt,
    minutesLeft: d.status === 'completed' || !dueAt ? null : Math.round((dueAt.getTime() - now.getTime()) / 60000),
    reminderSentAt: d.reminderSentAt,
    overdueAt: d.overdueAt,
    completedAt: d.completedAt,
    completedByName: d.completedByName,
    notes: d.notes,
    createdAt: d.createdAt,
    animalFeeding: task
      ? {
          id: idOf(task),
          status: task.status,
          assignedToName: task.assignedToName || '',
          completedAt: task.completedAt,
        }
      : d.animalFeeding
        ? { id: idOf(d.animalFeeding), status: null, assignedToName: '', completedAt: null }
        : null,
    canComplete: (isOwner || isAdmin) && ['scheduled', 'overdue'].includes(d.status),
  };
}
