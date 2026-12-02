/**
 * Urgency + genuineness analysis for citizen need reports.
 * Uses the configured AI provider when available and falls back to transparent rules.
 */
import { generateReply, activeProvider } from './ai.js';

const URGENT_WORDS = [
  'child', 'children', 'baby', 'infant', 'elderly', 'pregnant', 'hospital', 'starving', 'starved', 'emergency',
  'immediately', 'no food since', 'fainted', 'sick', 'disabled', 'orphan', 'newborn', 'critical',
  'वृद्ध', 'बच्चे', 'बच्चा', 'गर्भवती', 'अस्पताल', 'भूखे', 'तुरंत', 'बीमार',
  'ಮಕ್ಕಳು', 'ಶಿಶು', 'ವೃದ್ಧ', 'ಗರ್ಭಿಣಿ', 'ಆಸ್ಪತ್ರೆ', 'ಹಸಿದ', 'ತಕ್ಷಣ', 'ಅನಾರೋಗ್ಯ',
];
const PRIORITY_WORDS = [
  'hungry', 'family', 'families', 'daily wage', 'no food', 'beggar', 'homeless', 'street', 'labour', 'labor',
  'widow', 'school', 'hostel', 'senior', 'alone',
  'भूख', 'परिवार', 'मजदूर', 'बेघर', 'ಹಸಿವು', 'ಕುಟುಂಬ', 'ಕೂಲಿ', 'ಮನೆಯಿಲ್ಲದ',
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function ruleBasedAnalysis({ title = '', description = '', peopleCount = 1, area = '', hasPhoto = true } = {}) {
  const text = `${title} ${description}`.toLowerCase();
  const urgentHit = URGENT_WORDS.find((w) => text.includes(w));
  const priorityHit = PRIORITY_WORDS.find((w) => text.includes(w));

  let urgency = 'normal';
  let urgencyReason = 'No urgent indicators were found in the report.';
  if (urgentHit || peopleCount >= 20) {
    urgency = 'urgent';
    urgencyReason = urgentHit ? `The report mentions "${urgentHit}".` : `${peopleCount} people are affected.`;
  } else if (priorityHit || peopleCount >= 8) {
    urgency = 'priority';
    urgencyReason = priorityHit ? `The report mentions "${priorityHit}".` : `${peopleCount} people are affected.`;
  }

  let score = 70;
  const reasons = [];
  if (hasPhoto) {
    score += 10;
    reasons.push('A photo was attached');
  } else {
    score -= 15;
    reasons.push('No photo was attached');
  }
  if (description.trim().length >= 40) {
    score += 5;
    reasons.push('The description is detailed');
  } else if (description.trim().length < 10) {
    score -= 10;
    reasons.push('The description is very short');
  }
  if (title.trim().length < 8) {
    score -= 10;
    reasons.push('The title is vague');
  }
  if (peopleCount > 200) {
    score -= 20;
    reasons.push('The number of people is unusually large');
  }
  if (area) {
    score += 5;
    reasons.push('A specific area was given');
  }
  if (urgentHit) score += 5;

  score = clamp(Math.round(score), 0, 100);
  const verdict = score >= 70 ? 'likely_genuine' : score >= 45 ? 'needs_review' : 'likely_fake';

  return {
    urgency,
    urgencyReason,
    genuineness: { score, verdict, reasons, source: 'rules' },
    // An urgent report that looks doubtful must still be seen by a human.
    flagForReview: verdict === 'likely_fake' && urgency === 'urgent',
  };
}

function parseJsonObject(text) {
  if (typeof text !== 'string') return null;
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

const SYSTEM = `You triage food-aid reports for an Indian food-rescue platform.
Reply with ONLY one JSON object and nothing else:
{"urgency":"normal|priority|urgent","urgencyReason":"one short sentence","genuinenessScore":0-100,"verdict":"likely_genuine|needs_review|likely_fake","reasons":["short reason","short reason"]}
Urgency: "urgent" for children, elderly people, pregnant women, medical emergencies or starvation; "priority" for families with no food today or large groups; otherwise "normal".
Genuineness: judge how plausible the report is from the text and whether a photo was attached. Be fair — never mark a report fake only because of poor spelling.`;

export async function analyzeNeed(input) {
  const rules = ruleBasedAnalysis(input);
  if (!activeProvider()) return rules;

  try {
    const content = [
      `Title: ${input.title}`,
      `Description: ${input.description || '(none)'}`,
      `People affected: ${input.peopleCount}`,
      `Area: ${input.area || '(not given)'}`,
      `Photo attached: ${input.hasPhoto ? 'yes (blurred for privacy)' : 'no'}`,
    ].join('\n');

    const { text } = await generateReply({
      system: SYSTEM,
      messages: [{ role: 'user', content }],
      temperature: 0.1,
      maxTokens: 260,
      timeoutMs: 12000,
    });
    const parsed = parseJsonObject(text);
    if (!parsed) return rules;

    const urgency = ['normal', 'priority', 'urgent'].includes(parsed.urgency) ? parsed.urgency : rules.urgency;
    const score = clamp(Math.round(Number(parsed.genuinenessScore)), 0, 100);
    if (!Number.isFinite(score)) return rules;
    const verdict = ['likely_genuine', 'needs_review', 'likely_fake'].includes(parsed.verdict)
      ? parsed.verdict
      : score >= 70
        ? 'likely_genuine'
        : score >= 45
          ? 'needs_review'
          : 'likely_fake';
    const reasons = Array.isArray(parsed.reasons)
      ? parsed.reasons.filter((r) => typeof r === 'string').slice(0, 4)
      : [];

    return {
      urgency,
      urgencyReason: typeof parsed.urgencyReason === 'string' ? parsed.urgencyReason.slice(0, 200) : rules.urgencyReason,
      genuineness: { score, verdict, reasons: reasons.length ? reasons : rules.genuineness.reasons, source: 'ai' },
      flagForReview: verdict === 'likely_fake' && urgency === 'urgent',
    };
  } catch (err) {
    console.warn(`[needs] AI analysis failed, using rules: ${err.message}`);
    return rules;
  }
}
