# AUDIT-04: Schema Model Classification

**Source:** `/home/lenovo/paxers_amplify_4/amplify/backend/api/paxers/schema.graphql` (2748 lines)
**Produced:** 2026-03-26

The schema contains **60 @model types** — significantly more than the original estimate of 30 in CONTEXT.md, which referred only to the runner-scope subset. All 60 are classified below as RETAIN, REMOVE, or FLAG. Preliminary count: **36 RETAIN** (runner/training scope entering Gen 2 schema), **18 REMOVE** (event/org/registration scope permanently excluded per project spec), **6 FLAG** (ambiguous — require developer verification before Phase 3 schema rewrite). The highest-risk FLAG models are: **Activity** (possible audit/change-log model used in both runner and event context), **Image** and **File** (generic `belongsTo: ID!` — could serve runner profiles or events), and **Payout** (references Event and Organization but may also handle subscription payouts). REMOVE models have direct relation impacts documented one level deep — Phase 3 schema rewrite must handle orphaned references before removing these models. Per D-11, embedded/nested types (e.g., `PhasesBreakdown`, `Pace`, `TrainingPlanConsent`) follow their parent @model and are not individually classified.

---

## REMOVE Models (Event/Org/Registration Scope)

18 models permanently excluded from Gen 2 schema per project Out of Scope spec.

| Model | Classification | Direct Relations (one level deep) | Relation Impact Notes |
|-------|---------------|----------------------------------|-----------------------|
| Event | REMOVE | Payout (@belongsTo), Organization (@belongsTo), EventCategory (@hasMany), EventPrize (@hasMany), EventRegistrationOrder (@hasMany), RegistrationDiscount (@hasMany), Activity (@hasMany) | Central event model — removing this orphans EventCategory, EventPrize, EventRegistrationOrder, RegistrationDiscount. Activity @hasMany reference must be verified (FLAG on Activity model) |
| EventCategory | REMOVE | Event (@belongsTo), RaceKit (@hasMany), EventPrize (@hasMany), CategorySlotsInventory (@belongsTo), RegistrationPrice (@belongsTo), Form (@belongsTo), EventRegistrationOrder (@hasMany), EventRegistrationLineItem (@hasMany) | Heavy relations — all children are also REMOVE scope |
| EventPrize | REMOVE | Event (@belongsTo) | Simple — only references Event |
| RaceKit | REMOVE | EventCategory (parent) | Only references EventCategory |
| CategorySlotsInventory | REMOVE | EventCategory (@belongsTo) | Only references EventCategory |
| RegistrationPrice | REMOVE | EventCategory (@belongsTo) | Only references EventCategory |
| RegistrationDiscount | REMOVE | Event (@belongsTo) | Only references Event |
| Form | REMOVE | EventCategory (@belongsTo) | Only references EventCategory. Also FLAG — verify no runner-scope Lambda or UI component uses Form model |
| UserOrganizationEventJunction | REMOVE | User (@belongsTo), Event (@belongsTo), Organization (@belongsTo) | References User (RETAIN) — junction removal means User model loses this @hasMany. Phase 3 must remove the User-side relation field |
| Organization | REMOVE | EmailSchema (@hasMany), Image (@hasMany) | Image @hasMany reference must be verified (FLAG on Image model) |
| UserOrganizationWithRoles | REMOVE | User (parent, @hasMany from User side) | References User (RETAIN) — Phase 3 must remove this from User model |
| EventRegistrationOrder | REMOVE | User (@belongsTo), Event (@belongsTo), EventRegistrationLineItem (@hasMany), RegistrantData (@hasMany), RegistrationOrderPayment (@hasOne) | References User (RETAIN) — User model loses this @hasMany |
| EventRegistrationLineItem | REMOVE | EventRegistrationOrder (parent) | Only references EventRegistrationOrder |
| RegistrantData | REMOVE | User (@belongsTo), EventRegistrationOrder (parent) | References User (RETAIN) |
| Agreement | REMOVE | None (@index on `belongsTo` field only — generic belongsTo: ID!) | No direct @model relations; used for event agreements |
| RegistrationOrderPayment | REMOVE | Payout (@hasOne), EventRegistrationOrder (parent) | References Payout (FLAG) |
| EmailSchema | REMOVE | Organization (@belongsTo) | Only references Organization |
| Payout | REMOVE (FLAG — see FLAG table) | User (@belongsTo), Event (@belongsTo), Organization (@belongsTo), RegistrationOrderPayment (@hasOne via RegistrationOrderPayment) | References User (RETAIN) if retained — classify as FLAG pending developer verification. If REMOVE, User model loses any Payout @hasMany |

---

## FLAG Models (Ambiguous — Developer Verification Required)

6 models require developer inspection before Phase 3 schema rewrite. Per D-10, final classification is deferred.

