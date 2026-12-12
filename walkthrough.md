# Security Summary

**Reviewed Files**: 7 (`firestore.rules`, `firebase-blueprint.json`, `security_spec.md`, `src/services/authService.ts`, `src/contexts/PlatformContext.tsx`, `src/services/pricingEngine.ts`, `src/services/firebaseClient.ts`)
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Tenant Customer CRM Access | `firestore.rules` | 846–890 | Any signed-in user could create or overwrite any `customers/{customerId}` document in any organization and tamper with `ordersCount` or `totalSpent`. | High | Fixed | Restricted reads to org managers, platform admins, or the owning Google-authenticated customer; locked `ordersCount`/`totalSpent` to `0` on customer create and immutable on client update. |
| Audit Log Injection | `firestore.rules` | 337–351, 914–920 | Any signed-in user could create `auditLogs` entries inside any organization and spoof `actorId` or `actorRole`. | High | Fixed | Restricted `create` to verified staff/managers/platform admins of the org, binding `actorId == request.auth.uid`, `actorRole`, and server `request.time`. |
| Organization Lifecycle Tampering | `firestore.rules` | 571–604 | `organization_manager` could create new organizations or update `status` (`suspended` -> `active`) and `managerId`. | High | Fixed | Restricted `create` and `status`/`managerId` edits to `platform_admin` only; `organization_manager` can only edit operational settings while `status == 'active'`. |
| Order Arithmetic & State Checks | `firestore.rules` | 359–411, 797–844 | Order rules allowed any non-negative numbers regardless of `grandTotal` arithmetic, and did not verify active organization, open branch, or matching branch delivery fee. | High (Client-item re-pricing still needs server endpoint before production) | Fixed (Rules) / Needs Follow-Up (Server) | Enforced active org, open branch, fulfillment capability, delivery fee match, `discountTotal <= subtotal`, `grandTotal == subtotal - discountTotal + deliveryFee`, locked `paymentStatus`, and immutable terminal states (`completed`/`cancelled`). Full per-item price lookup against catalog requires a trusted production backend. |
| Invitation Query & Expiry | `firestore.rules` & `src/services/authService.ts` | 485–569 / 377–495 | Query used lowercase equality while rules called `.lower()` on `resource.data`, and `expiresAt` was an unvalidated string. | Medium | Fixed | Stored `invitedEmail` in lowercase at creation, removed `.lower()` on `resource.data`, stored `expiresAt` as a Firestore `Timestamp`, and enforced `expiresAt > request.time` on claim. |
| Branch Override Delete & Suspended Catalog Reads | `firestore.rules` | 605–795 | `branchOverrides` `delete` referenced `incoming().branchId` (null on delete) and public storefront reads did not verify `organizations/{orgId}.status == 'active'`. | Medium | Fixed | Used `existing().branchId` on `update`/`delete` (and froze `branchId`/`productId`), and gated public catalog reads on `isOrgActive(orgId)`. |
| Missing Subcollection Rules & Google-Only Customer Policy | `firestore.rules` & `src/contexts/PlatformContext.tsx` | 434–920 / 1120–1128 | `platformSettings`, `stores`, `optionGroups`, `addonGroups`, `offerHistory`, and `domains` had no rules; customer Google-only policy was enforced in app code only. | Medium | Fixed | Added validated match blocks for all missing collections and enforced `google.com` sign-in provider for customer orders and CRM writes while keeping Email/Password + Google for invited staff/managers/admins. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Platform Admin Protection | `firestore.rules`, `src/services/authService.ts` | `platform_admins/{uid}` disables `list`, `create`, `update`, and `delete` from all clients; invitation claiming strictly allows `['employee', 'organization_manager']`. |
| Role & Invitation Atomicity | `firestore.rules`, `src/services/authService.ts` | Claiming an invitation requires `email_verified == true`, matching lowercase email, unexpired `Timestamp`, and mutual `getAfter()` batch verification across `users/{uid}` and `invitations/{inviteId}`. |
| API Keys & Environment Boundaries | `src/services/firebaseClient.ts`, `.env.example` | Client Firebase config is loaded exclusively from `import.meta.env.VITE_FIREBASE_*` with zero hardcoded keys or browser secrets. |

## PoC Verification

### Unprotected Customer CRM & Financial Counter Tampering
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Tenant Write & Financial Counter Tampering |
| Impact | High |
| Affected File | `firestore.rules:846-890` |
| Test Scenario | Customer authenticates with Google and sends `updateDoc` on `organizations/org_a/customers/cust_google_uid` with `{ ordersCount: 999, totalSpent: 99999 }` or writes to `organizations/org_b/customers/other_doc`. |

#### How It Was Fixed
Customer CRM reads/writes now require an active organization, isolate each customer to their own `uid` document, require `google.com` sign-in provider, restrict updates to contact fields (`name`, `phone`, `lastAddress`, `lastOrderAt`, `updatedAt`), and freeze `ordersCount` and `totalSpent`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Tampered write reaches `match /organizations/{orgId}/customers/{customerId}` | Enters `allow create` / `allow update` |
| 2 | Rules check `customerId == request.auth.uid`, `isOrgActive(orgId)`, `affectedKeys().hasOnly(...)`, and `incoming().ordersCount == existing().ordersCount && incoming().totalSpent == existing().totalSpent` | Foreign org/ID or modified counter fails predicate |
| 3 | Final result | **Handled Safely (`PERMISSION_DENIED`)** |

#### Conclusion
**Fix Verified** - Customers cannot write to other organizations or tamper with `ordersCount` or `totalSpent`.

### Organization Manager Self-Activation & Creation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Privilege & Lifecycle Bypass |
| Impact | High |
| Affected File | `firestore.rules:571-604` |
| Test Scenario | `organization_manager` of suspended `org_a` calls `updateDoc` setting `{ status: 'active' }` or calls `setDoc` on `/organizations/org_new`. |

#### How It Was Fixed
Separated `allow create` (restricted strictly to `isPlatformAdmin()`) and partitioned `allow update` so `isOrgManager(orgId)` can only update operational settings when `existing().status == 'active'`, while freezing `status` and `managerId`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Manager sends `setDoc` or `updateDoc({ status: 'active' })` to `/organizations/{orgId}` | Enters organization write rule |
| 2 | `allow create` checks `isPlatformAdmin()`; `allow update` checks `existing().status == 'active' && incoming().status == existing().status` | Both conditions evaluate to `false` |
| 3 | Final result | **Handled Safely (`PERMISSION_DENIED`)** |

#### Conclusion
**Fix Verified** - Organization managers cannot create organizations or reactivate suspended organizations.
