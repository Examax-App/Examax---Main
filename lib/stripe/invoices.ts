import "server-only";

import type Stripe from "stripe";
import { customerFor } from "@/lib/billing/sync.server";
import { getStripe } from "@/lib/stripe/client";

/*
 * The signed-in user's invoices for Ustawienia › Subskrypcja › Faktury. The
 * customer is always the one carrying this user's ID (customerFor), never one
 * named by the browser, so nobody else's invoices can be read.
 */

export type InvoiceStatus = "paid" | "open" | "uncollectible";
export type InvoiceRow = { id: string; number: string | null; created: string; total: number; status: InvoiceStatus; hostedInvoiceUrl: string | null; invoicePdf: string | null };

// A voided invoice (an upgrade left unfinished, a plan that ended unpaid) was never paid or owed: not listed (PAY3).
const SHOWN: ReadonlySet<string> = new Set<InvoiceStatus>(["paid", "open", "uncollectible"]);
const LIMIT = 24;

/** Up to 24 invoices, newest first; [] when the user has no customer yet. Drafts and voided ones are left out. Totals in PLN grosze. */
export async function listInvoices(user: { id: string; email?: string }): Promise<InvoiceRow[]> {
  const { customerId } = await customerFor(user);
  if (!customerId) return [];
  const page = await getStripe().invoices.list({ customer: customerId, limit: LIMIT });
  return page.data
    // A plan change still waiting for its payment (3-D Secure, BLIK) is never owed: unpaid, it is voided (PAY6). A failed renewal stays.
    .filter((invoice) => !(invoice.status === "open" && invoice.billing_reason === "subscription_update"))
    .filter((invoice): invoice is Stripe.Invoice & { status: InvoiceStatus } => !!invoice.status && SHOWN.has(invoice.status))
    .sort((a, b) => b.created - a.created)
    .map((invoice) => ({
      id: invoice.id!,
      number: invoice.number,
      created: new Date(invoice.created * 1000).toISOString(),
      total: invoice.total,
      status: invoice.status,
      hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
      // Our own route, so the file is "Faktura-Examax-<numer>.pdf" and only its owner can read it (PAY, 13 Dec 2026).
      invoicePdf: invoice.invoice_pdf ? `/api/stripe/invoices/${invoice.id}/pdf` : null,
    }));
}

const INVOICE_ID = /^in_[A-Za-z0-9]{8,64}$/;

/**
 * One of this user's invoices as a PDF, fetched from Stripe on the server. Null when the id is malformed, the invoice
 * isn't theirs (only the customer carrying their ID counts), or it has no PDF yet.
 */
export async function invoicePdf(user: { id: string; email?: string }, invoiceId: string) {
  if (!INVOICE_ID.test(invoiceId)) return null;
  const { customerId } = await customerFor(user);
  if (!customerId) return null;
  const invoice = await getStripe().invoices.retrieve(invoiceId).catch(() => null);
  const owner = typeof invoice?.customer === "string" ? invoice.customer : invoice?.customer?.id;
  if (!invoice || owner !== customerId || !invoice.invoice_pdf || invoice.status === "draft") return null;
  const response = await fetch(invoice.invoice_pdf, { redirect: "follow" });
  if (!response.ok || !response.body) throw new Error(`invoice pdf ${response.status}`);
  const number = (invoice.number ?? invoice.id!).replace(/[^A-Za-z0-9-]/g, "");
  return { body: response.body, filename: `Faktura-Examax-${number}.pdf` };
}
