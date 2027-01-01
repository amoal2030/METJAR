/**
 * Custom domain for EVERY organization (محمد 2027-01-01 correction:
 * «قصدي الدومين للكل واهم شي للمستخدم لهم المؤسسة» — the domain is
 * for everyone, most importantly the institutions using the platform).
 *
 * What is prepared here, with NO registration, NO payment and NO
 * free-offer signup: each organization can request (a) a subdomain
 * under the platform domain or (b) its own domain, see the exact DNS
 * records it must add, and track the request state. The request is
 * stored in store.palette.domainJson (published rules allow the
 * palette map), so no rules publish is needed.
 *
 * Honest limits: actually SERVING a store on its own domain needs a
 * server/host that routes by hostname and issues HTTPS certificates
 * (GitHub Pages serves one custom domain for the whole site, not one
 * per store), plus the platform domain itself must be bought and
 * renewed yearly. That is a cost decision for محمد; until then the
 * store keeps working on its /store/<slug> link and this panel is
 * the ready-to-activate request + DNS checklist.
 */

export type DomainKind = 'subdomain' | 'own';
export type DomainStatus = 'none' | 'requested' | 'dns_pending' | 'active';

export interface DomainRequest {
  kind: DomainKind;
  /** Full hostname, e.g. borost.example.com or www.my-restaurant.com */
  hostname: string;
  status: DomainStatus;
  requestedAt: string;
}

/** Platform domain placeholder until محمد buys one; shown honestly. */
export const PLATFORM_DOMAIN_PLACEHOLDER = 'موقعك.موقعي-الإلكتروني';

const HOSTNAME_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;
const RESERVED_SUBDOMAINS = new Set(['www', 'admin', 'api', 'app', 'mail', 'platform', 'support', 'help']);

export function normalizeHostname(raw: string): string {
  return raw.trim().toLowerCase()
    .replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.$/, '');
}

export function domainErrorAr(kind: DomainKind, raw: string): string | null {
  const host = normalizeHostname(raw);
  if (!host) return 'اكتب الدومين أولاً.';
  if (kind === 'subdomain') {
    if (!/^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/.test(host)) {
      return 'النطاق الفرعي حروف إنجليزية وأرقام وشرطة فقط، من 3 إلى 32 حرفاً.';
    }
    if (RESERVED_SUBDOMAINS.has(host)) return 'هذا الاسم محجوز للمنصة؛ اختر اسماً آخر.';
    return null;
  }
  if (!HOSTNAME_RE.test(host)) return 'اكتب دوميناً صحيحاً مثل www.my-restaurant.com';
  if (host.endsWith('.github.io')) return 'هذا رابط المنصة الحالي؛ اكتب دومين مؤسستك الخاص.';
  return null;
}

export interface DnsRecord { type: 'CNAME' | 'TXT'; name: string; value: string; noteAr: string }

/** Exact records the organization adds at its registrar. */
export function dnsRecordsFor(req: Pick<DomainRequest, 'kind' | 'hostname'>, slug: string): DnsRecord[] {
  if (req.kind === 'subdomain') {
    return [{
      type: 'TXT', name: `_verify.${req.hostname}`, value: `metjar-verify=${slug}`,
      noteAr: 'لا تحتاج أي إعداد عندك؛ النطاق الفرعي يُفعَّل من المنصة بعد شراء دومينها الرئيسي.',
    }];
  }
  const host = normalizeHostname(req.hostname);
  const label = host.split('.')[0];
  return [
    {
      type: 'CNAME', name: label === 'www' ? 'www' : label,
      value: 'amoal2030.github.io',
      noteAr: 'يوجّه دومينك إلى خوادم المنصة؛ يُفعَّل نهائياً بعد تجهيز خادم التوجيه والشهادات.',
    },
    {
      type: 'TXT', name: `_verify.${host}`, value: `metjar-verify=${slug}`,
      noteAr: 'سجل تحقق يثبت أن الدومين لك.',
    },
  ];
}

export function encodeDomainRequest(req: DomainRequest | null): string {
  return req ? JSON.stringify(req) : '';
}

export function decodeDomainRequest(json?: string | null): DomainRequest | null {
  if (!json) return null;
  try {
    const raw = JSON.parse(json) as Partial<DomainRequest>;
    if ((raw.kind !== 'subdomain' && raw.kind !== 'own') || typeof raw.hostname !== 'string') return null;
    const status: DomainStatus =
      raw.status === 'requested' || raw.status === 'dns_pending' || raw.status === 'active'
        ? raw.status : 'requested';
    return {
      kind: raw.kind,
      hostname: normalizeHostname(raw.hostname).slice(0, 253),
      status,
      requestedAt: typeof raw.requestedAt === 'string' ? raw.requestedAt : '',
    };
  } catch { return null; }
}

/**
 * Future hostname routing (server/domain phase): given the hostname
 * a visitor arrived on and the known domain requests, which store
 * slug does it belong to? Pure and tested now so the server phase
 * only wires it up.
 */
export function slugForHostname(
  hostname: string,
  requests: { slug: string; request: DomainRequest | null }[],
  platformDomain?: string,
): string | null {
  const host = normalizeHostname(hostname);
  for (const { slug, request } of requests) {
    if (!request || request.status !== 'active') continue;
    if (request.kind === 'own' && normalizeHostname(request.hostname) === host) return slug;
    if (request.kind === 'subdomain' && platformDomain &&
        host === `${normalizeHostname(request.hostname)}.${normalizeHostname(platformDomain)}`) return slug;
  }
  return null;
}

export const DOMAIN_STATUS_AR: Record<DomainStatus, string> = {
  none: 'لا دومين بعد',
  requested: 'طلبك وصل — بانتظار تجهيز خادم الدومينات',
  dns_pending: 'بانتظار إضافة سجلات DNS عند مسجّل دومينك',
  active: 'مفعّل ويعمل',
};
