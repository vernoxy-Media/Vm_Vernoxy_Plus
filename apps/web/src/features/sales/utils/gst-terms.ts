const plain = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');

const SAYS_EXTRA = /(exclusive of|exclud\w+|plus|without)\s+(all\s+|any\s+)?(applicable\s+)?(gst|tax)|(gst|tax(es)?)[^.]{0,80}\bextra\b/i;
const SAYS_INCLUDED = /(inclusive of|includ\w+)\s+(all\s+|any\s+)?(applicable\s+)?(\d+(\.\d+)?\s*%\s*)?(gst|tax)/i;

/** What to tell the person when the terms and the GST field say different things about the total; null when they agree. */
export function gstTermsConflict(termsHtml: string, gstPercent: number): string | null {
  const text = plain(termsHtml);
  if (gstPercent > 0 && SAYS_EXTRA.test(text)) {
    return `The total includes ${gstPercent}% GST, but the terms say that GST or taxes are extra. The client may not know the final price.`;
  }
  if (!(gstPercent > 0) && SAYS_INCLUDED.test(text)) {
    return 'The total says "GST extra", but the terms say that GST or taxes are included. The client may not know the final price.';
  }
  return null;
}

/** The standard wording of the first term (the sentence every template starts with). */
const STANDARD = /All prices mentioned in this quotation are exclusive of applicable taxes\.\s*GST and any other statutory charges will be levied extra, as per prevailing government norms\./;

/** The terms with the standard tax sentence corrected for a total that includes GST; null when that sentence is not there. */
export function termsWithGstIncluded(termsHtml: string, gstPercent: number): string | null {
  if (!STANDARD.test(termsHtml)) return null;
  return termsHtml.replace(
    STANDARD,
    `The total amount of this quotation includes GST at ${gstPercent}%. Any other statutory charges will be charged as per prevailing government norms.`,
  );
}
