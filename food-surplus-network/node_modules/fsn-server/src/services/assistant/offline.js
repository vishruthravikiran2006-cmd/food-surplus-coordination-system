/**
 * Offline, rule-based assistant.
 *
 * Used when no AI API key is configured (or the provider is unreachable).
 * It answers from the same live database context as the AI path, in English,
 * Hindi or Kannada, and never suggests giving expired food to people.
 */

const pick = (lang, en, hi, kn) => (lang === 'hi' ? hi : lang === 'kn' ? kn : en);

const KEYWORDS = {
  safety: [
    'give expired', 'expired food to people', 'expired food to', 'eat expired', 'feed expired', 'serve expired',
    'old food to people', 'spoiled food to people', 'can i give expired', 'serve old food', 'give old food',
    'एक्सपायर्ड खाना लोगों', 'खराब खाना लोगों', 'पुराना खाना लोगों', 'एक्सपायर्ड खाना खिला',
    'ಮುಕ್ತಾಯವಾದ ಆಹಾರ ಜನರಿಗೆ', 'ಹಳೆಯ ಆಹಾರ ಜನರಿಗೆ', 'ಕೆಟ್ಟ ಆಹಾರ ಜನರಿಗೆ',
  ],
  unclaimed: [
    'nobody claim', 'no one claim', 'not claimed', 'unclaimed', 'expire', 'disposal', 'dispose', 'waste',
    'last call', 'goes bad', 'what happens if', 'nobody takes',
    'कोई नहीं ले', 'एक्सपायर', 'निपटान', 'कचरा', 'कोई क्लेम',
    'ಯಾರೂ ಕ್ಲೈಮ್', 'ಮುಕ್ತಾಯ', 'ವಿಲೇವಾರಿ', 'ಕಸ', 'ಯಾರೂ ತೆಗೆದುಕೊಳ್ಳ',
  ],
  howto: [
    'how do i', 'how to', 'how can i', 'where do i', 'where can i', 'steps to', 'guide',
    'कैसे', 'कहाँ', 'कहां', 'ಹೇಗೆ', 'ಎಲ್ಲಿ',
  ],
  tasks: [
    'my task', 'my claim', 'my pickup', 'my work', 'assigned to me', 'what should i do', 'my deliveries',
    'मेरा काम', 'मेरी पिकअप', 'मेरा दावा', 'ನನ್ನ ಕೆಲಸ', 'ನನ್ನ ಪಿಕಪ್', 'ನನ್ನ ಕ್ಲೈಮ್',
  ],
  reservations: [
    'my reservation', 'pickup code', 'my code', 'booking', 'my booking', 'reserved', 'my portions',
    'मेरी बुकिंग', 'मेरा कोड', 'पिकअप कोड', 'ನನ್ನ ಕೋಡ್', 'ನನ್ನ ಬುಕಿಂಗ್', 'ಪಿಕಪ್ ಕೋಡ್',
  ],
  mylistings: ['my listing', 'my food', 'i posted', 'my post', 'मेरी लिस्टिंग', 'मेरा खाना', 'ನನ್ನ ಪಟ್ಟಿ', 'ನನ್ನ ಆಹಾರ'],
  stats: [
    'stat', 'this month', 'monthly', 'impact', 'numbers', 'how much', 'rescue rate', 'meals', 'co2',
    'महीना', 'आंकड़े', 'प्रभाव', 'ಪ್ರತಿ ತಿಂಗಳು', 'ಅಂಕಿಅಂಶ', 'ಪರಿಣಾಮ',
  ],
  needs: [
    'need report', 'people need', 'need food', 'open need', 'report a need', 'report need', 'someone needs',
    'जरूरत', 'आवश्यकता', 'रिपोर्ट', 'ಅಗತ್ಯ', 'ಬೇಡಿಕೆ', 'ವರದಿ',
  ],
  leaderboard: [
    'leaderboard', 'top rescuer', 'ranking', 'rank', 'points', 'reputation', 'best volunteer',
    'लीडरबोर्ड', 'शीर्ष', 'अंक', 'ಲೀಡರ್', 'ಅಗ್ರ', 'ಅಂಕ',
  ],
  nearby: [
    'near me', 'nearby', 'near by', 'around me', 'available', 'what food', 'food near', 'surplus', 'hungry',
    'find food', 'show food', 'any food',
    'पास', 'आस-पास', 'उपलब्ध', 'खाना', 'ಹತ್ತಿರ', 'ಸಮೀಪ', 'ಲಭ್ಯ', 'ಆಹಾರ',
  ],
  help: ['help', 'what can you do', 'what do you do', 'options', 'मदद', 'सहायता', 'ಸಹಾಯ'],
  greeting: ['hi', 'hello', 'hey', 'namaste', 'namaskara', 'नमस्ते', 'नमस्कार', 'ನಮಸ್ಕಾರ', 'ಹಲೋ'],
  thanks: ['thank', 'thanks', 'dhanyavad', 'धन्यवाद', 'ಧನ್ಯವಾದ'],
};

const INTENT_ORDER = [
  'safety', 'unclaimed', 'howto', 'tasks', 'reservations', 'mylistings', 'stats', 'needs',
  'leaderboard', 'nearby', 'help', 'greeting', 'thanks',
];

const TOPICS = [
  ['verify', ['verify', 'pickup code', 'code', 'सत्याप', 'ಪರಿಶೀಲ']],
  ['reserve', ['reserve', 'reservation', 'portion', 'book', 'बुकिंग', 'आरक्ष', 'ಬುಕಿಂಗ್', 'ಕಾಯ್ದಿರಿಸ']],
  ['claim', ['claim', 'क्लेम', 'दावा', 'ಕ್ಲೈಮ್']],
  ['post', ['post', 'list food', 'add food', 'publish', 'upload food', 'पोस्ट', 'जोड़', 'ಪೋಸ್ಟ್', 'ಸೇರಿಸ']],
  ['navigate', ['navigate', 'navigation', 'direction', 'route', 'map', 'gps', 'रास्ता', 'नक्शा', 'ದಾರಿ', 'ನಕ್ಷೆ']],
  ['track', ['track', 'live location', 'where is the volunteer', 'ट्रैक', 'ಟ್ರ್ಯಾಕ್']],
  ['need', ['report', 'need', 'जरूरत', 'रिपोर्ट', 'ಅಗತ್ಯ', 'ವರದಿ']],
  ['dispose', ['dispos', 'expired', 'unclaimed', 'waste', 'निपटान', 'ವಿಲೇವಾರಿ']],
  ['stats', ['stat', 'chart', 'csv', 'export', 'month', 'आंकड़े', 'ಅಂಕಿಅಂಶ']],
  ['language', ['language', 'hindi', 'kannada', 'english', 'भाषा', 'ಭಾಷೆ']],
  ['partner', ['partner', 'partnership', 'community', 'animal', 'साझेदारी', 'ಪಾಲುದಾರ']],
  ['profile', ['location', 'my area', 'profile', 'address', 'पता', 'ಪ್ರೊಫೈಲ್']],
  ['find', ['find', 'available', 'near', 'पास', 'ಹತ್ತಿರ']],
];

