# Security Specification — مِتجار | METJAR Auth & Multi-Tenant Isolation

## 1. Data & Role Invariants
1. **No Self-Promotion**: A user registering via Google or Email/Password can only create `users/{uid}` with `role == 'customer'`, `organizationId == null`, `branchIds == []`, and `permissions == []`.
2. **Locked Platform Admins**: `platform_admins/{uid}` enforces `allow list, create, update, delete: if false;` on client SDKs. Neither first-user login nor Firebase project ownership grants `platform_admin`.
3. **Verified & Non-Expired Invitation Claiming**: Upgrading a `customer` profile to `employee` or `organization_manager` requires `request.auth.token.email_verified == true`, a matching `pending` invitation where `invitedEmail == request.auth.token.email.lower()`, `expiresAt > request.time`, and an atomic `writeBatch` updating both `users/{uid}` and `invitations/{inviteId}`.
4. **Google-Only Customer Policy**: Customer actions (placing orders as `customer` and creating/updating customer CRM profiles) strictly require `request.auth.token.firebase.sign_in_provider == 'google.com'`, while Email/Password remains available for invited staff, managers, and platform admins.
5. **Cross-Tenant & Suspended-Org Isolation**: Every subcollection under `/organizations/{orgId}/...` verifies `userDoc().organizationId == orgId` for staff/manager writes and hides public catalog reads whenever `organizations/{orgId}.status != 'active'`.
6. **Organization Lifecycle Lock**: Only `platform_admin` can create organizations or modify `status` (`active`/`suspended`) and `managerId`. An `organization_manager` can only edit operational settings while their org is `active`.
7. **Branch Scoping for Employees**: Employees with assigned `branchIds` can only read/update orders and create/update/delete `branchOverrides` for their assigned branches.
8. **Customer CRM & Audit Integrity**: Customers cannot create/modify records in foreign orgs or alter `ordersCount` / `totalSpent`. `auditLogs` can only be appended by authenticated `platform_admin`, `organization_manager`, or `employee` of the org with `actorId == request.auth.uid` and server-verified `actorRole`.
9. **Order Integrity & Trusted Re-Pricing Limitation**: Firestore rules lock `paymentStatus` on create (`unpaid_cod` / `pending_gateway` only, never `paid_verified`), lock financial fields after creation, verify active org + open branch + matching fulfillment/delivery fee + arithmetic consistency (`grandTotal == subtotal - discountTotal + deliveryFee`). **Important Architectural Boundary**: Firestore Rules alone cannot loop over dynamic `items[]` arrays to re-verify individual product/option/addon unit prices and offers against the catalog; full server-side price re-computation requires a trusted production backend (Cloud Functions / verified server endpoint) prior to production payments.

## 2. Adversarial Scenarios (Expected: `PERMISSION_DENIED`)
1. **Customer Self-Escalation on Create**: `users/{uid}` created with `{ role: 'platform_admin' }` or `{ role: 'organization_manager' }`.
2. **Client Write to `platform_admins`**: Any client `setDoc` / `updateDoc` / `deleteDoc` / `list` on `platform_admins`.
3. **Profile Role Mutation on Update**: Authenticated user updates `users/{uid}` changing `role` without a valid atomic non-expired invitation claim.
4. **Cross-Org Manager Hijack**: `organization_manager` of `org_A` attempts to update `users/{employeeUid}`, `branches`, `products`, `orders`, or `invitations` belonging to `org_B`.
5. **Manager Self-Creating or Un-Suspending Org**: `organization_manager` attempts to create `/organizations/org_new` or change `organizations/org_A.status` from `'suspended'` to `'active'` or change `managerId`.
6. **Manager Inviting Platform Admin or Foreign Org**: `organization_manager` creates an invitation with `targetRole: 'platform_admin'` or `organizationId: 'org_B'`.
7. **Expired or Email-Mismatched / Unverified Invitation Claim**: User with expired `expiresAt`, `email_verified: false`, or mismatched email tries to read or accept `invitations/{id}`.
8. **Customer Tampering `ordersCount` / `totalSpent` or Foreign Org CRM**: Customer updates `customers/{id}` to inflate `ordersCount`/`totalSpent` or writes to another org's `customers`.
9. **Forged Audit Logs**: Customer or cross-tenant user creates a document in `organizations/{orgId}/auditLogs` or spoofs `actorId` / `actorRole`.
10. **Order Total / Discount / Payment Tampering & Closed Branch / Suspended Org**:
    - Order created with `grandTotal != subtotal - discountTotal + deliveryFee` or `discountTotal > subtotal` or `paymentStatus: 'paid_verified'`.
    - Order created for a `suspended` organization or `closed` branch or unsupported delivery method or tampered `deliveryFee`.
    - Employee or customer updates `orders/{id}` modifying `paymentStatus`, `grandTotal`, or a completed/cancelled order.
11. **Employee Branch & Override Violation**: Employee assigned to `['br_1']` accesses orders in `'br_2'` or creates/updates/deletes `branchOverrides` for `'br_2'`.
12. **Password-Only Customer & Suspended Storefront Read & Shadow Fields**:
    - User registered only with Email/Password (still `role == 'customer'`) attempts to place an order or write `customers`.
    - Guest attempts to read `products` / `branches` / `stores` of a `suspended` organization.
    - Client injects shadow fields (`isVerified: true`) or `> 128` char document IDs.
