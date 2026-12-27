/* The contact shared by every legal page, so it is written once. */

/** Where every question about the legal pages goes. */
const LEGAL_EMAIL = "contact@examax.app";

export const Mail = () => <a href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a>;
