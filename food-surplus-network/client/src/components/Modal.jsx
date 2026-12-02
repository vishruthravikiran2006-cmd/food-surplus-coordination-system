import { useEffect, useId, useRef } from 'react';
import Icon from './Icon.jsx';

/**
 * Accessible modal: focus is moved in, Escape closes, focus is restored on
 * unmount and the page behind cannot scroll.
 *
 * Note: the effect returns a cleanup function (never the value of a DOM call),
 * which is what caused the original "destroy is not a function" crash.
 */
export default function Modal({ title, subtitle, children, footer, onClose, size = 'md', closeOnBackdrop = true }) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const previous = document.activeElement;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const node = ref.current;
    const focusable = node?.querySelector(
      'input:not([type="hidden"]), textarea, select, button:not([data-skip-autofocus]), [href], [tabindex]:not([tabindex="-1"])',
    );
    if (focusable && typeof focusable.focus === 'function') focusable.focus();
    else if (node && typeof node.focus === 'function') node.focus();

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose?.();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = originalOverflow;
      if (previous && typeof previous.focus === 'function') previous.focus();
    };
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className={`modal ${size === 'lg' ? 'modal-lg' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={ref}
        tabIndex={-1}
      >
        <div className="modal-head">
          <div>
            <h2 id={titleId} style={{ fontSize: 'var(--fs-lg)' }}>{title}</h2>
            {subtitle && <p className="small muted" style={{ marginTop: 3 }}>{subtitle}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}
