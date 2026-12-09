import type { DeliveredStore } from "./meta-router";
/** Vercel Blob store of delivered leadgen ids, or null when BLOB_READ_WRITE_TOKEN is missing. */
export function blobDeliveredStore(options?: { token?: string; access?: "private" | "public" }): DeliveredStore | null;
export default blobDeliveredStore;
