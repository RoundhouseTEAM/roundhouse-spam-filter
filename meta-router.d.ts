/** Remembers each leadgen_id a site already answered 2xx for. Errors and slow answers are treated as "not seen". */
export interface DeliveredStore {
  has(leadgenId: string): Promise<boolean>;
  add(leadgenId: string, info: { page: string; url: string; at: string }): Promise<void>;
}

export interface MetaRouterConfig {
  /** Facebook Page id → that client site's handleMetaLead URL (e.g. "https://site.com/api/meta-lead/"). */
  routes: Record<string, string>;
  /** Defaults to process.env.META_APP_SECRET. Verifies Meta's signature; re-signs a split body only if it verified. */
  appSecret?: string;
  /** Defaults to process.env.META_VERIFY_TOKEN. Must match "Verify token" in the app's Webhooks settings. */
  verifyToken?: string;
  /** How long to wait on each site. Default 55000. */
  forwardTimeoutMs?: number;
  /** 2.75.0: skip leads already delivered (Meta retries, replays). See blobDeliveredStore in ./lead-store-blob. */
  deliveredStore?: DeliveredStore | null;
}

export declare function splitByRoute(
  body: unknown,
  routes: Record<string, string>
): {
  groups: Map<string, { pages: Set<string>; entries: unknown[]; count: number }>;
  unrouted: Array<Record<string, string>>;
  total: number;
};
/** The body without leads the store says were already delivered. */
export declare function dropDelivered(body: unknown, store: DeliveredStore | null | undefined): Promise<{ body: unknown; skipped: string[] }>;
/** GET: Meta's webhook verification. POST: forward each lead to its Page's site. */
export declare function routeMetaLead(req: Request, config: MetaRouterConfig): Promise<Response>;
export default routeMetaLead;
