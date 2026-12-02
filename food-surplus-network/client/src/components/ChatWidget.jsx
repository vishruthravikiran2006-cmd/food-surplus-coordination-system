import { useCallback, useEffect, useRef, useState } from 'react';
import { assistantApi } from '../api/index.js';
import Icon from './Icon.jsx';
import Markdown from './Markdown.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';

const GREETING = {
  en: "Hello! I am **Annapurna**, your food-rescue assistant. I can see live data — ask me what food is available near you, about your claims and tasks, this month's impact, or how the platform works.",
  hi: 'नमस्ते! मैं **अन्नपूर्णा** हूँ, आपकी खाना-बचाव सहायक। मैं लाइव डेटा देख सकती हूँ — आसपास का खाना, आपके क्लेम और काम, इस महीने का प्रभाव, या प्लेटफ़ॉर्म कैसे काम करता है, पूछिए।',
  kn: 'ನಮಸ್ಕಾರ! ನಾನು **ಅನ್ನಪೂರ್ಣೆ**, ನಿಮ್ಮ ಆಹಾರ ರಕ್ಷಣಾ ಸಹಾಯಕಿ. ನಾನು ಲೈವ್ ಡೇಟಾ ನೋಡಬಲ್ಲೆ — ಹತ್ತಿರದ ಆಹಾರ, ನಿಮ್ಮ ಕ್ಲೈಮ್ ಮತ್ತು ಕೆಲಸಗಳು, ಈ ತಿಂಗಳ ಪರಿಣಾಮ, ಅಥವಾ ವೇದಿಕೆ ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ ಎಂದು ಕೇಳಿ.',
};

const STATUS_TEXT = {
  en: { ai: 'AI live', offline: 'Offline rules', checking: 'Connecting…', failed: 'Server unreachable' },
  hi: { ai: 'AI लाइव', offline: 'ऑफ़लाइन नियम', checking: 'जुड़ रहे हैं…', failed: 'सर्वर उपलब्ध नहीं' },
  kn: { ai: 'AI ಲೈವ್', offline: 'ಆಫ್‌ಲೈನ್ ನಿಯಮ', checking: 'ಸಂಪರ್ಕಿಸುತ್ತಿದೆ…', failed: 'ಸರ್ವರ್ ಸಿಗಲಿಲ್ಲ' },
};

let seq = 0;
const nextId = () => `m${++seq}`;

