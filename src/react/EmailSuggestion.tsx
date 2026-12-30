import { useEffect, useState } from "react";

import { suggestEmail } from "../email/suggestEmail";

/** Long enough that `gmail.co` on the way to `gmail.com` never flashes a hint */
const SETTLE_MS = 600;

export interface EmailSuggestionProps {
  /** What the email field holds right now */
  email: string;
  /** Receives the fixed address when the person taps it */
  onUse: (email: string) => void;
  /** App-specific styling for the line */
  className?: string;
  /** App-specific styling for the suggested address */
  buttonClassName?: string;
}

/**
 * "Did you mean izy@gmail.com?" for under an email field, once typing pauses on
 * an address that looks mistyped. It only suggests: the form still accepts what
 * was typed. Headless (no styles of its own) and dependency-free; renders
 * nothing while the address looks fine
 */
export const EmailSuggestion = ({
  email,
  onUse,
  className,
  buttonClassName,
}: EmailSuggestionProps) => {
  const [settled, setSettled] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setSettled(email), SETTLE_MS);

    return () => clearTimeout(timer);
  }, [email]);

  const suggestion = settled === email ? suggestEmail(email) : null;

  if (!suggestion) return null;

  return (
    <p role="status" className={className}>
      Did you mean{" "}
      <button
        type="button"
        className={buttonClassName}
        onClick={() => onUse(suggestion)}
      >
        {suggestion}
      </button>
      ?
    </p>
  );
};
