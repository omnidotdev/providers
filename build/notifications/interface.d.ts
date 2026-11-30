/**
 * A file attached to an email, in the common transactional email API shape.
 * The provider enforces its own limits (Herald: at most 20 files and 25 MiB
 * total decoded size per message, executable and script types refused).
 */
type EmailAttachment = {
    /** File name shown to the recipient, e.g. "contract.pdf" */
    filename: string;
    /** File content: raw bytes, or an already base64-encoded string */
    content: Uint8Array | string;
    /** MIME type, e.g. "application/pdf"; inferred from the filename when omitted */
    contentType?: string;
    /** Content-ID for an inline image, referenced from an html body as `cid:<contentId>` */
    contentId?: string;
};
/** Parameters for sending an email */
type EmailParams = {
    /** Recipient email address(es) */
    to: string | string[];
    /** Email subject line */
    subject: string;
    /** Email body content */
    body: string;
    /** Sender email address */
    from?: string;
    /** Reply-to email address */
    replyTo?: string;
    /** CC recipients */
    cc?: string[];
    /** BCC recipients */
    bcc?: string[];
    /** Additional headers (e.g. List-Unsubscribe); reserved headers cannot be overridden */
    headers?: Record<string, string>;
    /** Whether `body` contains HTML (default false, plain text) */
    html?: boolean;
    /**
     * Plain-text alternative for an HTML `body`, sent as the text part so
     * text-only clients still get the message and its links. Ignored when `body`
     * is already plain text
     */
    text?: string;
    /** Files to attach; every recipient of a multi-recipient send receives them */
    attachments?: EmailAttachment[];
    /**
     * Category of this email, an id the sending workspace picks for one kind of
     * email (e.g. `fractal.service-alerts`): 1 to 64 lowercase letters, digits,
     * dots, dashes, or underscores. Herald skips a recipient who unsubscribed
     * from the category, adds one-click unsubscribe headers for it, and puts
     * each recipient's own unsubscribe link in a link whose whole quoted
     * `href` is `{{unsubscribeUrl}}`, or in a plain-text body where the
     * placeholder stands alone; elsewhere it is left as written, and a body
     * without such a link gets one added at the end. Every recipient gets a separate message, so
     * a categorized send cannot have `cc` or `bcc`. Omit for an ordinary send
     */
    category?: string;
};
/** What happened to one recipient of a categorized send */
type EmailRecipientResult = {
    /** The recipient's bare address, as sent */
    to: string;
    /**
     * `sent` when Herald accepted the message, `skipped` when it sent nothing
     * because the recipient unsubscribed from the category
     */
    status: "sent" | "skipped";
    /** Provider-assigned message ID, when sent */
    messageId?: string;
    /** Why the recipient was skipped, e.g. `category_unsubscribed` */
    reason?: string;
    /** The recipient's one-click unsubscribe link for the category, when sent */
    unsubscribeUrl?: string;
};
/** Result of a send email operation */
type EmailResult = {
    /** Whether the email was sent successfully */
    success: boolean;
    /** Provider-assigned message ID */
    messageId?: string;
    /** Error message if sending failed */
    error?: string;
    /**
     * Categorized sends only: the recipient's unsubscribe link, when the send
     * had a single recipient and it was sent
     */
    unsubscribeUrl?: string;
    /**
     * Categorized sends only: true when nothing was sent because every
     * recipient unsubscribed from the category. Not a failure: `success` stays
     * true, so the send is not retried
     */
    skipped?: boolean;
    /** Categorized sends only: each recipient's outcome, in `to` order */
    recipients?: EmailRecipientResult[];
};
/**
 * Notification provider interface.
 * Implementations deliver notifications (email, push, etc.) to end users.
 */
interface NotificationProvider {
    /**
     * Send a single email.
     * @param params - Email parameters
     * @returns Result indicating success or failure
     */
    sendEmail(params: EmailParams): Promise<EmailResult>;
    /**
     * Send multiple emails in a batch.
     * Implementations may use provider-native batching when available.
     */
    sendEmailBatch?(params: EmailParams[]): Promise<EmailResult[]>;
    /** Health check for the provider */
    healthCheck?(): Promise<{
        healthy: boolean;
        message?: string;
    }>;
    /** Close the provider connection (if stateful) */
    close?(): Promise<void>;
}
export type { EmailAttachment, EmailParams, EmailRecipientResult, EmailResult, NotificationProvider, };
