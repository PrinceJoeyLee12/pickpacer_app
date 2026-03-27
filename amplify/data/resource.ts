import { type ClientSchema, a, defineData } from '@aws-amplify/backend';

const schema = a.schema({

  // =====================================================================
  // EMBEDDED / REFERENCE TYPES (not @model — used as field types)
  // =====================================================================

  CompletionStatusType: a.enum(['COMPLETED', 'SKIPPED', 'MODIFIED']),

  // ViewPermission — embedded type stored as JSON in RunnerActivity.viewPermissions
  ViewPermission: a.model({
    userId: a.id(),
    permissionType: a.string(), // 'coach', 'admin', 'teammate'
  }),

  // RunnerActivityStatusMetadata — embedded type stored as JSON
  RunnerActivityStatusMetadata: a.model({
    activityType: a.string(),
    activitySubType: a.string(),
    easyRunPlanned: a.json(),
    workoutPlanned: a.json(),
    racePlanned: a.json(),
    crossTrainingPlanned: a.json(),
    restDayPlanned: a.json(),
  }),

  // =====================================================================
  // USER + BETA ACCESS
  // =====================================================================

  // User model — D-28: all REMOVE relation fields removed (no Event, Org, Registration relations)
  // D-27: owner-based auth + group auth for admin
  User: a.model({
    userSub: a.id(),
    firstName: a.string(),
    lastName: a.string(),
    fullName: a.string(),
    email: a.string(),
    password: a.string(), // only set during Cognito migration; never readable
    isEmailConfirmed: a.boolean(),
    passwordNeedsUpdate: a.boolean().default(false),
    birthDate: a.string(),
    phoneNumber: a.string(),
    about: a.string(),
    isPublic: a.boolean(),
    primaryAddress: a.json(),
    billingShippingAddress: a.json(),
    addresses: a.json(),
    // NOTE: profilePhoto removed — Image model is FLAG; avatar handled via presigned URL in Phase 7
    // REMOVED relations to REMOVE models per AUDIT-04 and D-28:
    // - UserOrganizationEventJunction (REMOVE)
    // - UserOrganizationWithRoles (REMOVE)
    // - EventRegistrationOrder (REMOVE)
    // - RegistrantData (REMOVE)
    // - Payout (REMOVE — flagged)
    // RETAIN relations:
    activeVdotId: a.id(),
    subscription: a.json(), // UserSubscription
    // Beta Access
    betaAccess: a.hasMany('BetaUserAccess', 'userId'),
    // Runner Activities
    runnerActivities: a.hasMany('RunnerActivity', 'userId'),
    vdotData: a.hasMany('VDOTData', 'userId'),
    coaches: a.hasMany('CoachingRelationship', 'coachId'),
    athletes: a.hasMany('CoachingRelationship', 'athleteId'),
    activityComments: a.hasMany('ActivityComment', 'userId'),
    // Training Plans
    trainingPlanSubscription: a.hasOne('TrainingPlanSubscription', 'userId'),
    trainingPlans: a.hasMany('TrainingPlan', 'userId'),
    // AI + SMS Usage
    tokenUsage: a.hasMany('AITokenUsage', 'userId'),
    smsMessageUsage: a.hasMany('SMSMessageUsage', 'userId'),
    // Garmin Integration
    garminCredentials: a.hasMany('GarminCredential', 'userId'),
    garminActivities: a.hasMany('GarminActivity', 'userId'),
    garminHealthData: a.hasMany('GarminHealthData', 'userId'),
    garminWorkoutSyncs: a.hasMany('GarminWorkoutSync', 'userId'),
    // Promo Codes
    promoCodeRedemptions: a.hasMany('PromoCodeRedemption', 'userId'),
  })
    .authorization(allow => [
      allow.owner(),
      allow.groups(['Admin']), // Admin has full access to all users
    ]),

  BetaUserAccess: a.model({
    userId: a.id(),
    featureName: a.string(),
    featureKey: a.string(),
    isActive: a.boolean().default(true),
    accessGrantedAt: a.datetime(),
    accessRevokedAt: a.datetime(),
    notes: a.string(),
    grantedBy: a.string(),
    createdAt: a.string(),
    updatedAt: a.string(),
    user: a.belongsTo('User', 'userId'),
  })
    .authorization(allow => [
      allow.owner(),
      allow.groups(['Admin']).to(['read', 'update', 'delete']),
    ]),

  // =====================================================================
  // RUNNER ACTIVITIES + SUBTYPES
  // =====================================================================

  RunnerActivity: a.model({
    userId: a.id(),
    date: a.datetime(),
    title: a.string(),
    notes: a.string(),
    type: a.string(), // 'activity', 'note', 'rest-day', 'reflection'
    subtype: a.string(), // 'easy-run', 'long-run', 'workout', 'cross-training', 'race'
    // Activity subtypes (one-to-one via @hasOne)
    raceActivity: a.hasOne('RaceActivity', 'activityId'),
    workoutActivity: a.hasOne('WorkoutActivity', 'activityId'),
    easyRunActivity: a.hasOne('EasyRunActivity', 'activityId'),
    crossTrainingActivity: a.hasOne('CrossTrainingActivity', 'activityId'),
    restDayActivity: a.hasOne('RestDayActivity', 'activityId'),
    noteActivity: a.hasOne('NoteActivity', 'activityId'),
    // Garmin
    garminActivities: a.hasMany('GarminActivity', 'activityId'),
    garminWorkoutSync: a.hasOne('GarminWorkoutSync', 'activityId'),
    // Metadata
    comments: a.hasMany('ActivityComment', 'activityId'),
    garminData: a.json(),
    stravaData: a.json(),
    isPublic: a.boolean().default(false),
    viewPermissions: a.json(), // ViewPermission[]
    // VDOT
    activeVdotReferenceId: a.id(),
    activeVdotReference: a.belongsTo('VDOTData', 'activeVdotReferenceId'),
    vdotCalculations: a.hasMany('VDOTData', 'activityId'),
    // Training plan links
    linkedTrainingEventId: a.id(),
    linkedTrainingEvent: a.belongsTo('TrainingPlanEvent', 'linkedTrainingEventId'),
    linkedTrainingActivityId: a.id(),
    linkedTrainingActivity: a.belongsTo('TrainingPlanActivity', 'linkedTrainingActivityId'),
    // Plan membership
    isPartOfTrainingPlan: a.boolean(),
    trainingPlanId: a.id(),
    trainingPlan: a.belongsTo('TrainingPlan', 'trainingPlanId'),
    // Planned source (slave activities link back to master)
    plannedSourceActivityId: a.id(),
    plannedSourceActivity: a.belongsTo('RunnerActivity', 'plannedSourceActivityId'),
    modifiedInstances: a.hasMany('RunnerActivity', 'plannedSourceActivityId'),
    // Status
    status: a.ref('CompletionStatusType'),
    statusMetadata: a.json(), // RunnerActivityStatusMetadata
    createdAt: a.datetime(),
    updatedAt: a.datetime(),
    user: a.belongsTo('User', 'userId'),
  })
    .authorization(allow => [
      allow.owner(),
      allow.groups(['Admin', 'Organizers']).to(['read']),
    ]),

  RaceActivity: a.model({
    activityId: a.id(),
    raceDistance: a.string(),
    customDistance: a.float(),
    customDistanceUnit: a.string(),
    warmupDistance: a.float(),
    warmupUnit: a.string(),
    cooldownDistance: a.float(),
    cooldownUnit: a.string(),
    actualTime: a.string(),
    equivalent: a.string(),
    raceResults: a.json(),
    avgHeartRate: a.integer(),
    maxHeartRate: a.integer(),
    pointsEarned: a.float(),
    pointsBased: a.string().default('modeThree'),
    plannedPacing: a.json(),
    postRaceRecoveryPlan: a.string(),
    impactOnTrainingPlan: a.string(),
    isTargetRace: a.boolean(),
    activity: a.belongsTo('RunnerActivity', 'activityId'),
  })
    .authorization(allow => [allow.owner()]),

  WorkoutActivity: a.model({
    activityId: a.id(),
    warmupDistance: a.float(),
    warmupUnit: a.string(),
    cooldownDistance: a.float(),
    cooldownUnit: a.string(),
    workoutSets: a.json(),
    nestedSetsMap: a.json(),
    totalDistance: a.float(),
    totalDistanceUnit: a.string(),
    perceivedEffort: a.integer(),
    avgHeartRate: a.integer(),
    maxHeartRate: a.integer(),
    elevation: a.float(),
    pointsEarned: a.float(),
    pointsBased: a.string(),
    activity: a.belongsTo('RunnerActivity', 'activityId'),
  })
    .authorization(allow => [allow.owner()]),

  EasyRunActivity: a.model({
    activityId: a.id(),
    distance: a.float(),
    distanceUnit: a.string(),
    duration: a.string(),
    plannedPaceMin: a.float(),
    plannedPaceMax: a.float(),
    actualPace: a.float(),
    isLongRun: a.boolean(),
    elevationGain: a.float(),
    avgHeartRate: a.integer(),
    maxHeartRate: a.integer(),
    perceivedEffort: a.integer(),
    pointsEarned: a.float(),
    pointsBased: a.string(),
    activity: a.belongsTo('RunnerActivity', 'activityId'),
  })
    .authorization(allow => [allow.owner()]),

  CrossTrainingActivity: a.model({
    activityId: a.id(),
    trainingType: a.string(),
    viewMode: a.string(),
    duration: a.float(),
    durationUnit: a.string(),
    effort: a.string(),
    warmupDistance: a.float(),
    warmupUnit: a.string(),
    cooldownDistance: a.float(),
    cooldownUnit: a.string(),
    workoutSets: a.json(),
    activity: a.belongsTo('RunnerActivity', 'activityId'),
  })
    .authorization(allow => [allow.owner()]),

  NoteActivity: a.model({
    activityId: a.id(),
    content: a.string(),
    activity: a.belongsTo('RunnerActivity', 'activityId'),
  })
    .authorization(allow => [allow.owner()]),

  RestDayActivity: a.model({
    activityId: a.id(),
    reason: a.string(),
    activity: a.belongsTo('RunnerActivity', 'activityId'),
  })
    .authorization(allow => [allow.owner()]),

  ActivityComment: a.model({
    activityId: a.id(),
    userId: a.id(),
    content: a.string(),
    createdAt: a.datetime(),
    user: a.belongsTo('User', 'userId'),
    activity: a.belongsTo('RunnerActivity', 'activityId'),
  })
    .authorization(allow => [allow.owner()]),

  // =====================================================================
  // VDOT + COACHING
  // =====================================================================

  VDOTData: a.model({
    userId: a.id(),
    activityId: a.id(),
    vdotScore: a.float(),
    estimatedVo2max: a.float(),
    racePredictor: a.json(),
    trainingZones: a.json(),
    createdAt: a.string(),
    updatedAt: a.string(),
    user: a.belongsTo('User', 'userId'),
    activity: a.belongsTo('RunnerActivity', 'activityId'),
  })
    .authorization(allow => [allow.owner()]),

  CoachingRelationship: a.model({
    athleteId: a.id(),
    coachId: a.id(),
    status: a.string(), // 'pending', 'approved', 'rejected'
    createdAt: a.datetime(),
    updatedAt: a.datetime(),
    athlete: a.belongsTo('User', 'athleteId'),
    coach: a.belongsTo('User', 'coachId'),
  })
    .authorization(allow => [
      allow.owner(),
      allow.groups(['Admin']).to(['read', 'update', 'delete']),
    ]),

  // =====================================================================
  // GARMIN INTEGRATION
  // =====================================================================

  GarminCredential: a.model({
    userId: a.id(),
    accessToken: a.string(), // encrypted, stored in Secrets Manager per SEC-03
    refreshToken: a.string(),
    accessTokenExpiry: a.datetime(),
    refreshTokenExpiry: a.datetime(),
    garminUserId: a.string(),
    createdAt: a.datetime(),
    updatedAt: a.datetime(),
    user: a.belongsTo('User', 'userId'),
  })
    .authorization(allow => [allow.owner()]),

  GarminActivity: a.model({
    userId: a.id(),
    activityId: a.id(), // links to RunnerActivity.activityId
    garminActivityId: a.string(),
    garminUploadId: a.string(),
    title: a.string(),
    startTime: a.datetime(),
    duration: a.float(),
    distance: a.float(),
    avgSpeed: a.float(),
    maxSpeed: a.float(),
    avgHeartRate: a.integer(),
    maxHeartRate: a.integer(),
    avgCadence: a.float(),
    maxCadence: a.float(),
    elevationGain: a.float(),
    elevationLoss: a.float(),
    trainingLoad: a.float(),
    calories: a.float(),
    rawJson: a.json(),
    createdAt: a.datetime(),
    user: a.belongsTo('User', 'userId'),
    activity: a.belongsTo('RunnerActivity', 'activityId'),
  })
    .authorization(allow => [allow.owner()]),

  GarminHealthData: a.model({
    userId: a.id(),
    date: a.date(),
    restingHeartRate: a.integer(),
    hrvStatus: a.string(),
    sleepScore: a.integer(),
    stressLevel: a.integer(),
    bodyBattery: a.integer(),
    rawJson: a.json(),
    createdAt: a.datetime(),
    user: a.belongsTo('User', 'userId'),
  })
    .authorization(allow => [allow.owner()]),

  GarminWorkoutSync: a.model({
    userId: a.id(),
    activityId: a.id(),
    garminWorkoutId: a.string(),
    workoutName: a.string(),
    syncStatus: a.string(), // 'pending', 'synced', 'failed'
    errorMessage: a.string(),
    syncedAt: a.datetime(),
    createdAt: a.datetime(),
    user: a.belongsTo('User', 'userId'),
    activity: a.belongsTo('RunnerActivity', 'activityId'),
  })
    .authorization(allow => [allow.owner()]),

  // =====================================================================
  // TRAINING PLAN — SUBSCRIPTION + PAYMENT
  // =====================================================================

  TrainingPlanSubscription: a.model({
    userId: a.id(),
    planType: a.string(), // 'monthly', 'annual', 'per_plan'
    status: a.string(), // 'active', 'cancelled', 'expired'
    currentPeriodStart: a.datetime(),
    currentPeriodEnd: a.datetime(),
    cancelAtPeriodEnd: a.boolean(),
    paymongoSubscriptionId: a.string(),
    createdAt: a.datetime(),
    updatedAt: a.datetime(),
    user: a.belongsTo('User', 'userId'),
    payments: a.hasMany('TrainingPlanSubscriptionPayment', 'subscriptionId'),
    trainingPlans: a.hasMany('TrainingPlan', 'subscriptionId'),
  })
    .authorization(allow => [allow.owner()]),

  TrainingPlanSubscriptionPayment: a.model({
    subscriptionId: a.id(),
    userId: a.id(),
    amount: a.integer(), // in cents
    currency: a.string(),
    paymongoPaymentId: a.string(),
    paymongoPaymentMethodId: a.string(),
    status: a.string(), // 'paid', 'failed', 'refunded'
    paidAt: a.datetime(),
    createdAt: a.datetime(),
    subscription: a.belongsTo('TrainingPlanSubscription', 'subscriptionId'),
    user: a.belongsTo('User', 'userId'),
  })
    .authorization(allow => [allow.owner()]),

  // =====================================================================
  // TRAINING PLAN — CORE + ATHLETE PROFILE
  // =====================================================================

  TrainingPlan: a.model({
    userId: a.id(),
    subscriptionId: a.id(),
    planName: a.string(),
    planType: a.string(), // 'season', 'week', 'custom'
    targetRaceDate: a.datetime(),
    targetRaceDistance: a.string(),
    currentVdot: a.float(),
    currentWeekNumber: a.integer(),
    totalWeeks: a.integer(),
    status: a.string(), // 'active', 'completed', 'paused', 'cancelled'
    goalDescription: a.string(),
    consent: a.json(), // TrainingPlanConsent embedded type
    generatedByAi: a.boolean().default(false),
    createdAt: a.datetime(),
    updatedAt: a.datetime(),
    user: a.belongsTo('User', 'userId'),
    subscription: a.belongsTo('TrainingPlanSubscription', 'subscriptionId'),
    athleteProfile: a.hasOne('TrainingPlanAthleteProfile', 'trainingPlanId'),
    weeks: a.hasMany('TrainingPlanWeek', 'trainingPlanId'),
    events: a.hasMany('TrainingPlanEvent', 'trainingPlanId'),
    activities: a.hasMany('RunnerActivity', 'trainingPlanId'),
    disruptions: a.hasMany('TrainingPlanDisruption', 'trainingPlanId'),
    seasonGeneration: a.hasOne('SeasonPlanGeneration', 'trainingPlanId'),
  })
    .authorization(allow => [allow.owner()]),

  TrainingPlanAthleteProfile: a.model({
    trainingPlanId: a.id(),
    currentVdot: a.float(),
    currentFitness: a.float(),
    currentFatigability: a.float(),
    trainingAge: a.integer(), // years
    baseTrainingLoad: a.integer(),
    injuryHistory: a.json(),
    raceHistory: a.json(),
    goalRaceDate: a.datetime(),
    goalRaceDistance: a.string(),
    weeklyAvailableHours: a.float(),
    preferredTrainingDays: a.string().array(),
    createdAt: a.datetime(),
    trainingPlan: a.belongsTo('TrainingPlan', 'trainingPlanId'),
  })
    .authorization(allow => [allow.owner()]),

  // =====================================================================
  // TRAINING PLAN — WEEK + WEEKLY PREFERENCES
  // =====================================================================

  WeeklyTrainingPreferences: a.model({
    trainingPlanId: a.id(),
    weekNumber: a.integer(),
    preferredEasyDay: a.string(), // day of week
    preferredLongRunDay: a.string(),
    maxDailyDurationMinutes: a.integer(),
    avoidWorkdays: a.boolean(),
    workSchedule: a.json(),
    createdAt: a.datetime(),
    trainingPlan: a.belongsTo('TrainingPlan', 'trainingPlanId'),
  })
    .authorization(allow => [allow.owner()]),

  TrainingPlanWeek: a.model({
    trainingPlanId: a.id(),
    weekNumber: a.integer().required(),
    startDate: a.date(),
    endDate: a.date(),
    status: a.string(), // 'upcoming', 'in_progress', 'completed'
    overallLoad: a.integer(),
    trainingFocus: a.string(),
    fatigue: a.float(),
    fitness: a.float(),
    form: a.float(),
    createdAt: a.datetime(),
    updatedAt: a.datetime(),
    activities: a.hasMany('TrainingPlanActivity', 'weekId'),
    preferences: a.hasOne('WeeklyTrainingPreferences', 'weekId'),
    planGeneration: a.hasOne('WeekPlanGeneration', 'weekId'),
    runnerStatus: a.hasOne('WeeklyRunnerStatus', 'weekId'),
    trainingContext: a.hasOne('WeeklyTrainingContext', 'weekId'),
    injuryDetails: a.hasOne('InjuryDetails', 'weekId'),
    illnessDetails: a.hasOne('IllnessDetails', 'weekId'),
    otherCircumstances: a.hasOne('OtherCircumstanceDetails', 'weekId'),
    trainingPlan: a.belongsTo('TrainingPlan', 'trainingPlanId'),
  })
    .authorization(allow => [allow.owner()]),

  // =====================================================================
  // TRAINING PLAN — ACTIVITY + EVENTS + DISRUPTIONS
  // =====================================================================

  TrainingPlanActivity: a.model({
    weekId: a.id(),
    activityId: a.id(),
    plannedDate: a.date(),
    activityType: a.string(),
    title: a.string(),
    plannedDuration: a.integer(), // minutes
    plannedDistance: a.float(),
    plannedPaceMin: a.float(),
    plannedPaceMax: a.float(),
    effort: a.string(),
    priority: a.integer(), // 1 = must-do, 2 = should-do, 3 = optional
    status: a.string(), // 'planned', 'completed', 'skipped', 'modified'
    actualData: a.json(), // filled in after activity is completed
    createdAt: a.datetime(),
    week: a.belongsTo('TrainingPlanWeek', 'weekId'),
    activity: a.belongsTo('RunnerActivity', 'activityId'),
  })
    .authorization(allow => [allow.owner()]),

  TrainingPlanEvent: a.model({
    trainingPlanId: a.id(),
    activityId: a.id(),
    eventName: a.string(),
    eventDate: a.datetime(),
    eventDistance: a.string(),
    eventType: a.string(), // 'A', 'B', 'C' race priority
    isPrimaryGoal: a.boolean(),
    recoveryDaysAfter: a.integer(),
    taperStrategy: a.string(),
    createdAt: a.datetime(),
    trainingPlan: a.belongsTo('TrainingPlan', 'trainingPlanId'),
    activity: a.belongsTo('RunnerActivity', 'activityId'),
  })
    .authorization(allow => [allow.owner()]),

  TrainingPlanDisruption: a.model({
    trainingPlanId: a.id(),
    eventId: a.id(), // links to TrainingPlanEvent.eventId
    disruptionType: a.string(), // 'injury', 'illness', 'travel', 'weather', 'other'
    startDate: a.date(),
    endDate: a.date(),
    description: a.string(),
    impactOnPlan: a.string(),
    adjustmentStrategy: a.string(),
    createdAt: a.datetime(),
    updatedAt: a.datetime(),
    trainingPlan: a.belongsTo('TrainingPlan', 'trainingPlanId'),
    event: a.belongsTo('TrainingPlanEvent', 'eventId'),
  })
    .authorization(allow => [allow.owner()]),

  // =====================================================================
  // TRAINING PLAN — WEEKLY STATUS + AI GENERATION LOGS
  // =====================================================================

  WeeklyRunnerStatus: a.model({
    weekId: a.id(),
    fatigue: a.float(),
    soreness: a.float(),
    sleepQuality: a.string(),
    stressLevel: a.string(),
    overallFeeling: a.string(), // 1-10
    notes: a.string(),
    createdAt: a.datetime(),
    week: a.belongsTo('TrainingPlanWeek', 'weekId'),
  })
    .authorization(allow => [allow.owner()]),

  WeeklyTrainingContext: a.model({
    weekId: a.id(),
    raceParticipation: a.string(), // 'none', 'completed', 'planned'
    raceDistance: a.string(),
    raceTime: a.string(),
    raceFeeling: a.string(),
    lifeStressors: a.string(),
    travelDays: a.integer(),
    adherencePercentage: a.float(),
    notes: a.string(),
    createdAt: a.datetime(),
    week: a.belongsTo('TrainingPlanWeek', 'weekId'),
  })
    .authorization(allow => [allow.owner()]),

  InjuryDetails: a.model({
    weekId: a.id(),
    injuryType: a.string(),
    affectedArea: a.string(),
    severity: a.string(), // 'mild', 'moderate', 'severe'
    startDate: a.date(),
    expectedRecoveryDays: a.integer(),
    treatmentPlan: a.string(),
    notes: a.string(),
    week: a.belongsTo('TrainingPlanWeek', 'weekId'),
  })
    .authorization(allow => [allow.owner()]),

  IllnessDetails: a.model({
    weekId: a.id(),
    illnessType: a.string(),
    symptoms: a.string(),
    severity: a.string(),
    startDate: a.date(),
    expectedRecoveryDays: a.integer(),
    notes: a.string(),
    week: a.belongsTo('TrainingPlanWeek', 'weekId'),
  })
    .authorization(allow => [allow.owner()]),

  OtherCircumstanceDetails: a.model({
    weekId: a.id(),
    circumstanceType: a.string(), // 'travel', 'work', 'family', 'other'
    description: a.string(),
    impactLevel: a.string(), // 'low', 'medium', 'high'
    startDate: a.date(),
    endDate: a.date(),
    notes: a.string(),
    week: a.belongsTo('TrainingPlanWeek', 'weekId'),
  })
    .authorization(allow => [allow.owner()]),

  // =====================================================================
  // AI PLAN GENERATION LOGS
  // =====================================================================

  SeasonPlanGeneration: a.model({
    trainingPlanId: a.id(),
    prompt: a.string(),
    response: a.string(),
    modelUsed: a.string(),
    tokenCount: a.integer(),
    generationStatus: a.string(), // 'pending', 'completed', 'failed'
    errorMessage: a.string(),
    createdAt: a.datetime(),
    completedAt: a.datetime(),
    trainingPlan: a.belongsTo('TrainingPlan', 'trainingPlanId'),
    tokenUsage: a.hasOne('AITokenUsage', 'seasonPlanGenId'),
  })
    .authorization(allow => [allow.owner()]),

  WeekPlanGeneration: a.model({
    weekId: a.id(),
    weekNumber: a.integer(),
    prompt: a.string(),
    response: a.string(),
    modelUsed: a.string(),
    tokenCount: a.integer(),
    generationStatus: a.string(),
    errorMessage: a.string(),
    createdAt: a.datetime(),
    completedAt: a.datetime(),
    week: a.belongsTo('TrainingPlanWeek', 'weekId'),
    tokenUsage: a.hasOne('AITokenUsage', 'weekPlanGenId'),
  })
    .authorization(allow => [allow.owner()]),

  // =====================================================================
  // AI + SMS USAGE TRACKING
  // =====================================================================

  AITokenUsage: a.model({
    userId: a.id(),
    seasonPlanGenId: a.id(),
    weekPlanGenId: a.id(),
    modelUsed: a.string(),
    promptTokens: a.integer(),
    completionTokens: a.integer(),
    totalTokens: a.integer(),
    costUsd: a.float(),
    generationType: a.string(), // 'season_plan' | 'week_plan' | 'chat'
    createdAt: a.datetime(),
    user: a.belongsTo('User', 'userId'),
    seasonPlanGen: a.belongsTo('SeasonPlanGeneration', 'seasonPlanGenId'),
    weekPlanGen: a.belongsTo('WeekPlanGeneration', 'weekPlanGenId'),
  })
    .authorization(allow => [
      allow.owner(),
      allow.groups(['Admin']).to(['read']),
    ]),

  SMSMessageUsage: a.model({
    userId: a.id(),
    recipientPhone: a.string(),
    messageType: a.string(), // 'plan_generated', 'workout_reminder', 'race_day'
    providerMessageId: a.string(),
    status: a.string(), // 'sent', 'delivered', 'failed'
    costUsd: a.float(),
    sentAt: a.datetime(),
    createdAt: a.datetime(),
    user: a.belongsTo('User', 'userId'),
  })
    .authorization(allow => [
      allow.owner(),
      allow.groups(['Admin']).to(['read']),
    ]),

  // =====================================================================
  // PROMO CODES
  // =====================================================================

  PromoCode: a.model({
    code: a.string().required(),
    discountType: a.string(), // 'percentage' | 'fixed_amount'
    discountValue: a.integer(), // percentage (e.g. 20) or cents (e.g. 1500 = $15)
    currency: a.string(),
    maxUses: a.integer(),
    currentUses: a.integer().default(0),
    validFrom: a.datetime(),
    validUntil: a.datetime(),
    applicablePlanTypes: a.string().array(), // ['monthly', 'annual', 'per_plan']
    isActive: a.boolean().default(true),
    createdAt: a.datetime(),
    updatedAt: a.datetime(),
  })
    .authorization(allow => [
      allow.groups(['Admin']).to(['create', 'update', 'delete']),
      allow.publicApiKey().to(['read']), // anyone can see promo code if they have it
    ]),

  PromoCodeRedemption: a.model({
    userId: a.id(),
    promoCodeId: a.id(),
    subscriptionId: a.id(),
    discountApplied: a.integer(),
    currency: a.string(),
    redeemedAt: a.datetime(),
    createdAt: a.datetime(),
    user: a.belongsTo('User', 'userId'),
    promoCode: a.belongsTo('PromoCode', 'promoCodeId'),
  })
    .authorization(allow => [
      allow.owner(),
      allow.groups(['Admin']).to(['read']),
    ]),

  // =====================================================================
  // SCHEDULED TASKS
  // =====================================================================

  ScheduledTask: a.model({
    taskType: a.string(), // 'send_reminder', 'check_subscription', 'sync_garmin', etc.
    targetUserId: a.id(),
    scheduledFor: a.datetime(),
    status: a.string(), // 'pending', 'processing', 'completed', 'failed'
    payload: a.json(),
    result: a.json(),
    attempts: a.integer().default(0),
    lastAttemptAt: a.datetime(),
    errorMessage: a.string(),
    createdAt: a.datetime(),
    updatedAt: a.datetime(),
  })
    .authorization(allow => [
      allow.groups(['Admin']).to(['create', 'read', 'update', 'delete']),
      allow.owner().to(['read']),
    ]),
});

export type Schema = ClientSchema<typeof schema>;
export const data = defineData({ schema });