| Model | Classification | Flag Reason | Verification Needed |
|-------|---------------|------------|---------------------|
| Activity | FLAG | Name collision — the `Activity` model (line 169) is an audit/change-log model with fields `action`, `oldValue`, `newValue`, `belongsTo: ID!`. Event has @hasMany Activity; Organization has @hasMany Activity. May also be used in runner context for tracking changes to training plans or profile edits. | Which Lambdas reference the `Activity` model? Is it used in runner-scope (training plan changes, profile edits) or only event-scope (event updates)? If runner-scope only, RETAIN. If event-scope only, REMOVE. If both, split into separate models in Gen 2. |
| Form | FLAG | Only referenced by EventCategory (@belongsTo) — likely event-scope. Listed under REMOVE above but requires confirmation. | Verify no runner-scope Lambda or UI component uses the Form model. Search `activityResolver`, `userFunction`, and frontend for Form queries. |
| Image | FLAG | Generic `belongsTo: ID!` field — no type constraint. Referenced by Organization (@hasMany) and potentially by User for profile photos. | Verify if runner profiles use the Image model for avatar or media storage. If used only by events/organizations, classify REMOVE. If used by runners, classify RETAIN. |
| File | FLAG | Generic `belongsTo: ID!` field — similar pattern to Image. | Verify if the File model is used by runner profile uploads or event attachments only. Search all in-scope Lambda functions and frontend for File model references. |
| MockUpData | FLAG | Name implies test/mock data — unclear if used in production runner scope. | Verify if MockUpData is referenced in any in-scope Lambda or production frontend page. If test-only or unused, classify REMOVE. |
| Payout | FLAG | References Event (@belongsTo) and Organization (@belongsTo) — primarily event-scope. However, could be used for subscription payouts to organizers or for runner subscription payment tracking. | Verify if any runner-facing payment flow (TrainingPlanSubscriptionPayment) references Payout. If only event registration payments, classify REMOVE. If subscription payouts use it, classify RETAIN with cleanup of event-scope fields. |

---

## RETAIN Models (Runner/Training Scope)

36 models entering the Gen 2 TypeScript schema. Ordered by domain area.

