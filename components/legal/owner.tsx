/*
 * Who runs Examax, shared by every legal page, so it is filled in once.
 * Before the launch the owner gives the full name, the address and the NIP;
 * until then the pages show only what is known, never an empty label.
 */
export const OWNER: { name: string; address: string | null; nip: string | null } = {
  name: "Anna Kierzkiewicz",
  address: "Miętowa 5, 05-135 Wieliszew",
  nip: null,
};

/** Where every question about the legal pages goes. */
const LEGAL_EMAIL = "contact@examax.app";

export const Mail = () => <a href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a>;

/** The owner's details, one per line. */
export const Owner = () => (
  <p>
    {OWNER.name}
    <br />
    {OWNER.address ?? "Polska"}
    {OWNER.nip ? (
      <>
        <br />
        NIP: {OWNER.nip}
      </>
    ) : null}
  </p>
);