function matches(haystack, keyword) {
  if (keyword.length <= 4 && /^[a-z ]+$/.test(keyword)) {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|\\s)${escaped}(\\s|$|[?.!,])`).test(haystack);
  }
  return haystack.includes(keyword);
}

export function detectIntent(message) {
  const text = String(message || '').toLowerCase().trim();
  if (!text) return 'help';
  for (const intent of INTENT_ORDER) {
    if (KEYWORDS[intent].some((kw) => matches(text, kw))) return intent;
  }
  return 'fallback';
}

export function detectTopic(message) {
  const text = String(message || '').toLowerCase();
  for (const [topic, words] of TOPICS) {
    if (words.some((w) => text.includes(w))) return topic;
  }
  return 'general';
}

function duration(minutes, lang) {
  if (minutes == null) return '';
  if (minutes < 60) return pick(lang, `${minutes} min`, `${minutes} मिनट`, `${minutes} ನಿಮಿಷ`);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const rest = m ? pick(lang, ` ${m} min`, ` ${m} मिनट`, ` ${m} ನಿಮಿಷ`) : '';
  return pick(lang, `${h} h${rest}`, `${h} घंटे${rest}`, `${h} ಗಂಟೆ${rest}`);
}

function distance(km, lang) {
  if (km == null) return '';
  return pick(lang, `, ${km} km away`, `, ${km} किमी दूर`, `, ${km} ಕಿ.ಮೀ ದೂರ`);
}

function foodLine(f, lang) {
  const time = duration(f.minutesLeft, lang);
  const left = pick(lang, `${f.servingsLeft} portions`, `${f.servingsLeft} पोर्शन`, `${f.servingsLeft} ಪೋರ್ಷನ್`);
  const kg = pick(lang, `${f.quantityKg} kg`, `${f.quantityKg} किग्रा`, `${f.quantityKg} ಕೆ.ಜಿ`);
  const tail = [f.provider, f.area].filter(Boolean).join(', ');
  return `- **${f.title}** — ${kg}, ${left}, ${time}${distance(f.distanceKm, lang)}${tail ? ` · ${tail}` : ''}${f.lastCall ? pick(lang, ' · LAST CALL', ' · अंतिम कॉल', ' · ಕೊನೆಯ ಕರೆ') : ''}`;
}

function howTo(topic, ctx, lang) {
  const pickup = ctx.claimPickupMinutes;
  switch (topic) {
    case 'claim':
      return pick(
        lang,
        `To claim food:\n- Open **Food** and pick a listing (grid or map view).\n- Tap **Claim food**. The listing becomes Claimed and a ${pickup}-minute pickup deadline starts.\n- You are taken to the **Navigate** screen with your live GPS, the driving route, ETA and directions.\n- Collect within ${pickup} minutes, otherwise the claim is released automatically.`,
        `खाना क्लेम करने के लिए:\n- **Food** खोलें और एक लिस्टिंग चुनें।\n- **Claim food** दबाएँ। ${pickup} मिनट की पिकअप अवधि शुरू हो जाएगी।\n- **Navigate** स्क्रीन पर लाइव GPS, रूट, ETA और दिशा-निर्देश मिलेंगे।\n- ${pickup} मिनट में न पहुँचने पर क्लेम अपने-आप छूट जाएगा।`,
        `ಆಹಾರ ಕ್ಲೈಮ್ ಮಾಡಲು:\n- **Food** ತೆರೆಯಿರಿ ಮತ್ತು ಪಟ್ಟಿಯನ್ನು ಆರಿಸಿ.\n- **Claim food** ಒತ್ತಿ. ${pickup} ನಿಮಿಷಗಳ ಪಿಕಪ್ ಸಮಯ ಪ್ರಾರಂಭವಾಗುತ್ತದೆ.\n- **Navigate** ಪರದೆಯಲ್ಲಿ ಲೈವ್ GPS, ಮಾರ್ಗ, ETA ಮತ್ತು ದಿಕ್ಕುಸೂಚಿ ಸಿಗುತ್ತದೆ.\n- ${pickup} ನಿಮಿಷಗಳಲ್ಲಿ ತಲುಪದಿದ್ದರೆ ಕ್ಲೈಮ್ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಬಿಡುಗಡೆಯಾಗುತ್ತದೆ.`,
      );
    case 'reserve':
      return pick(
        lang,
        `To reserve portions:\n- Open **Food**, choose a listing and tap **Reserve portions**.\n- You get a **6-digit pickup code**.\n- Show the code at the provider before the pickup deadline. The provider verifies it on **Pickup codes**.\n- Cancel any time from **Reservations**.`,
        `पोर्शन आरक्षित करने के लिए:\n- **Food** खोलें, लिस्टिंग चुनें और **Reserve portions** दबाएँ।\n- आपको **6 अंकों का पिकअप कोड** मिलेगा।\n- समय सीमा से पहले प्रोवाइडर को कोड दिखाएँ। प्रोवाइडर **Pickup codes** पर सत्यापित करेगा।\n- **Reservations** से कभी भी रद्द करें।`,
        `ಪೋರ್ಷನ್ ಕಾಯ್ದಿರಿಸಲು:\n- **Food** ತೆರೆಯಿರಿ, ಪಟ್ಟಿ ಆರಿಸಿ ಮತ್ತು **Reserve portions** ಒತ್ತಿ.\n- ನಿಮಗೆ **6 ಅಂಕಿಗಳ ಪಿಕಪ್ ಕೋಡ್** ಸಿಗುತ್ತದೆ.\n- ಗಡುವಿನೊಳಗೆ ಪೂರೈಕದಾರರಿಗೆ ಕೋಡ್ ತೋರಿಸಿ. ಅವರು **Pickup codes** ನಲ್ಲಿ ಪರಿಶೀಲಿಸುತ್ತಾರೆ.\n- **Reservations** ನಿಂದ ಯಾವಾಗ ಬೇಕಾದರೂ ರದ್ದು ಮಾಡಿ.`,
      );
    case 'post':
      return pick(
        lang,
        `To post surplus food (providers):\n- Open **Post food** in the sidebar.\n- Add a photo, quantity in kg, servings, preparation time and safe-to-eat hours.\n- Pin the location on the map (tap, drag the pin or use "Use my location").\n- Tap **Publish**. Volunteers and NGOs within ${ctx.alertRadiusKm} km are alerted immediately.`,
        `सरप्लस खाना पोस्ट करने के लिए (प्रोवाइडर):\n- साइडबार में **Post food** खोलें।\n- फोटो, किग्रा में मात्रा, सर्विंग्स, तैयारी का समय और सुरक्षित घंटे जोड़ें।\n- नक्शे पर लोकेशन पिन करें।\n- **Publish** दबाएँ। ${ctx.alertRadiusKm} किमी के भीतर के स्वयंसेवकों और NGOs को तुरंत सूचना मिलेगी।`,
        `ಹೆಚ್ಚುವರಿ ಆಹಾರ ಪೋಸ್ಟ್ ಮಾಡಲು (ಪೂರೈಕದಾರರು):\n- ಸೈಡ್‌ಬಾರ್‌ನಲ್ಲಿ **Post food** ತೆರೆಯಿರಿ.\n- ಫೋಟೋ, ಕೆ.ಜಿ ಪ್ರಮಾಣ, ಸರ್ವಿಂಗ್ಸ್, ತಯಾರಿಸಿದ ಸಮಯ ಮತ್ತು ಸುರಕ್ಷಿತ ಗಂಟೆಗಳನ್ನು ಸೇರಿಸಿ.\n- ನಕ್ಷೆಯಲ್ಲಿ ಸ್ಥಳ ಪಿನ್ ಮಾಡಿ.\n- **Publish** ಒತ್ತಿ. ${ctx.alertRadiusKm} ಕಿ.ಮೀ ಒಳಗಿನ ಸ್ವಯಂಸೇವಕರಿಗೆ ಮತ್ತು NGOs ಗೆ ತಕ್ಷಣ ಸೂಚನೆ ಹೋಗುತ್ತದೆ.`,
      );
    case 'verify':
      return pick(
        lang,
        `To verify a pickup code (providers):\n- Open **Pickup codes** in the sidebar.\n- Type the recipient's 6-digit code and tap **Verify**.\n- The reservation is marked collected and the recipient is notified.`,
        `पिकअप कोड सत्यापित करने के लिए (प्रोवाइडर):\n- साइडबार में **Pickup codes** खोलें।\n- प्राप्तकर्ता का 6 अंकों का कोड लिखें और **Verify** दबाएँ।\n- रिजर्वेशन पूरा माना जाएगा और प्राप्तकर्ता को सूचना मिलेगी।`,
        `ಪಿಕಪ್ ಕೋಡ್ ಪರಿಶೀಲಿಸಲು (ಪೂರೈಕದಾರರು):\n- ಸೈಡ್‌ಬಾರ್‌ನಲ್ಲಿ **Pickup codes** ತೆರೆಯಿರಿ.\n- ಸ್ವೀಕರಿಸುವವರ 6 ಅಂಕಿಗಳ ಕೋಡ್ ನಮೂದಿಸಿ ಮತ್ತು **Verify** ಒತ್ತಿ.\n- ಮೀಸಲಾತಿ ಪೂರ್ಣಗೊಂಡಂತೆ ಗುರುತಿಸಲ್ಪಡುತ್ತದೆ.`,
      );
    case 'navigate':
      return pick(
        lang,
        `Live navigation:\n- After claiming, the **Navigate** screen opens automatically.\n- It shows your live GPS position, the provider pin and the driving route from OpenStreetMap.\n- Use **Recenter**, **Open in Google Maps** or **Open in OSM** for turn-by-turn directions.\n- Your position is shared with the provider every few seconds until pickup.`,
        `लाइव नेविगेशन:\n- क्लेम करने के बाद **Navigate** स्क्रीन अपने-आप खुलती है।\n- इसमें आपकी लाइव GPS स्थिति, प्रोवाइडर पिन और ड्राइविंग रूट दिखता है।\n- **Recenter**, **Open in Google Maps** या **Open in OSM** का उपयोग करें।\n- पिकअप तक आपकी स्थिति हर कुछ सेकंड में प्रोवाइडर को भेजी जाती है।`,
        `ಲೈವ್ ನ್ಯಾವಿಗೇಷನ್:\n- ಕ್ಲೈಮ್ ಮಾಡಿದ ನಂತರ **Navigate** ಪರದೆ ತಾನಾಗಿ ತೆರೆಯುತ್ತದೆ.\n- ನಿಮ್ಮ ಲೈವ್ GPS, ಪೂರೈಕದಾರರ ಪಿನ್ ಮತ್ತು ಡ್ರೈವಿಂಗ್ ಮಾರ್ಗ ಕಾಣಿಸುತ್ತದೆ.\n- **Recenter**, **Open in Google Maps** ಅಥವಾ **Open in OSM** ಬಳಸಿ.\n- ಪಿಕಪ್ ಆಗುವವರೆಗೆ ನಿಮ್ಮ ಸ್ಥಾನ ಪ್ರತಿ ಕೆಲವು ಸೆಕೆಂಡಿಗೆ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.`,
      );
    case 'track':
      return pick(
        lang,
        `Tracking a pickup (providers):\n- Open **Track pickup** from the notification or **My listings**.\n- The map shows the volunteer moving live, with distance and ETA.\n- A badge shows whether the volunteer is live or when they were last seen.\n- Tap **Mark collected** once the food is handed over.`,
        `पिकअप ट्रैक करना (प्रोवाइडर):\n- सूचना या **My listings** से **Track pickup** खोलें।\n- नक्शे पर स्वयंसेवक लाइव दिखता है, दूरी और ETA सहित।\n- बैज दिखाता है कि स्वयंसेवक लाइव है या कब अंतिम बार दिखा।\n- खाना देने पर **Mark collected** दबाएँ।`,
        `ಪಿಕಪ್ ಟ್ರ್ಯಾಕ್ ಮಾಡಲು (ಪೂರೈಕದಾರರು):\n- ಸೂಚನೆ ಅಥವಾ **My listings** ನಿಂದ **Track pickup** ತೆರೆಯಿರಿ.\n- ನಕ್ಷೆಯಲ್ಲಿ ಸ್ವಯಂಸೇವಕ ಲೈವ್ ಆಗಿ ಕಾಣಿಸುತ್ತಾನೆ, ದೂರ ಮತ್ತು ETA ಸಹಿತ.\n- ಆಹಾರ ನೀಡಿದಾಗ **Mark collected** ಒತ್ತಿ.`,
      );
    case 'need':
      return pick(
        lang,
        `To report someone who needs food:\n- Open **Report need** in the sidebar.\n- Add a photo (it is blurred and its metadata removed automatically) and the location.\n- Describe the situation and the number of people.\n- Submit — the AI sets the urgency (normal, priority or urgent) and nearby volunteers and NGOs are alerted.`,
        `जरूरतमंद की रिपोर्ट करने के लिए:\n- साइडबार में **Report need** खोलें।\n- फोटो जोड़ें (वह अपने-आप धुँधली हो जाती है और मेटाडेटा हट जाता है) और लोकेशन चुनें।\n- स्थिति और लोगों की संख्या बताएँ।\n- सबमिट करें — AI तात्कालिकता तय करता है और पास के स्वयंसेवकों व NGOs को सूचना मिलती है।`,
        `ಆಹಾರ ಬೇಕಾದವರ ವರದಿ ಮಾಡಲು:\n- ಸೈಡ್‌ಬಾರ್‌ನಲ್ಲಿ **Report need** ತೆರೆಯಿರಿ.\n- ಫೋಟೋ ಸೇರಿಸಿ (ಅದು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಮಸುಕಾಗುತ್ತದೆ ಮತ್ತು ಮೆಟಾಡೇಟಾ ತೆಗೆದುಹಾಕಲಾಗುತ್ತದೆ) ಮತ್ತು ಸ್ಥಳ ಆರಿಸಿ.\n- ಪರಿಸ್ಥಿತಿ ಮತ್ತು ಜನರ ಸಂಖ್ಯೆ ತಿಳಿಸಿ.\n- ಸಲ್ಲಿಸಿ — AI ತುರ್ತುತೆಯನ್ನು ನಿರ್ಧರಿಸುತ್ತದೆ ಮತ್ತು ಹತ್ತಿರದ ಸ್ವಯಂಸೇವಕರಿಗೆ ಸೂಚನೆ ಹೋಗುತ್ತದೆ.`,
      );
    case 'dispose':
      return pick(
        lang,
        `Disposal:\n- When a listing expires, a disposal plan is created automatically.\n- Open **Unclaimed & disposal** to see the method, reason, step-by-step instructions and due time.\n- Follow the steps and tap **Mark done** (you can add notes).\n- If it is not done in time it turns overdue and admins are alerted.`,
        `निपटान:\n- लिस्टिंग एक्सपायर होने पर निपटान योजना अपने-आप बनती है।\n- **Unclaimed & disposal** खोलकर विधि, कारण और निर्देश देखें।\n- चरण पूरे करके **Mark done** दबाएँ।\n- समय पर न होने पर यह ओवरड्यू हो जाता है और एडमिन को सूचना मिलती है।`,
        `ವಿಲೇವಾರಿ:\n- ಪಟ್ಟಿ ಮುಕ್ತಾಯವಾದಾಗ ವಿಲೇವಾರಿ ಯೋಜನೆ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ರಚನೆಯಾಗುತ್ತದೆ.\n- **Unclaimed & disposal** ತೆರೆದು ವಿಧಾನ, ಕಾರಣ ಮತ್ತು ಸೂಚನೆಗಳನ್ನು ನೋಡಿ.\n- ಹಂತಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ **Mark done** ಒತ್ತಿ.\n- ಸಮಯಕ್ಕೆ ಆಗದಿದ್ದರೆ ಓವರ್‌ಡ್ಯೂ ಆಗುತ್ತದೆ ಮತ್ತು ನಿರ್ವಾಹಕರಿಗೆ ಸೂಚನೆ ಹೋಗುತ್ತದೆ.`,
      );
    case 'stats':
      return pick(
        lang,
        `Statistics:\n- Open **Statistics** in the sidebar.\n- Choose a month and a range of 3, 6 or 12 months.\n- Tap a bar in the monthly chart to open that month.\n- Use **Export CSV** to download the monthly summary.`,
        `आंकड़े:\n- साइडबार में **Statistics** खोलें।\n- महीना और 3, 6 या 12 महीनों की अवधि चुनें।\n- मासिक चार्ट में किसी बार पर टैप करके वह महीना खोलें।\n- मासिक सारांश डाउनलोड करने के लिए **Export CSV** दबाएँ।`,
        `ಅಂಕಿಅಂಶ:\n- ಸೈಡ್‌ಬಾರ್‌ನಲ್ಲಿ **Statistics** ತೆರೆಯಿರಿ.\n- ತಿಂಗಳು ಮತ್ತು 3, 6 ಅಥವಾ 12 ತಿಂಗಳ ವ್ಯಾಪ್ತಿ ಆರಿಸಿ.\n- ಮಾಸಿಕ ಚಾರ್ಟ್‌ನ ಪಟ್ಟಿಯನ್ನು ಒತ್ತಿ ಆ ತಿಂಗಳನ್ನು ತೆರೆಯಿರಿ.\n- ಸಾರಾಂಶ ಡೌನ್‌ಲೋಡ್ ಮಾಡಲು **Export CSV** ಒತ್ತಿ.`,
      );
    case 'language':
      return pick(
        lang,
        'Use the language selector in the top bar to switch between English, हिन्दी and ಕನ್ನಡ.',
        'ऊपर की पट्टी में भाषा चयन से English, हिन्दी और ಕನ್ನಡ के बीच बदलें।',
        'ಮೇಲಿನ ಪಟ್ಟಿಯಲ್ಲಿನ ಭಾಷಾ ಆಯ್ಕೆಯಿಂದ English, हिन्दी ಮತ್ತು ಕನ್ನಡ ನಡುವೆ ಬದಲಾಯಿಸಿ.',
      );
    case 'partner':
      return pick(
        lang,
        'Open **Community** to see animal-feeding tasks and NGO partnerships. NGOs can register a partnership from the same page; admins verify it.',
        '**Community** खोलकर पशु-आहार कार्य और NGO साझेदारी देखें। NGOs वहीं साझेदारी दर्ज कर सकते हैं; एडमिन सत्यापित करते हैं।',
        '**Community** ತೆರೆದು ಪ್ರಾಣಿ-ಆಹಾರ ಕಾರ್ಯಗಳು ಮತ್ತು NGO ಪಾಲುದಾರಿಕೆ ನೋಡಿ. NGOs ಅಲ್ಲಿಯೇ ಪಾಲುದಾರಿಕೆ ನೋಂದಾಯಿಸಬಹುದು.',
      );
    case 'profile':
      return pick(
        lang,
        'Open **Profile** to update your name, phone, address and map location. Saving a location lets the app show distances and send nearby alerts.',
        'नाम, फोन, पता और लोकेशन अपडेट करने के लिए **Profile** खोलें। लोकेशन सेव करने से दूरी और पास की सूचनाएँ मिलती हैं।',
        'ಹೆಸರು, ಫೋನ್, ವಿಳಾಸ ಮತ್ತು ಸ್ಥಳ ನವೀಕರಿಸಲು **Profile** ತೆರೆಯಿರಿ. ಸ್ಥಳ ಉಳಿಸಿದರೆ ದೂರ ಮತ್ತು ಹತ್ತಿರದ ಸೂಚನೆಗಳು ಸಿಗುತ್ತವೆ.',
      );
    case 'find':
      return pick(
        lang,
        'Open **Food** to browse surplus food in grid or map view. Filter by category, diet and distance, then claim or reserve.',
        'सरप्लस खाना देखने के लिए **Food** खोलें (ग्रिड या मैप व्यू)। श्रेणी, आहार और दूरी से फ़िल्टर करें, फिर क्लेम या रिजर्व करें।',
        'ಹೆಚ್ಚುವರಿ ಆಹಾರ ನೋಡಲು **Food** ತೆರೆಯಿರಿ (ಗ್ರಿಡ್ ಅಥವಾ ನಕ್ಷೆ). ವರ್ಗ, ಆಹಾರ ಮತ್ತು ದೂರದಿಂದ ಫಿಲ್ಟರ್ ಮಾಡಿ, ನಂತರ ಕ್ಲೈಮ್ ಅಥವಾ ಮೀಸಲಾತಿ ಮಾಡಿ.',
      );
    default:
      return pick(
        lang,
        'I can explain how to **claim**, **reserve**, **post food**, **verify a pickup code**, **navigate**, **report a need** or **dispose** of unclaimed food. Just ask, for example: "How do I claim food?"',
        'मैं **क्लेम**, **रिजर्व**, **खाना पोस्ट**, **पिकअप कोड सत्यापन**, **नेविगेशन**, **जरूरत रिपोर्ट** या **निपटान** समझा सकता हूँ। पूछें: "खाना कैसे क्लेम करें?"',
        'ನಾನು **ಕ್ಲೈಮ್**, **ಮೀಸಲಾತಿ**, **ಆಹಾರ ಪೋಸ್ಟ್**, **ಕೋಡ್ ಪರಿಶೀಲನೆ**, **ನ್ಯಾವಿಗೇಷನ್**, **ಅಗತ್ಯ ವರದಿ** ಅಥವಾ **ವಿಲೇವಾರಿ** ವಿವರಿಸಬಲ್ಲೆ. ಕೇಳಿ: "ಆಹಾರ ಕ್ಲೈಮ್ ಮಾಡುವುದು ಹೇಗೆ?"',
      );
  }
}

