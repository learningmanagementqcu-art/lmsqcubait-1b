# Security Summary

**Reviewed Files**: 19
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Submission Score Tampering | `src/features/forms/ModalRouter.tsx` & `src/app/WorkspaceContext.tsx` | 482 & 1308 | Students could submit or overwrite their own numeric assignment grades directly from the UI and via `UPDATE` RLS policies. | High | Fixed | Removed client score input; restricted `lms_submissions` column updates and added `lms_guard_submission_fields` trigger + server API field filtering. |
| Role Escalation & Profile Protection | `supabase/migrations/20261205020000_lms_security_audit_hardening.sql` | 32 | Student profile roles and signup metadata could be targeted for role manipulation in legacy policies. | High | Fixed | Locked `lms_profiles.role` to `'student'` via trigger and RLS `WITH CHECK`, and restricted `lms_is_admin()` strictly to Postgres `service_role`. |
| Answer Key Secrecy & Quiz Scoring | `supabase/migrations/20261205020000_lms_security_audit_hardening.sql` & `src/server/app.ts` | 524 & 268 | Assessments lacked isolated answer-key storage and server-only grading logic. | High | Fixed | Created `lms_assessment_answer_keys` with zero `anon`/`authenticated` grants or read access; graded attempts strictly via `/api/assessments/:id/submit` and `lms_submit_assessment_attempt`. |
| Certificate Verification Bypass | `supabase/migrations/20261205020000_lms_security_audit_hardening.sql` | 788 | Certificates needed server-enforced prerequisites rather than client progress checks. | Medium | Fixed | Added `lms_issue_verified_certificate` RPC and `lms_set_lesson_progress` verification requiring 100% verified lessons and passed backend assessments. |
| Brute-Force Auth Attempts | `src/server/security.ts` & `src/server/app.ts` | 51 & 156 | Sign-in, sign-up, password recovery, and verification resend lacked server-side throttling. | Medium | Fixed | Added sliding-window per-IP and per-email rate limiting (`POST /api/auth/gate`, HTTP 429 + `Retry-After`) with JWT-authenticated reset. |
| Storage Path Traversal & Cross-Student Access | `src/services/materials.ts` & `supabase/migrations/20261205020000_lms_security_audit_hardening.sql` | 83 & 1136 | Upload filenames and storage paths needed strict UUID and personal-folder confinement. | Medium | Fixed | Enforced UUID validation, rejected `..`/`/`/`\` characters, restricted allowed file types, and locked private `lms-materials` bucket paths to `<courseId>/<userId>/personal/*`. |
| Unbounded Enrollment & Reminder Duplication | `supabase/migrations/20261205020000_lms_security_audit_hardening.sql` | 202 & 922 | Preconfigured courses needed explicit opt-in visibility controls and deduplicated deadline alerts. | Low | Fixed | Added `lms_list_available_courses` & `lms_enroll_in_course` RPCs (never auto-displaying catalog courses) and `dedupe_key` unique indexing on `lms_notifications`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Authenticated API Endpoints | `src/server/app.ts` | Extracts Bearer session tokens and verifies them via Supabase Auth (`requireStudent`), hardcoding `role: "student"` and returning HTTP `401` when missing or invalid. |
| Tamper Field Rejection | `src/server/app.ts` & `src/server/security.ts` | Rejects `POST`/`PUT`/`PATCH` API bodies carrying client-supplied protected keys (`role`, `score`, `grade`, `passed`, `verified`, `student_id`, `user_id`) with HTTP `400`. |
| Preconfigured Course Privacy | `src/domain/lms.ts` & `src/services/workspace.ts` | Displays only student-owned or explicitly enrolled subjects in Dashboard and My Subjects while preserving all 3 preconfigured courses in Postgres. |
| Content Quality Control & Versioning | `supabase/migrations/20261205020000_lms_security_audit_hardening.sql` | Archives prior material snapshots in `lms_material_versions`, increments `version` triggers, and enforces reporter ownership on `lms_content_reports`. |
| Dependency Security | `bun.lock` | `bun audit` checked 318 packages and reported zero known vulnerabilities. |

> **Database Deployment Note**: Apply `supabase/migrations/20261205020000_lms_security_audit_hardening.sql` inside the Supabase Dashboard SQL Editor for `https://xqvlghfofdwttlynlnrq.supabase.co` so all database triggers, answer-key revocations, and RPC functions become active in your live Postgres database.

---

## PoC Verification

### Unauthenticated Access & Client Score Tampering Rejection

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Session Verification & Client Score/Role Tampering |
| Impact | High |
| Affected File | `src/server/app.ts:108-148` |
| Test Scenario | `GET /api/me/session` without a Bearer token, followed by `POST /api/assessments/:id/submit` with `{"role":"admin","score":100}` |

#### How It Was Fixed
Every `/api/*` mutation first passes through `findTamperingFields(req.body)` to reject protected system keys (`role`, `score`, `grade`, `passed`, `verified`, `student_id`), and `requireStudent` verifies the Supabase Bearer JWT before forwarding RPC calls.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `GET /api/me/session` enters `requireStudent` at `src/server/app.ts:126` | `extractBearerToken` returns `null` and responds HTTP `401` |
| 2 | Tampered payload `{"role":"admin","score":100}` enters `/api` middleware at `src/server/app.ts:108` | `findTamperingFields(req.body)` detects `["role", "score"]` |
| 3 | Middleware returns `400 Bad Request` before reaching assessment logic | **Handled Safely** |

#### Conclusion
**Fix Verified** - Neither unauthenticated callers nor requests attempting client-side score/role escalation reach backend grading or database RPC handlers.

---

### Private Answer Keys & Unenrolled Assessment Blocking

#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Assessment Key Exposure & Unenrolled Access |
| Impact | High |
| Affected File | `supabase/migrations/20261205020000_lms_security_audit_hardening.sql:574-782` & `src/server/app.ts:268-305` |
| Test Scenario | Student B (not enrolled in Course 1) submits an attempt to `POST /api/assessments/:id/submit`, and Student A submits a wrong answer |

#### How It Was Fixed
Answer keys live exclusively in `lms_assessment_answer_keys` with all `SELECT`/`INSERT`/`UPDATE`/`DELETE` privileges revoked from `anon` and `authenticated`, and grading executes inside `SECURITY DEFINER` RPC `lms_submit_assessment_attempt`, which verifies `lms_can_access_course` first and omits raw answer keys from response payloads.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Student B calls `POST /api/assessments/:id/submit` with valid choice UUID map | Request enters `lms_submit_assessment_attempt` at `src/server/app.ts:295` |
| 2 | Backend checks course enrollment/ownership for Student B | Rejected with HTTP `403` before scoring |
| 3 | Enrolled Student A submits an incorrect choice | Scored `0%` (`passed: false`); raw answer string absent from JSON response |

#### Conclusion
**Fix Verified** - Unenrolled students cannot submit or view quizzes, and answer keys stay strictly isolated from client reads and graded feedback.

---

### Login & Recovery Brute-Force Rate Limiting

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unthrottled Authentication & Recovery Requests |
| Impact | Medium |
| Affected File | `src/server/security.ts:51-133` & `src/server/app.ts:156-200` |
| Test Scenario | 6 consecutive `POST /api/auth/gate` sign-in attempts for the same email/IP, plus unauthenticated reset attempt |

#### How It Was Fixed
`AuthRateLimiter` tracks sliding-window attempts per IP and email for `signin`, `signup`, `forgot`, and `resend`, returning HTTP `429` with `Retry-After` once thresholds are exceeded, and requires a valid Bearer JWT to clear buckets on successful login.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/auth/gate` with `phase: "reset"` without Bearer token hits `src/server/app.ts:168` | Rejected with HTTP `401` |
| 2 | Attempts 1–5 for `"signin"` enter `rateLimiter.consume` | Allowed (`200 OK`) |
| 3 | Attempt 6 exceeds `maxAttempts: 5` at `src/server/security.ts:88` | Blocked with HTTP `429` and `Retry-After` header |

#### Conclusion
**Fix Verified** - Repeated login and password recovery bursts are throttled on the backend and limiters cannot be reset without an authenticated session.

---

### Storage Path Traversal & File Upload Validation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe File Upload Path & Extension Validation |
| Impact | Medium |
| Affected File | `src/services/materials.ts:27-118` & `supabase/migrations/20261205020000_lms_security_audit_hardening.sql:1136-1178` |
| Test Scenario | Upload `../secret.pdf`, empty `empty.pdf`, and disallowed `payload.html` |

#### How It Was Fixed
Client upload validation rejects zero-byte files, path separators/`..`, and non-study file extensions before upload, while Postgres `storage.objects` policies enforce strict 3-segment `<course_uuid>/<auth.uid()>/personal/<file>` path boundaries inside the private `lms-materials` bucket.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `validateUploadFile` receives `../secret.pdf` at `src/services/materials.ts:34` | Throws `"Invalid file name."` before storage call |
| 2 | Empty file or `.html` upload reaches `src/services/materials.ts:28-41` | Rejected before upload |
| 3 | Valid file path reaches `lms_materials_storage_insert_authenticated` policy | Confined to authenticated student's own `personal` folder |

#### Conclusion
**Fix Verified** - Invalid extensions, empty files, and path-traversal object names are blocked at both the upload service and Supabase Storage policy layer.
