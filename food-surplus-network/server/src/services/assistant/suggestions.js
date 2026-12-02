/** Suggestion chips shown in the chat panel, per role and language. */
const SUGGESTIONS = {
  citizen: {
    en: ['Food near me', 'How do I report a need?', "This month's impact", 'What happens if nobody claims?'],
    hi: ['मेरे पास खाना', 'जरूरत की रिपोर्ट कैसे करें?', 'इस महीने का प्रभाव', 'कोई क्लेम न करे तो क्या होगा?'],
    kn: ['ನನ್ನ ಹತ್ತಿರ ಆಹಾರ', 'ಅಗತ್ಯದ ವರದಿ ಮಾಡುವುದು ಹೇಗೆ?', 'ಈ ತಿಂಗಳ ಪರಿಣಾಮ', 'ಯಾರೂ ಕ್ಲೈಮ್ ಮಾಡದಿದ್ದರೆ ಏನಾಗುತ್ತದೆ?'],
  },
  provider: {
    en: ['Food near me', 'My listings', 'What happens if nobody claims?', "This month's impact", 'How do I verify a pickup code?'],
    hi: ['मेरे पास खाना', 'मेरी लिस्टिंग', 'कोई क्लेम न करे तो क्या होगा?', 'इस महीने का प्रभाव', 'पिकअप कोड कैसे सत्यापित करें?'],
    kn: ['ನನ್ನ ಹತ್ತಿರ ಆಹಾರ', 'ನನ್ನ ಪಟ್ಟಿಗಳು', 'ಯಾರೂ ಕ್ಲೈಮ್ ಮಾಡದಿದ್ದರೆ ಏನಾಗುತ್ತದೆ?', 'ಈ ತಿಂಗಳ ಪರಿಣಾಮ', 'ಪಿಕಪ್ ಕೋಡ್ ಪರಿಶೀಲಿಸುವುದು ಹೇಗೆ?'],
  },
  recipient: {
    en: ['Food near me', 'My reservations', 'How do I use my pickup code?', 'What happens if nobody claims?'],
    hi: ['मेरे पास खाना', 'मेरे रिजर्वेशन', 'पिकअप कोड कैसे इस्तेमाल करें?', 'कोई क्लेम न करे तो क्या होगा?'],
    kn: ['ನನ್ನ ಹತ್ತಿರ ಆಹಾರ', 'ನನ್ನ ಮೀಸಲಾತಿಗಳು', 'ಪಿಕಪ್ ಕೋಡ್ ಬಳಸುವುದು ಹೇಗೆ?', 'ಯಾರೂ ಕ್ಲೈಮ್ ಮಾಡದಿದ್ದರೆ ಏನಾಗುತ್ತದೆ?'],
  },
  volunteer: {
    en: ['Food near me', 'My tasks', 'How do I claim food?', 'What happens if nobody claims?', 'Open need reports'],
    hi: ['मेरे पास खाना', 'मेरे काम', 'खाना कैसे क्लेम करें?', 'कोई क्लेम न करे तो क्या होगा?', 'खुली जरूरत रिपोर्ट'],
    kn: ['ನನ್ನ ಹತ್ತಿರ ಆಹಾರ', 'ನನ್ನ ಕೆಲಸಗಳು', 'ಆಹಾರ ಕ್ಲೈಮ್ ಮಾಡುವುದು ಹೇಗೆ?', 'ಯಾರೂ ಕ್ಲೈಮ್ ಮಾಡದಿದ್ದರೆ ಏನಾಗುತ್ತದೆ?', 'ಮುಕ್ತ ಅಗತ್ಯ ವರದಿಗಳು'],
  },
  ngo: {
    en: ['Food near me', 'My tasks', 'How do I claim food?', 'What happens if nobody claims?', 'Open need reports', 'Leaderboard'],
    hi: ['मेरे पास खाना', 'मेरे काम', 'खाना कैसे क्लेम करें?', 'कोई क्लेम न करे तो क्या होगा?', 'खुली जरूरत रिपोर्ट', 'लीडरबोर्ड'],
    kn: ['ನನ್ನ ಹತ್ತಿರ ಆಹಾರ', 'ನನ್ನ ಕೆಲಸಗಳು', 'ಆಹಾರ ಕ್ಲೈಮ್ ಮಾಡುವುದು ಹೇಗೆ?', 'ಯಾರೂ ಕ್ಲೈಮ್ ಮಾಡದಿದ್ದರೆ ಏನಾಗುತ್ತದೆ?', 'ಮುಕ್ತ ಅಗತ್ಯ ವರದಿಗಳು', 'ಲೀಡರ್‌ಬೋರ್ಡ್'],
  },
  admin: {
    en: ['Food near me', 'Open need reports', "This month's impact", 'Leaderboard', 'What happens if nobody claims?'],
    hi: ['मेरे पास खाना', 'खुली जरूरत रिपोर्ट', 'इस महीने का प्रभाव', 'लीडरबोर्ड', 'कोई क्लेम न करे तो क्या होगा?'],
    kn: ['ನನ್ನ ಹತ್ತಿರ ಆಹಾರ', 'ಮುಕ್ತ ಅಗತ್ಯ ವರದಿಗಳು', 'ಈ ತಿಂಗಳ ಪರಿಣಾಮ', 'ಲೀಡರ್‌ಬೋರ್ಡ್', 'ಯಾರೂ ಕ್ಲೈಮ್ ಮಾಡದಿದ್ದರೆ ಏನಾಗುತ್ತದೆ?'],
  },
};

export function suggestionsFor(role, language = 'en') {
  const set = SUGGESTIONS[role] || SUGGESTIONS.citizen;
  return set[language] || set.en;
}