const HELP = (ctx, lang) =>
  pick(
    lang,
    `I can answer questions using live data from the platform:\n- **Food near me** — what is available right now, with distance\n- **My tasks / reservations / listings**\n- **This month's statistics**\n- **What happens if nobody claims a listing**\n- **How-to** questions about claiming, reserving, posting, pickup codes, navigation and disposal`,
    `मैं प्लेटफ़ॉर्म के लाइव डेटा से सवालों के जवाब दे सकता हूँ:\n- **मेरे पास खाना** — अभी क्या उपलब्ध है, दूरी सहित\n- **मेरे काम / रिजर्वेशन / लिस्टिंग**\n- **इस महीने के आंकड़े**\n- **कोई क्लेम न करे तो क्या होगा**\n- **कैसे करें** — क्लेम, रिजर्व, पोस्ट, पिकअप कोड, नेविगेशन और निपटान`,
    `ಪ್ಲಾಟ್‌ಫಾರ್ಮ್‌ನ ಲೈವ್ ಡೇಟಾ ಬಳಸಿ ನಾನು ಪ್ರಶ್ನೆಗಳಿಗೆ ಉತ್ತರಿಸಬಲ್ಲೆ:\n- **ನನ್ನ ಹತ್ತಿರ ಆಹಾರ** — ಈಗ ಲಭ್ಯವಿರುವುದು, ದೂರದೊಂದಿಗೆ\n- **ನನ್ನ ಕೆಲಸ / ಮೀಸಲಾತಿ / ಪಟ್ಟಿಗಳು**\n- **ಈ ತಿಂಗಳ ಅಂಕಿಅಂಶ**\n- **ಯಾರೂ ಕ್ಲೈಮ್ ಮಾಡದಿದ್ದರೆ ಏನಾಗುತ್ತದೆ**\n- **ಹೇಗೆ** — ಕ್ಲೈಮ್, ಮೀಸಲಾತಿ, ಪೋಸ್ಟ್, ಕೋಡ್, ನ್ಯಾವಿಗೇಷನ್ ಮತ್ತು ವಿಲೇವಾರಿ`,
  );

