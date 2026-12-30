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
export declare const EmailSuggestion: ({ email, onUse, className, buttonClassName, }: EmailSuggestionProps) => import("react/jsx-runtime").JSX.Element | null;