| Model | Classification | Relation Impact | Notes |
|-------|---------------|----------------|-------|
| User | RETAIN | Central model — includes runner profile, Garmin credentials, training plans, VDOT data. Has @hasMany to several REMOVE models (UserOrganizationEventJunction, UserOrganizationWithRoles, EventRegistrationOrder, RegistrantData) — Phase 3 must remove these relation fields from User | User model cleanup required before Gen 2 schema |
| BetaUserAccess | RETAIN | References User (parent) | Beta feature access flags per user |
| RunnerActivity | RETAIN | Core calendar model — all runner workouts. Children follow via @hasMany: WorkoutActivity, EasyRunActivity, CrossTrainingActivity, NoteActivity, RestDayActivity, ActivityComment, GarminActivity | None |
| RaceActivity | RETAIN | RunnerActivity (parent via @belongsTo) | Runner race-specific activity subtype |
| WorkoutActivity | RETAIN | RunnerActivity (@belongsTo) | Workout-specific activity data subtype |
| EasyRunActivity | RETAIN | RunnerActivity (@belongsTo) | Easy/long run subtype |
| CrossTrainingActivity | RETAIN | RunnerActivity (@belongsTo) | Cross-training activity subtype |
| NoteActivity | RETAIN | RunnerActivity (@belongsTo) | Note/rest activity subtype |
| RestDayActivity | RETAIN | RunnerActivity (@belongsTo) | Rest day subtype |
| ActivityComment | RETAIN | RunnerActivity (@belongsTo), User (@belongsTo) | Comments on runner activities |
| VDOTData | RETAIN | User (@belongsTo) | Runner's VDOT fitness score |
| CoachingRelationship | RETAIN | User (@belongsTo for both coachId and athleteId) | Coach-athlete pairing |
| GarminCredential | RETAIN | User (@belongsTo) | Garmin OAuth credentials per user; private auth only |
| GarminActivity | RETAIN | RunnerActivity (@belongsTo optional), User (@belongsTo) | Synced Garmin activity data — note: this IS an @model type, not a nested type |
| GarminHealthData | RETAIN | User (@belongsTo) | Garmin health metrics; private auth only |
| GarminWorkoutSync | RETAIN | User (@belongsTo), RunnerActivity (@belongsTo optional) | Garmin workout sync records; private auth only |
| TrainingPlanSubscription | RETAIN | User (@belongsTo), TrainingPlan (@hasMany), TrainingPlanSubscriptionPayment (@hasMany) | User's training plan subscription |
| TrainingPlanSubscriptionPayment | RETAIN | TrainingPlanSubscription (@belongsTo), User (@index) | Payment record for subscription |
| TrainingPlan | RETAIN | User (@belongsTo), TrainingPlanSubscription (@belongsTo), TrainingPlanAthleteProfile (@hasOne), TrainingPlanWeek (@hasMany), TrainingPlanEvent (@hasMany), RunnerActivity (@hasMany), TrainingPlanDisruption (@hasMany), SeasonPlanGeneration (@hasOne) | Core training plan model |
| TrainingPlanAthleteProfile | RETAIN | TrainingPlan (primary key link — @primaryKey on trainingPlanId) | Runner profile snapshot at plan generation time |
| WeeklyTrainingPreferences | RETAIN | TrainingPlanWeek (@belongsTo optional), TrainingPlan (@index) | User preferences per week |
| TrainingPlanWeek | RETAIN | TrainingPlan (@belongsTo), TrainingPlanActivity (@hasMany), WeeklyTrainingPreferences (@hasOne), WeekPlanGeneration (@hasOne), WeeklyRunnerStatus (@hasOne), WeeklyTrainingContext (@hasOne), InjuryDetails (@hasOne), IllnessDetails (@hasOne), OtherCircumstanceDetails (@hasOne) | Individual week in a plan |
| TrainingPlanActivity | RETAIN | TrainingPlanWeek (@belongsTo), RunnerActivity (@belongsTo) | Individual planned activity in a plan week |
| SeasonPlanGeneration | RETAIN | TrainingPlan (@belongsTo), AITokenUsage (@hasOne) | Season plan generation record |
| WeekPlanGeneration | RETAIN | TrainingPlanWeek (@belongsTo), AITokenUsage (@hasOne) | Week plan generation record |
| AITokenUsage | RETAIN | User (@belongsTo) | Bedrock token consumption tracking |
| SMSMessageUsage | RETAIN | User (@belongsTo) | SMS usage tracking |
| TrainingPlanEvent | RETAIN | TrainingPlan (@belongsTo), RunnerActivity (@belongsTo optional), TrainingPlanDisruption (@hasMany) | Training plan calendar event (target race) |
| TrainingPlanDisruption | RETAIN | TrainingPlan (@belongsTo), TrainingPlanEvent (@belongsTo optional) | Disruption to a training plan |
| WeeklyRunnerStatus | RETAIN | None (referenced by TrainingPlanWeek @hasOne) | Weekly runner status (injury, illness, etc.) |
| WeeklyTrainingContext | RETAIN | None (referenced by TrainingPlanWeek @hasOne) | Weekly context for AI plan generation |
| InjuryDetails | RETAIN | None (referenced by TrainingPlanWeek @hasOne) | Injury information |
| IllnessDetails | RETAIN | None (referenced by TrainingPlanWeek @hasOne) | Illness information |
| OtherCircumstanceDetails | RETAIN | None (referenced by TrainingPlanWeek @hasOne) | Other disruption details |
| PromoCode | RETAIN | None | Promo code definition |
| PromoCodeRedemption | RETAIN | User (@belongsTo via index) | Redemption record — tied to User |
| ScheduledTask | RETAIN | None | Scheduled task record |

---

## Classification Summary

| Classification | Count | Notes |
|---------------|-------|-------|
| RETAIN | 36 | Runner/training scope — enter Gen 2 schema (SCHEMA-01) |
| REMOVE | 17 | Event/org/registration scope — excluded from Gen 2 schema (SCHEMA-06). Payout listed as REMOVE here but also in FLAG for developer confirmation |
| FLAG | 6 | Ambiguous — developer must verify before Phase 3 (Activity, Form, Image, File, MockUpData, Payout) |
| **Total** | **59 classified + 1 in both REMOVE and FLAG** | **60 @model types total** |

Note on count: Payout appears in both REMOVE (17) and FLAG (6) tables because it is likely REMOVE but requires developer confirmation — it is counted once in the grand total of 60.

---

## User Model Cleanup Note

The User model has @hasMany references to several REMOVE models. Phase 3 schema rewrite **must remove** these relation fields from the User type before the Gen 2 schema is finalized:

- `UserOrganizationEventJunction` — remove the @hasMany relation field from User
- `UserOrganizationWithRoles` — remove the @hasMany relation field from User
- `EventRegistrationOrder` — remove the @hasMany relation field from User
- `RegistrantData` — remove the @hasMany relation field from User

If Payout is classified REMOVE after developer verification, also remove any Payout @hasMany from User.

Failure to clean up these fields before Phase 3 will result in orphaned GSI references and AppSync resolver errors for the Gen 2 API.

---

## Key Links

- **AUDIT-04 → SCHEMA-01:** RETAIN models enter the Gen 2 TypeScript schema in Phase 3
- **AUDIT-04 → SCHEMA-06:** REMOVE models are excluded; their DynamoDB tables are not migrated
- **FLAG models → Phase 3 pre-work:** Developer must classify all 6 FLAG models before SCHEMA-01 planning begins