/**
 * @param {object} params
 * @param {string} params.message   the user's question
 * @param {'en'|'hi'|'kn'} params.language
 * @param {object} params.context   result of buildAssistantContext()
 * @returns {string} plain text with **bold** and "- " bullets only
 */
export function offlineReply({ message, language = 'en', context }) {
  const lang = ['en', 'hi', 'kn'].includes(language) ? language : 'en';
  const ctx = context;
  const intent = detectIntent(message);
  const name = ctx?.user?.name?.split(' ')[0] || '';

  switch (intent) {
    case 'safety':
      return pick(
        lang,
        `I can't help with giving expired or spoiled food to people — that is unsafe.\n- Once a listing passes its safe-to-eat time it is locked as **EXPIRED**.\n- Expired food can never be claimed or reserved.\n- The platform routes it to animal feed, biogas or compost instead.\nPlease never serve food that is past its safe-to-eat window.`,
        `मैं एक्सपायर्ड या खराब खाना लोगों को देने में मदद नहीं कर सकता — यह असुरक्षित है।\n- सुरक्षित समय बीतते ही लिस्टिंग **EXPIRED** होकर लॉक हो जाती है।\n- एक्सपायर्ड खाना कभी क्लेम या रिजर्व नहीं हो सकता।\n- प्लेटफ़ॉर्म उसे पशु-आहार, बायोगैस या खाद में भेजता है।\nकृपया सुरक्षित समय के बाद खाना कभी न परोसें।`,
        `ಮುಕ್ತಾಯವಾದ ಅಥವಾ ಕೆಟ್ಟ ಆಹಾರವನ್ನು ಜನರಿಗೆ ನೀಡಲು ನಾನು ಸಹಾಯ ಮಾಡಲಾರೆ — ಅದು ಅಸುರಕ್ಷಿತ.\n- ಸುರಕ್ಷಿತ ಸಮಯ ಮುಗಿದ ತಕ್ಷಣ ಪಟ್ಟಿ **EXPIRED** ಆಗಿ ಲಾಕ್ ಆಗುತ್ತದೆ.\n- ಮುಕ್ತಾಯವಾದ ಆಹಾರವನ್ನು ಎಂದಿಗೂ ಕ್ಲೈಮ್ ಅಥವಾ ಮೀಸಲಾತಿ ಮಾಡಲಾಗುವುದಿಲ್ಲ.\n- ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಅದನ್ನು ಪ್ರಾಣಿ ಆಹಾರ, ಬಯೋಗ್ಯಾಸ್ ಅಥವಾ ಗೊಬ್ಬರಕ್ಕೆ ಕಳುಹಿಸುತ್ತದೆ.\nದಯವಿಟ್ಟು ಸುರಕ್ಷಿತ ಸಮಯದ ನಂತರ ಆಹಾರ ನೀಡಬೇಡಿ.`,
      );

    case 'unclaimed':
      return pick(
        lang,
        `If nobody claims a listing, the platform handles it automatically:\n- At **50%** of the safe-to-eat window the alert radius widens to ${ctx.escalationRadiusKm} km and NGOs and volunteers are notified.\n- **${ctx.lastCallMinutes} minutes** before expiry a "Last call" goes to every NGO and volunteer.\n- At the deadline the listing is locked as **EXPIRED** — it can never be claimed or reserved.\n- A disposal plan is created immediately using the food-recovery hierarchy: animal feed → biogas → compost → recycle packaging → landfill only as a last resort.\n- Animal-feed plans create a volunteer task; you get reminders, and admins are alerted if it becomes overdue.\nOpen **Unclaimed & disposal** to see the plans and mark them done.`,
        `यदि कोई लिस्टिंग क्लेम न करे, तो प्लेटफ़ॉर्म अपने-आप संभालता है:\n- सुरक्षित अवधि के **50%** पर अलर्ट दायरा ${ctx.escalationRadiusKm} किमी तक बढ़ जाता है और NGOs व स्वयंसेवकों को सूचना मिलती है।\n- एक्सपायरी से **${ctx.lastCallMinutes} मिनट** पहले सभी NGOs और स्वयंसेवकों को "Last call" जाता है।\n- समय सीमा पर लिस्टिंग **EXPIRED** होकर लॉक हो जाती है — उसे कभी क्लेम या रिजर्व नहीं किया जा सकता।\n- तुरंत निपटान योजना बनती है: पशु-आहार → बायोगैस → खाद → पैकेजिंग रीसायकल → लैंडफिल (केवल अंतिम विकल्प)।\n- पशु-आहार योजना पर स्वयंसेवक कार्य बनता है; रिमाइंडर मिलते हैं और देरी पर एडमिन को सूचना जाती है।\n**Unclaimed & disposal** खोलकर योजनाएँ देखें और पूरा होने पर मार्क करें।`,
        `ಯಾರೂ ಪಟ್ಟಿಯನ್ನು ಕ್ಲೈಮ್ ಮಾಡದಿದ್ದರೆ ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ನಿರ್ವಹಿಸುತ್ತದೆ:\n- ಸುರಕ್ಷಿತ ಅವಧಿಯ **50%** ದಲ್ಲಿ ಅಲರ್ಟ್ ವ್ಯಾಪ್ತಿ ${ctx.escalationRadiusKm} ಕಿ.ಮೀ ವರೆಗೆ ವಿಸ್ತಾರವಾಗುತ್ತದೆ ಮತ್ತು NGOs ಹಾಗೂ ಸ್ವಯಂಸೇವಕರಿಗೆ ಸೂಚನೆ ಹೋಗುತ್ತದೆ.\n- ಮುಕ್ತಾಯಕ್ಕೆ **${ctx.lastCallMinutes} ನಿಮಿಷ** ಮೊದಲು ಎಲ್ಲಾ NGOs ಮತ್ತು ಸ್ವಯಂಸೇವಕರಿಗೆ "Last call" ಹೋಗುತ್ತದೆ.\n- ಗಡುವಿನಲ್ಲಿ ಪಟ್ಟಿ **EXPIRED** ಆಗಿ ಲಾಕ್ ಆಗುತ್ತದೆ — ಮತ್ತೆ ಕ್ಲೈಮ್ ಅಥವಾ ಮೀಸಲಾತಿ ಮಾಡಲಾಗುವುದಿಲ್ಲ.\n- ತಕ್ಷಣ ವಿಲೇವಾರಿ ಯೋಜನೆ ರಚನೆಯಾಗುತ್ತದೆ: ಪ್ರಾಣಿ ಆಹಾರ → ಬಯೋಗ್ಯಾಸ್ → ಗೊಬ್ಬರ → ಪ್ಯಾಕೇಜಿಂಗ್ ಮರುಬಳಕೆ → ಲ್ಯಾಂಡ್‌ಫಿಲ್ (ಕೊನೆಯ ಆಯ್ಕೆ ಮಾತ್ರ).\n- ಪ್ರಾಣಿ ಆಹಾರ ಯೋಜನೆಗೆ ಸ್ವಯಂಸೇವಕ ಕಾರ್ಯ ರಚನೆಯಾಗುತ್ತದೆ; ನೆನಪೋಲೆ ಬರುತ್ತದೆ ಮತ್ತು ವಿಳಂಬವಾದರೆ ನಿರ್ವಾಹಕರಿಗೆ ಸೂಚನೆ ಹೋಗುತ್ತದೆ.\n**Unclaimed & disposal** ತೆರೆದು ಯೋಜನೆ ನೋಡಿ ಮತ್ತು ಪೂರ್ಣಗೊಂಡಾಗ ಗುರುತಿಸಿ.`,
      );

    case 'howto':
      return howTo(detectTopic(message), ctx, lang);

    case 'nearby': {
      if (!ctx.user.hasLocation) {
        return pick(
          lang,
          'I cannot see your location yet. Open **Profile** and save your location (or allow location access on the **Food** page) and I will list the food available near you with distances.',
          'मुझे अभी आपकी लोकेशन नहीं दिख रही। **Profile** खोलकर लोकेशन सेव करें (या **Food** पेज पर लोकेशन की अनुमति दें), फिर मैं पास का खाना दूरी सहित बताऊँगा।',
          'ನಿಮ್ಮ ಸ್ಥಳ ನನಗೆ ಇನ್ನೂ ಕಾಣಿಸುತ್ತಿಲ್ಲ. **Profile** ತೆರೆದು ಸ್ಥಳ ಉಳಿಸಿ (ಅಥವಾ **Food** ಪುಟದಲ್ಲಿ ಸ್ಥಳದ ಅನುಮತಿ ನೀಡಿ), ನಂತರ ಹತ್ತಿರದ ಆಹಾರವನ್ನು ದೂರದೊಂದಿಗೆ ತಿಳಿಸುತ್ತೇನೆ.',
        );
      }
      if (!ctx.nearbyFood.length) {
        return pick(
          lang,
          `There is no surplus food available within ${ctx.escalationRadiusKm} km right now. New listings are posted throughout the day — check the **Food** page again soon.`,
          `अभी ${ctx.escalationRadiusKm} किमी के भीतर कोई सरप्लस खाना उपलब्ध नहीं है। दिन भर नई लिस्टिंग आती रहती हैं — जल्द ही **Food** पेज फिर देखें।`,
          `ಈಗ ${ctx.escalationRadiusKm} ಕಿ.ಮೀ ಒಳಗೆ ಯಾವುದೇ ಹೆಚ್ಚುವರಿ ಆಹಾರ ಲಭ್ಯವಿಲ್ಲ. ದಿನವಿಡೀ ಹೊಸ ಪಟ್ಟಿಗಳು ಬರುತ್ತವೆ — ಶೀಘ್ರದಲ್ಲೇ **Food** ಪುಟ ಮತ್ತೆ ನೋಡಿ.`,
        );
      }
      const lines = ctx.nearbyFood.map((f) => foodLine(f, lang)).join('\n');
      const count = ctx.nearbyFood.length;
      return pick(
        lang,
        `There ${count === 1 ? 'is' : 'are'} **${count}** listing${count === 1 ? '' : 's'} available near you right now:\n${lines}\nOpen **Food** to claim or reserve. Items marked LAST CALL expire within an hour.`,
        `अभी आपके पास **${count}** लिस्टिंग उपलब्ध हैं:\n${lines}\nक्लेम या रिजर्व करने के लिए **Food** खोलें। LAST CALL वाली लिस्टिंग एक घंटे में एक्सपायर हो जाएँगी।`,
        `ಈಗ ನಿಮ್ಮ ಹತ್ತಿರ **${count}** ಪಟ್ಟಿಗಳು ಲಭ್ಯವಿವೆ:\n${lines}\nಕ್ಲೈಮ್ ಅಥವಾ ಮೀಸಲಾತಿ ಮಾಡಲು **Food** ತೆರೆಯಿರಿ. LAST CALL ಎಂದು ಗುರುತಿಸಿದವು ಒಂದು ಗಂಟೆಯಲ್ಲಿ ಮುಕ್ತಾಯವಾಗುತ್ತವೆ.`,
      );
    }

    case 'tasks': {
      const active = ctx.myClaims.filter((c) => c.status === 'claimed');
      const tasks = ctx.myTasks;
      if (!active.length && !tasks.length) {
        return pick(
          lang,
          'You have no active pickups or tasks right now. Open **Food** to claim surplus food near you, or **Needs board** to help someone who needs food.',
          'अभी आपका कोई सक्रिय पिकअप या कार्य नहीं है। पास का खाना क्लेम करने के लिए **Food** खोलें, या जरूरतमंद की मदद के लिए **Needs board** देखें।',
          'ಈಗ ನಿಮಗೆ ಯಾವುದೇ ಸಕ್ರಿಯ ಪಿಕಪ್ ಅಥವಾ ಕಾರ್ಯವಿಲ್ಲ. ಹತ್ತಿರದ ಆಹಾರ ಕ್ಲೈಮ್ ಮಾಡಲು **Food** ತೆರೆಯಿರಿ ಅಥವಾ ಸಹಾಯ ಮಾಡಲು **Needs board** ನೋಡಿ.',
        );
      }
      const out = [];
      if (active.length) {
        out.push(
          pick(lang, `You have **${active.length}** active pickup(s):`, `आपके **${active.length}** सक्रिय पिकअप हैं:`, `ನಿಮಗೆ **${active.length}** ಸಕ್ರಿಯ ಪಿಕಪ್ ಇವೆ:`),
        );
        for (const c of active) {
          out.push(
            `- **${c.title}** — ${c.quantityKg} kg, ${c.provider}${c.area ? ` (${c.area})` : ''}${c.claimMinutesLeft != null ? `, ${pick(lang, 'deadline in', 'समय सीमा', 'ಗಡುವು')} ${duration(c.claimMinutesLeft, lang)}` : ''}`,
          );
        }
        out.push(pick(lang, 'Open **Navigate** for the live route.', 'लाइव रूट के लिए **Navigate** खोलें।', 'ಲೈವ್ ಮಾರ್ಗಕ್ಕಾಗಿ **Navigate** ತೆರೆಯಿರಿ.'));
      }
      if (tasks.length) {
        out.push(pick(lang, `Animal-feeding tasks assigned to you: **${tasks.length}**`, `आपको सौंपे गए पशु-आहार कार्य: **${tasks.length}**`, `ನಿಮಗೆ ನಿಯೋಜಿಸಿದ ಪ್ರಾಣಿ-ಆಹಾರ ಕಾರ್ಯಗಳು: **${tasks.length}**`));
        for (const t of tasks) out.push(`- **${t.title}** — ${t.estimatedKg} kg${t.area ? `, ${t.area}` : ''}`);
        out.push(pick(lang, 'Open **Community** to complete them.', 'पूरा करने के लिए **Community** खोलें।', 'ಪೂರ್ಣಗೊಳಿಸಲು **Community** ತೆರೆಯಿರಿ.'));
      }
      return out.join('\n');
    }

    case 'reservations': {
      const active = ctx.myReservations.filter((r) => r.status === 'active');
      if (!active.length) {
        return pick(
          lang,
          'You have no active reservations. Open **Food** and tap **Reserve portions** to get a 6-digit pickup code.',
          'आपका कोई सक्रिय रिजर्वेशन नहीं है। 6 अंकों का पिकअप कोड पाने के लिए **Food** खोलकर **Reserve portions** दबाएँ।',
          'ನಿಮಗೆ ಸಕ್ರಿಯ ಮೀಸಲಾತಿ ಇಲ್ಲ. 6 ಅಂಕಿಗಳ ಪಿಕಪ್ ಕೋಡ್ ಪಡೆಯಲು **Food** ತೆರೆದು **Reserve portions** ಒತ್ತಿ.',
        );
      }
      const lines = active
        .map(
          (r) =>
            `- **${r.code}** — ${r.listingTitle} (${r.portions} ${pick(lang, 'portions', 'पोर्शन', 'ಪೋರ್ಷನ್')}), ${duration(r.minutesLeft, lang)} ${pick(lang, 'left', 'बाकी', 'ಉಳಿದಿದೆ')}${r.provider ? ` · ${r.provider}` : ''}`,
        )
        .join('\n');
      return pick(
        lang,
        `Your active reservation(s):\n${lines}\nShow the code at the counter before it expires. Open **Reservations** for directions or to cancel.`,
        `आपके सक्रिय रिजर्वेशन:\n${lines}\nसमय समाप्त होने से पहले काउंटर पर कोड दिखाएँ। दिशा या रद्द करने के लिए **Reservations** खोलें।`,
        `ನಿಮ್ಮ ಸಕ್ರಿಯ ಮೀಸಲಾತಿಗಳು:\n${lines}\nಗಡುವಿನೊಳಗೆ ಕೌಂಟರ್‌ನಲ್ಲಿ ಕೋಡ್ ತೋರಿಸಿ. ದಾರಿ ಅಥವಾ ರದ್ದು ಮಾಡಲು **Reservations** ತೆರೆಯಿರಿ.`,
      );
    }

    case 'mylistings': {
      if (!ctx.myListings.length) {
        return pick(
          lang,
          'You have not posted any listings yet. Open **Post food** to publish surplus food.',
          'आपने अभी कोई लिस्टिंग पोस्ट नहीं की है। सरप्लस खाना पोस्ट करने के लिए **Post food** खोलें।',
          'ನೀವು ಇನ್ನೂ ಯಾವುದೇ ಪಟ್ಟಿ ಪೋಸ್ಟ್ ಮಾಡಿಲ್ಲ. ಹೆಚ್ಚುವರಿ ಆಹಾರ ಪ್ರಕಟಿಸಲು **Post food** ತೆರೆಯಿರಿ.',
        );
      }
      const lines = ctx.myListings
        .map((l) => {
          const status = l.status;
          const extra =
            status === 'available'
              ? `, ${l.reservedServings}/${l.servings} ${pick(lang, 'reserved', 'आरक्षित', 'ಕಾಯ್ದಿರಿಸಲಾಗಿದೆ')}, ${duration(l.minutesLeft, lang)} ${pick(lang, 'left', 'बाकी', 'ಉಳಿದಿದೆ')}`
              : status === 'claimed'
                ? `, ${pick(lang, 'claimed by', 'क्लेम किया', 'ಕ್ಲೈಮ್ ಮಾಡಿದವರು')} ${l.claimedBy || '—'}`
                : '';
          return `- **${l.title}** — ${status}, ${l.quantityKg} kg${extra}`;
        })
        .join('\n');
      return pick(
        lang,
        `Your latest listings:\n${lines}\nOpen **My listings** to edit, or **Pickup codes** to verify a recipient's code.`,
        `आपकी हाल की लिस्टिंग:\n${lines}\nसंपादन के लिए **My listings** खोलें, या कोड सत्यापन के लिए **Pickup codes**।`,
        `ನಿಮ್ಮ ಇತ್ತೀಚಿನ ಪಟ್ಟಿಗಳು:\n${lines}\nಸಂಪಾದಿಸಲು **My listings**, ಕೋಡ್ ಪರಿಶೀಲಿಸಲು **Pickup codes** ತೆರೆಯಿರಿ.`,
      );
    }

    case 'stats': {
      const m = ctx.monthly;
      return pick(
        lang,
        `This month (${ctx.month}) on Food Surplus Network:\n- **Posted:** ${m.foodPosted} listings\n- **Collected:** ${m.collected} (rescue rate ${m.rescueRate}%)\n- **Expired:** ${m.expired}\n- **Food rescued:** ${m.kgRescued} kg ≈ ${m.meals} meals\n- **CO2e avoided:** ${m.co2eAvoided} kg\n- **Needs reported / closed:** ${m.needsReported} / ${m.needsClosed}\nOpen **Statistics** for charts, the map and CSV export.`,
        `इस महीने (${ctx.month}) Food Surplus Network पर:\n- **पोस्ट किए:** ${m.foodPosted} लिस्टिंग\n- **कलेक्ट किए:** ${m.collected} (रेस्क्यू दर ${m.rescueRate}%)\n- **एक्सपायर्ड:** ${m.expired}\n- **बचाया गया खाना:** ${m.kgRescued} किग्रा ≈ ${m.meals} भोजन\n- **CO2e बचत:** ${m.co2eAvoided} किग्रा\n- **जरूरतें रिपोर्ट / बंद:** ${m.needsReported} / ${m.needsClosed}\nचार्ट, मैप और CSV के लिए **Statistics** खोलें।`,
        `ಈ ತಿಂಗಳು (${ctx.month}) Food Surplus Network ನಲ್ಲಿ:\n- **ಪೋಸ್ಟ್ ಮಾಡಿದವು:** ${m.foodPosted} ಪಟ್ಟಿಗಳು\n- **ಸಂಗ್ರಹಿಸಿದವು:** ${m.collected} (ರಕ್ಷಣಾ ದರ ${m.rescueRate}%)\n- **ಮುಕ್ತಾಯ:** ${m.expired}\n- **ಉಳಿಸಿದ ಆಹಾರ:** ${m.kgRescued} ಕೆ.ಜಿ ≈ ${m.meals} ಊಟ\n- **CO2e ಉಳಿತಾಯ:** ${m.co2eAvoided} ಕೆ.ಜಿ\n- **ಅಗತ್ಯ ವರದಿ / ಮುಚ್ಚಿದವು:** ${m.needsReported} / ${m.needsClosed}\nಚಾರ್ಟ್, ನಕ್ಷೆ ಮತ್ತು CSV ಗಾಗಿ **Statistics** ತೆರೆಯಿರಿ.`,
      );
    }

    case 'needs': {
      if (!ctx.openNeeds.length) {
        return pick(
          lang,
          'There are no open need reports right now. If you see someone who needs food, open **Report need** and submit a photo and location.',
          'अभी कोई खुली जरूरत रिपोर्ट नहीं है। यदि आप किसी जरूरतमंद को देखें, तो **Report need** खोलकर फोटो और लोकेशन भेजें।',
          'ಈಗ ಯಾವುದೇ ಮುಕ್ತ ಅಗತ್ಯ ವರದಿ ಇಲ್ಲ. ಯಾರಿಗಾದರೂ ಆಹಾರ ಬೇಕಿದ್ದರೆ **Report need** ತೆರೆದು ಫೋಟೋ ಮತ್ತು ಸ್ಥಳ ಕಳುಹಿಸಿ.',
        );
      }
      const lines = ctx.openNeeds
        .map(
          (n) =>
            `- **${n.title}** — ${n.urgency}, ${n.peopleCount} ${pick(lang, 'people', 'लोग', 'ಜನರು')}${n.area ? `, ${n.area}` : ''}${distance(n.distanceKm, lang)}`,
        )
        .join('\n');
      return pick(
        lang,
        `Open need reports right now:\n${lines}\nOpen **Needs board** to accept one, or **Report need** to report someone who needs food.`,
        `अभी खुली जरूरत रिपोर्ट:\n${lines}\nस्वीकार करने के लिए **Needs board** खोलें, या नई रिपोर्ट के लिए **Report need**।`,
        `ಈಗ ಮುಕ್ತ ಅಗತ್ಯ ವರದಿಗಳು:\n${lines}\nಸ್ವೀಕರಿಸಲು **Needs board** ತೆರೆಯಿರಿ, ಹೊಸ ವರದಿಗೆ **Report need**.`,
      );
    }

    case 'leaderboard': {
      if (!ctx.leaderboard.length) {
        return pick(
          lang,
          'The leaderboard is empty so far. Reputation points are earned by collecting food, delivering need reports and completing animal-feeding tasks.',
          'लीडरबोर्ड अभी खाली है। खाना कलेक्ट करने, जरूरत रिपोर्ट पूरी करने और पशु-आहार कार्य से अंक मिलते हैं।',
          'ಲೀಡರ್‌ಬೋರ್ಡ್ ಇನ್ನೂ ಖಾಲಿಯಾಗಿದೆ. ಆಹಾರ ಸಂಗ್ರಹಿಸುವುದು, ಅಗತ್ಯ ವರದಿ ಪೂರ್ಣಗೊಳಿಸುವುದು ಮತ್ತು ಪ್ರಾಣಿ-ಆಹಾರ ಕಾರ್ಯದಿಂದ ಅಂಕಗಳು ಸಿಗುತ್ತವೆ.',
        );
      }
      const lines = ctx.leaderboard
        .map((u) => `- #${u.rank} **${u.name}** (${u.role}) — ${u.reputation} ${pick(lang, 'points', 'अंक', 'ಅಂಕಗಳು')}`)
        .join('\n');
      return pick(
        lang,
        `Top rescuers:\n${lines}\nOpen **Leaderboard** for the full ranking.`,
        `शीर्ष रेस्क्यूअर्स:\n${lines}\nपूरी रैंकिंग के लिए **Leaderboard** खोलें।`,
        `ಅಗ್ರ ರಕ್ಷಕರು:\n${lines}\nಪೂರ್ಣ ಶ್ರೇಯಾಂಕಕ್ಕಾಗಿ **Leaderboard** ತೆರೆಯಿರಿ.`,
      );
    }

    case 'help':
      return HELP(ctx, lang);

    case 'greeting':
      return pick(
        lang,
        `Namaste${name ? ` ${name}` : ''}! I am Annapurna, your food-rescue assistant.\n${HELP(ctx, lang)}`,
        `नमस्ते${name ? ` ${name}` : ''}! मैं अन्नपूर्णा हूँ, आपकी फूड-रेस्क्यू सहायक।\n${HELP(ctx, lang)}`,
        `ನಮಸ್ಕಾರ${name ? ` ${name}` : ''}! ನಾನು ಅನ್ನಪೂರ್ಣ, ನಿಮ್ಮ ಆಹಾರ-ರಕ್ಷಣಾ ಸಹಾಯಕಿ.\n${HELP(ctx, lang)}`,
      );

    case 'thanks':
      return pick(
        lang,
        'You are welcome! Together we can make sure no good food goes to waste. Ask me anything else whenever you need.',
        'आपका स्वागत है! आइए मिलकर सुनिश्चित करें कि अच्छा खाना बर्बाद न हो। कुछ और पूछना हो तो बताएँ।',
        'ಸ್ವಾಗತ! ಒಳ್ಳೆಯ ಆಹಾರ ವ್ಯರ್ಥವಾಗದಂತೆ ಒಟ್ಟಿಗೆ ಮಾಡೋಣ. ಇನ್ನೇನಾದರೂ ಕೇಳಬೇಕಿದ್ದರೆ ಹೇಳಿ.',
      );

    default:
      return pick(
        lang,
        `I am not sure about that one. I am running in offline mode, so I answer from live platform data.\n${HELP(ctx, lang)}`,
        `मुझे इस बारे में निश्चित नहीं है। मैं ऑफ़लाइन मोड में चल रही हूँ और लाइव डेटा से जवाब देती हूँ।\n${HELP(ctx, lang)}`,
        `ಇದರ ಬಗ್ಗೆ ನನಗೆ ಖಚಿತವಿಲ್ಲ. ನಾನು ಆಫ್‌ಲೈನ್ ಮೋಡ್‌ನಲ್ಲಿ ಲೈವ್ ಡೇಟಾದಿಂದ ಉತ್ತರಿಸುತ್ತೇನೆ.\n${HELP(ctx, lang)}`,
      );
  }
}