export default function ChatWidget() {
  const { isAuthenticated, role } = useAuth();
  const { lang, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [info, setInfo] = useState(null);
  const [infoError, setInfoError] = useState('');
  const [connectionError, setConnectionError] = useState('');
  const listRef = useRef(null);
  const inputRef = useRef(null);

  // Reset the transcript when the language changes so the greeting matches.
  useEffect(() => {
    setMessages([{ id: nextId(), role: 'assistant', content: GREETING[lang] || GREETING.en }]);
  }, [lang]);

  // Load the assistant status (which provider / offline) when the panel opens.
  useEffect(() => {
    if (!open || !isAuthenticated) return undefined;
    let alive = true;
    setInfoError('');
    assistantApi
      .info(lang)
      .then((res) => {
        if (alive) setInfo(res);
      })
      .catch((err) => {
        if (alive) setInfoError(err.message || 'Assistant status unavailable.');
      });
    return () => {
      alive = false;
    };
  }, [open, isAuthenticated, lang]);

  /**
   * Scroll to the newest message.
   *
   * IMPORTANT: this effect returns the cleanup function (or nothing). Returning
   * the result of scrollIntoView() — a value/Promise in newer browsers — is what
   * produced the "destroy is not a function" crash, so it is deliberately
   * wrapped in a block body.
   */
  useEffect(() => {
    if (!open) return undefined;
    const node = listRef.current;
    if (!node) return undefined;
    const id = window.requestAnimationFrame(() => {
      node.scrollTop = node.scrollHeight;
    });
    return () => window.cancelAnimationFrame(id);
  }, [messages, open, sending]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const send = useCallback(
    async (text) => {
      const message = String(text || '').trim();
      if (!message || sending) return;
      setConnectionError('');
      const userMsg = { id: nextId(), role: 'user', content: message };
      const history = messages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content }));
      setMessages((list) => [...list, userMsg]);
      setInput('');
      setSending(true);
      try {
        const res = await assistantApi.chat({ message, language: lang, history });
        setMessages((list) => [
          ...list,
          {
            id: nextId(),
            role: 'assistant',
            content: res.reply || 'I could not find an answer for that.',
            mode: res.mode,
          },
        ]);
        if (res.mode) setInfo((prev) => (prev ? { ...prev, offline: res.mode !== 'ai', label: res.mode === 'ai' ? res.model || prev.label : 'Offline assistant' } : prev));
        if (res.suggestions) setInfo((prev) => (prev ? { ...prev, suggestions: res.suggestions } : prev));
      } catch (err) {
        setConnectionError(err.message || 'Could not reach the server.');
        setMessages((list) => [
          ...list,
          {
            id: nextId(),
            role: 'assistant',
            content:
              (STATUS_TEXT[lang] || STATUS_TEXT.en).failed +
              ' — ' +
              (err.message || 'Please try again in a moment.'),
            error: true,
          },
        ]);
      } finally {
        setSending(false);
      }
    },
    [messages, lang, sending],
  );

  const onSubmit = (e) => {
    e.preventDefault();
    send(input);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  };

  if (!isAuthenticated) return null;

  const statusText = STATUS_TEXT[lang] || STATUS_TEXT.en;
  const statusLabel = infoError
    ? statusText.failed
    : info
      ? info.offline
        ? statusText.offline
        : statusText.ai
      : statusText.checking;

  return (
    <>
      {!open && (
        <button
          type="button"
          className="chat-fab"
          onClick={() => setOpen(true)}
          aria-label={`Ask Annapurna, the food-rescue assistant (${role} help)`}
        >
          <Icon name="chat" size={24} />
          <span className="chat-fab-badge" aria-hidden="true">AI</span>
        </button>
      )}

      {open && (
        <section className="chat-panel" aria-label="Annapurna chat assistant">
          <header className="chat-head">
            <span className="avatar avatar-sm" aria-hidden="true">
              <Icon name="sparkles" size={15} />
            </span>
            <div className="grow" style={{ minWidth: 0 }}>
              <h2>{t('chat.title')}</h2>
              <p>{t('chat.subtitle')}</p>
            </div>
            <span className={`chat-status ${info?.offline || infoError ? 'offline' : ''}`} title={info?.label || ''}>
              <i /> {statusLabel}
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setMessages([{ id: nextId(), role: 'assistant', content: GREETING[lang] || GREETING.en }]);
                setConnectionError('');
              }}
              aria-label="Start a new chat"
            >
              <Icon name="refresh" size={16} />
            </button>
            <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Close chat">
              <Icon name="x" size={18} />
            </button>
          </header>

          <div className="chat-body" ref={listRef} aria-live="polite">
            {messages.map((m) => (
              <div key={m.id} className={`msg ${m.role === 'user' ? 'msg-user' : 'msg-assistant'}`}>
                {m.role === 'assistant' && (
                  <span className="avatar avatar-sm avatar-teal" aria-hidden="true">
                    <Icon name="sparkles" size={13} />
                  </span>
                )}
                <div className="msg-bubble">
                  <Markdown text={m.content} />
                  {m.mode === 'offline' && !m.error && (
                    <span className="badge badge-amber" style={{ marginTop: 8 }}>
                      offline answer · live data
                    </span>
                  )}
                </div>
              </div>
            ))}
            {sending && (
              <div className="msg msg-assistant">
                <span className="avatar avatar-sm avatar-teal" aria-hidden="true">
                  <Icon name="sparkles" size={13} />
                </span>
                <div className="msg-bubble">
                  <span className="chat-typing" aria-label={t('chat.thinking')}>
                    <i /><i /><i />
                  </span>
                  <span className="msg-time">{t('chat.thinking')}</span>
                </div>
              </div>
            )}
            {connectionError && !sending && (
              <div className="notice notice-error">
                <Icon name="wifi" size={15} />
                <div>{t('chat.error')}</div>
              </div>
            )}
          </div>

          {info?.suggestions?.length > 0 && !sending && (
            <div className="chat-suggestions">
              {info.suggestions.slice(0, 4).map((s) => (
                <button key={s} type="button" className="pill" onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          )}

          <form className="chat-form" onSubmit={onSubmit}>
            <label className="sr-only" htmlFor="chat-input">
              {t('chat.placeholder')}
            </label>
            <textarea
              id="chat-input"
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={t('chat.placeholder')}
              rows={1}
              maxLength={1000}
              disabled={sending}
            />
            <button
              type="submit"
              className="btn btn-primary"
              style={{ minHeight: 40, width: 44, padding: 0 }}
              disabled={!input.trim() || sending}
              aria-label={t('chat.send')}
            >
              {sending ? <span className="spinner" /> : <Icon name="send" size={17} />}
            </button>
          </form>
        </section>
      )}
    </>
  );
}
