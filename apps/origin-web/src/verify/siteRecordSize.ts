// The largest /reference-check record a preset makes, in UTF-8 bytes of the downloaded file
// (pretty-printed JSON). Measured over the three presets on both scenarios by
// src/reference-check/evidence.test.ts, which fails if this number stops matching.
// The page's text inputs are stored as digests, so they do not change it; the evidence id is
// a UUID of fixed length.
export const MAX_SITE_RECORD_BYTES = 5697

/** /verify's refusal for text or a file over 256 KB: what happened, and what a site record weighs. */
export const tooLargeMessage = (bytes: number) =>
  `The text is ${Math.ceil(bytes / 1024)} KB; this page checks up to 256 KB. Nothing was verified. ` +
  `A record made with a preset on /reference-check is under ${Math.ceil(MAX_SITE_RECORD_BYTES / 1024)} KB: check that you pasted one record.`
