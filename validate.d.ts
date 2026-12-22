export interface ExtraField {
  /** The submitted field name, e.g. "address". Also the key in the leads sheet payload. */
  name: string;
  /** Visible label, e.g. "Address". Used in messages ("Please enter your address."). */
  label?: string;
  /**
   * Visible extra fields are REQUIRED by default (Philip, 2026-09-16). Set false only as a
   * deliberate exception. Hidden fields are never required.
   */
  required?: boolean;
  /** Supplied by the page via hiddenValues, never shown to the visitor: not rendered, never required. */
  hidden?: boolean;
  /** Defaults to 200. */
  maxLength?: number;
  /** When set, the value must be one of these (rendered as a select). */
  options?: string[];
  /** Rendered as a textarea instead of a single-line input. */
  multiline?: boolean;
  autoComplete?: string;
  /** "zip" (2.53.0): must be a 5-digit US ZIP (ZIP+4 accepted); rendered as a numeric input. */
  format?: "zip";
  /** Rendered as a checkbox; `label` is the text beside it. Arrives as "Yes" or "". */
  checkbox?: boolean;
  /** Overrides the default "Please enter your …" / consent message when required and missing. */
  requiredMessage?: string;
  /**
   * "pdf" (2.84.0): a file upload that takes PDFs only (checked by name AND by the file's
   * first bytes). Emailed to the client as an attachment; the sheet and logs get only
   * "PDF attached (120 KB)". The form posts multipart when it has one.
   */
  file?: "pdf";
  /** For a `file` field. Defaults to, and can't exceed, FILE_MAX_BYTES (4 MB). */
  maxBytes?: number;
}

export declare const FILE_MAX_BYTES: number;
export declare const PDF_MAGIC: string;
/** Validates a `file` field's value: a browser File, or on the server `{ name, size, pdf }`. */
export declare function validateFile(field: ExtraField, file: unknown): string;

export declare const MESSAGE_MAX: number;
export declare const NAME_MAX: number;
export declare const EMAIL_MAX: number;
export declare const EXTRA_FIELD_MAX: number;
export declare const MESSAGE_MAX_LINKS: number;
export declare const STANDARD_FIELDS: string[];
export declare const MESSAGES: Record<string, string>;

/** `phone` may be an email address, for a site that publishes no phone. */
export declare function offlineMessage(phone: string): string;
export declare function deliveryFailedMessage(phone: string): string;
export declare function isChecked(value: unknown): boolean;
export declare function normalizePhone(raw: unknown): string;
/** The message for a number that can never be a person's (N11/555/900 area code, 555-01xx, exchange 0xx/1xx), or "". */
export declare function phoneNeverReal(digits: string): string;
export declare function isRequiredExtra(field: ExtraField): boolean;
/** True for a label phrased as a question, e.g. "Are you a new customer?". */
export declare function isQuestionLabel(label: string): boolean;
/** A select's default empty option: "Choose your area", or "Choose one" for a question label. */
export declare function selectPlaceholder(label: string): string;
export declare function validateField(name: string, value: unknown, extraFields?: ExtraField[]): string;
export declare function validateLead(values?: Record<string, unknown>, extraFields?: ExtraField[]): Record<string, string>;
export declare function suggestEmail(value: unknown): string;
