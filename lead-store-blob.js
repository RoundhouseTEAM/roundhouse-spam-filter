/**
 * A permanent "already delivered" store for the Meta router, on Vercel Blob — 2.75.0.
 *
 *   import { blobDeliveredStore } from "@roundhouse/spam-filter/lead-store-blob";
 *   routeMetaLead(req, { routes: ROUTES, deliveredStore: blobDeliveredStore() });
 *
 * One tiny private blob per delivered Facebook lead: `meta-leads/delivered/<leadgen_id>.json`
 * holding only the Page, the site URL and the time — no name, phone or email.
 * Needs BLOB_READ_WRITE_TOKEN (set by connecting a Blob store to the Vercel project) and
 * the `@vercel/blob` package in the project that imports this file. Without the token it
 * returns null, so the router forwards everything as before.
 */

const PREFIX = "meta-leads/delivered/";

/** @returns {import("./meta-router").DeliveredStore | null} */
export function blobDeliveredStore({ token = process.env.BLOB_READ_WRITE_TOKEN, access = "private" } = {}) {
  if (!token) {
    console.warn("[meta-router] BLOB_READ_WRITE_TOKEN not set — already-delivered leads are not skipped");
    return null;
  }
  const blob = import("@vercel/blob");
  const path = (id) => `${PREFIX}${String(id).replace(/[^0-9A-Za-z_-]/g, "")}.json`;
  return {
    async has(id) {
      const { head, BlobNotFoundError } = await blob;
      try {
        await head(path(id), { token });
        return true;
      } catch (err) {
        if (err instanceof BlobNotFoundError) return false;
        throw err;
      }
    },
    async add(id, info) {
      const { put } = await blob;
      await put(path(id), JSON.stringify({ leadgenId: String(id), ...info }), {
        access,
        token,
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/json",
      });
    },
  };
}

export default blobDeliveredStore;
