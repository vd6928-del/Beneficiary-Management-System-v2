# Security Specification (Firestore Rules)

## 1. Data Invariants
1. **Identity Integrity**: Every user profile in `/users/{userId}` must have `userId == request.auth.uid` and `data.uid == request.auth.uid`. Non-owner users cannot self-assign `admin`, `state_incharge`, or `project_manager` unless matching an admin-created `/role_invitations/{emailKey}` document.
2. **RBAC Privilege Boundaries**:
   - Only `admin` can modify other users' `role`, `isActive`, or `assignedVillages`, or create/delete `/role_invitations`.
   - Only `admin`, `state_incharge`, and `project_manager` can manage `/projects` and its subcollections (`locations`, `team`).
   - Only `admin` and `project_manager` can design, edit, toggle, archive, restore, or delete `/custom_forms` or delete submissions. Every newly created `/custom_forms` document must reference an existing `/projects/{projectId}` (no organization-wide temporary forms).
   - `field_worker` users can only edit records they personally created (`existing().createdByUid == request.auth.uid`) and cannot delete records.
3. **Master Gate Relational Integrity**: Subcollection writes in `/projects/{projectId}/locations/{locationId}`, `/projects/{projectId}/team/{memberId}`, and `/custom_forms/{formId}/submissions/{submissionId}` require the parent document to exist (`exists(...)`), and submissions require the parent form to have `isActive == true` and `isArchived != true`.
4. **Temporal & Immutable Fields**: `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on update; `createdByUid` / `submittedByUid` must equal `request.auth.uid` on create and remain immutable on update. Bound `projectId` on temporary forms remains immutable on update.
5. **Email Verification**: All authenticated reads and writes require `request.auth.token.email_verified == true`.
6. **PII Isolation**: User profiles containing emails are readable only by the owner (`userId == request.auth.uid`) or privileged supervisory roles (`admin`, `state_incharge`, `project_manager`).
7. **Strict Schema & Size Guards**: Every document ID is checked with `isValidId()` (`^[a-zA-Z0-9_-]+$`, <= 128 chars), every string has explicit `.size()` bounds, arrays are strictly bounded, and shadow fields are blocked via `hasOnly()`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Self-Role Escalation on Registration**: Regular user creates `/users/{uid}` with `role: "admin"` without an invitation.
2. **Self-Role Escalation on Update**: Field worker updates `/users/{uid}` changing `role` to `"admin"` or `isActive` to `true`.
3. **Shadow Field Injection**: User creates a beneficiary document with an extra undeclared field `isVerified: true`.
4. **Unverified Email Spoof**: Caller with `email: "vd6928@gmail.com"` and `email_verified: false` attempts to write to `/users`.
5. **Identity Spoofing on Record Create**: User creates a `/cra_activities/{id}` document with `createdByUid: "another_user_uid"`.
6. **Field Worker Cross-User Edit**: Field worker attempts to update a `/beneficiaries/{id}` record created by a different user.
7. **Field Worker Delete Attempt**: Field worker attempts to delete a `/water_budgets/{id}` document.
8. **Orphaned Project Location**: Manager attempts to create `/projects/nonexistent_proj/locations/loc_1`.
9. **Closed or Archived Temporary Form Submission**: Field worker submits to `/custom_forms/{closedOrArchivedFormId}/submissions/{subId}` where parent `isActive == false` or `isArchived == true`.
10. **Path ID Poisoning**: Caller attempts to create `/beneficiaries/bad..id..with..slashes` or a 200-char ID.
11. **Backdated Timestamp Forgery**: Caller creates `/audit_logs/{id}` with a client timestamp instead of `request.time`.
12. **Audit Log Tampering**: Even an Admin attempts to `update` or `delete` an existing `/audit_logs/{id}` entry.
13. **Organization-Wide Temporary Form Creation**: Project Manager attempts to create `/custom_forms/{id}` with `projectId: null` or a nonexistent project ID.
14. **Archived Form Active State Bypass**: Designer attempts to set `isArchived: true` while keeping `isActive: true`.
