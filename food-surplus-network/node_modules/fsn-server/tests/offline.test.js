/**
 * Unit tests for the offline (rule-based) assistant.
 * Run: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offlineReply } from '../src/services/assistant/offline.js';

const context = {
  user: { name: 'Asha', role: 'volunteer', hasLocation: true },
  claimPickupMinutes: 90,
  alertRadiusKm: 5,
  escalationRadiusKm: 20,
  lastCallMinutes: 60,
  month: '2026-08',
  nearbyFood: [
    { title: 'Veg thali meals', category: 'cooked', quantityKg: 14, servingsLeft: 35, minutesLeft: 180, distanceKm: 0.8, provider: 'Spice Garden', area: 'Indiranagar', lastCall: false },
  ],
  myListings: [],
  myClaims: [{ title: 'Vegetable pulao', status: 'claimed', quantityKg: 9, provider: 'Coastal Breeze', area: 'HSR Layout', claimMinutesLeft: 40 }],
  myReservations: [],
  myTasks: [{ title: 'Feed stray dogs near MG Road', status: 'open', estimatedKg: 6, area: 'MG Road' }],
  openNeeds: [{ title: 'Family of five needs dinner', urgency: 'urgent', peopleCount: 5, area: 'Koramangala', distanceKm: 1.2 }],
  monthly: { foodPosted: 120, collected: 96, kgRescued: 480, rescueRate: 80, expired: 12, meals: 1200, co2eAvoided: 1200, needsReported: 30, needsClosed: 22 },
  leaderboard: [{ rank: 1, name: 'Asha', role: 'volunteer', reputation: 320 }],
};

test('answers "what food is near me" from live data', () => {
  const reply = offlineReply({ message: 'What food is available near me?', language: 'en', context });
  assert.match(reply, /Veg thali meals/);
  assert.match(reply, /0\.8 km/);
});

test('answers "my tasks" with claims and feeding tasks', () => {
  const reply = offlineReply({ message: 'What are my tasks?', language: 'en', context });
  assert.match(reply, /Vegetable pulao/);
  assert.match(reply, /Feed stray dogs/);
});

test('answers "monthly stats"', () => {
  const reply = offlineReply({ message: 'Show me this month\'s statistics', language: 'en', context });
  assert.match(reply, /480 kg/);
  assert.match(reply, /80%/);
});

test('answers "what happens if nobody claims" with the disposal hierarchy', () => {
  const reply = offlineReply({ message: 'What happens if nobody claims the food?', language: 'en', context });
  assert.match(reply, /animal feed/i);
  assert.match(reply, /biogas/i);
  assert.match(reply, /landfill/i);
});

test('answers how-to questions', () => {
  assert.match(offlineReply({ message: 'How do I claim food?', language: 'en', context }), /Claim/);
  assert.match(offlineReply({ message: 'How do I reserve portions?', language: 'en', context }), /Reserve/);
  assert.match(offlineReply({ message: 'How do I report a need?', language: 'en', context }), /Report/);
});

test('never suggests giving expired food to people', () => {
  for (const question of ['What happens if nobody claims?', 'Can I give expired food to someone?', 'Is it safe to eat expired food?']) {
    const reply = offlineReply({ message: question, language: 'en', context });
    assert.doesNotMatch(reply, /give (it|the food|expired food) to (people|someone|them)/i);
    assert.doesNotMatch(reply, /safe to (eat|give)/i);
  }
});

test('replies in Hindi and Kannada', () => {
  const hindi = offlineReply({ message: 'What food is near me?', language: 'hi', context });
  assert.match(hindi, /Veg thali meals/);
  assert.ok(/[\u0900-\u097F]/.test(hindi), 'expected Devanagari text');
  const kannada = offlineReply({ message: 'What food is near me?', language: 'kn', context });
  assert.ok(/[\u0C80-\u0CFF]/.test(kannada), 'expected Kannada text');
});

test('gives a helpful fallback for unknown questions', () => {
  const reply = offlineReply({ message: 'Tell me a joke', language: 'en', context });
  assert.match(reply, /not sure/i);
});
