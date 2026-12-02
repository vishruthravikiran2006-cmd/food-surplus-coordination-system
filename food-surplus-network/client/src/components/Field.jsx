import { cloneElement, isValidElement, useId } from 'react';
import Icon from './Icon.jsx';

/**
 * Labelled form control with inline validation messaging.
 *
 * The child control is cloned with a generated id, aria-describedby and
 * aria-invalid, so every input ends up correctly labelled for screen readers
 * without repeating boilerplate in each form.
 */
export default function Field({ label, hint, error, required, children, className = '', style, hintId }) {
  const id = useId();
  const helpId = hintId || `${id}-help`;

  const control = isValidElement(children)
    ? cloneElement(children, {
        id: children.props.id || id,
        'aria-describedby': error || hint ? helpId : undefined,
        'aria-invalid': error ? 'true' : undefined,
        required: children.props.required ?? required ?? undefined,
      })
    : children;

  return (
    <div className={`field ${className}`} style={style}>
      {label && (
        <label className="label" htmlFor={isValidElement(children) ? children.props.id || id : undefined}>
          {label}
          {required && (
            <span className="req" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      {control}
      {error ? (
        <span className="field-error" id={helpId}>
          <Icon name="alert" size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} />
          {error}
        </span>
      ) : (
        hint && (
          <span className="hint" id={helpId}>
            {hint}
          </span>
        )
      )}
    </div>
  );
}
