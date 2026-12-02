/**
 * Safe subset renderer for assistant replies.
 *
 * Only **bold**, `- ` bullet lists and paragraph breaks are supported. Text is
 * rendered as React children (never dangerouslySetInnerHTML), so any HTML the
 * model produces is shown as literal text instead of being executed.
 */
export default function Markdown({ text = '' }) {
  const blocks = String(text).split(/\n{2,}/);
  return (
    <>
      {blocks.map((block, bi) => {
        const lines = block.split('\n').map((l) => l.trimEnd());
        const bullets = lines.filter((l) => /^\s*[-•*]\s+/.test(l));
        if (bullets.length && bullets.length >= Math.ceil(lines.filter(Boolean).length / 2)) {
          const intro = lines.filter((l) => l.trim() && !/^\s*[-•*]\s+/.test(l));
          return (
            <div key={bi}>
              {intro.map((l, i) => (
                <p key={`i-${i}`} style={{ margin: i ? '6px 0 0' : 0 }}>{inline(l)}</p>
              ))}
              <ul>
                {bullets.map((l, i) => (
                  <li key={`b-${i}`}>{inline(l.replace(/^\s*[-•*]\s+/, ''))}</li>
                ))}
              </ul>
            </div>
          );
        }
        return (
          <p key={bi} style={{ margin: bi ? '8px 0 0' : 0 }}>
            {lines.map((l, i) => (
              <span key={i}>
                {inline(l)}
                {i < lines.length - 1 && <br />}
              </span>
            ))}
          </p>
        );
      })}
    </>
  );
}

function inline(line) {
  const parts = String(line).split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    const m = /^\*\*([^*]+)\*\*$/.exec(part);
    if (m) return <strong key={i}>{m[1]}</strong>;
    return <span key={i}>{part.replace(/^\*\*|\*\*$/g, '')}</span>;
  });
}
