/**
 * Build AI instruction prompt for season-level training plan
 * Migrated from buildSeasonPlanPrompt.js
 */

import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone';
import { logger } from '/opt/utils/logger';
import { analyzeRecentTrainingHistory, analyzeWeeklyMileage } from '../helper/utils/runnerProfileHelpers';
import { analyzePlannedEvents } from '../helper/utils/raceAnalysisHelpers';
import { calculateWeeksBetween, getSeasonWeekRanges } from '../helper/utils/dateHelpers';
import { buildSeasonPlanPrompt as buildPrompt } from '../helper/utils/promptBuilderHelpers';

dayjs.extend(timezone);

export interface BuildSeasonPlanPromptOptions {
  trainingPlanId: string;
  athleteProfileId: string;
  seasonPlanGenerationId: string;
  subscriptionId: string;
}

export async function buildSeasonPlanPrompt(
  ctx: any,
  data: any,
  dbIds: BuildSeasonPlanPromptOptions
): Promise<{ success: boolean; prompt: string; metadata: Record<string, unknown>; error?: string }> {
  try {
    logger.info(ctx, 'Building season plan prompt...');

    const {
      plannedEvents = {},
      runnerBackground = {},
      runnerInfo = {},
      currentFitness = {},
      recentTrainingHistory = {},
      trainingPaces = {},
      generatedFromTimezone = 'Asia/Manila',
      forceDate = null,
    } = data;

    const timezoneVal = generatedFromTimezone;

    if (forceDate) {
      logger.info(ctx, `[ADMIN] Using forced date override: ${forceDate}`);
    }

    if (!runnerBackground.experienceLevel) {
      throw new Error('Experience level is required');
    }

    if (!plannedEvents.events || !Array.isArray(plannedEvents.events)) {
      throw new Error('Planned events must be provided as an array');
    }

    // Step 1: Analyze recent training history
    logger.info(ctx, 'Analyzing recent training history...');
    const trainingHistoryAnalysis = analyzeRecentTrainingHistory(recentTrainingHistory);
    if (!trainingHistoryAnalysis) {
      throw new Error('Failed to analyze training history');
    }
    logger.info(ctx, 'Training history analysis completed');

    // Step 2: Analyze planned events
    logger.info(ctx, 'Analyzing planned events...');
    const eventAnalysis = analyzePlannedEvents(plannedEvents.events);
    if (!eventAnalysis) {
      throw new Error('Failed to analyze planned events');
    }
    logger.info(ctx, `Event analysis completed. Primary race: ${eventAnalysis.primaryRace?.name || 'None'}`);

    // Step 3: Calculate available training weeks
    logger.info(ctx, 'Calculating available training weeks...');
    const today = forceDate ? dayjs.tz(forceDate, 'YYYY-MM-DD', timezoneVal) : dayjs.tz(timezoneVal);

    let targetDate;
    if (eventAnalysis.primaryRace && eventAnalysis.primaryRace.date) {
      targetDate = dayjs.tz(eventAnalysis.primaryRace.date, timezoneVal);
      logger.info(ctx, `Target date from primary race: ${targetDate.format('YYYY-MM-DD')}`);
    } else {
      targetDate = dayjs(today).add(24, 'weeks');
      logger.info(ctx, 'No primary race found, defaulting to 24 weeks');
    }

    if (targetDate.isSameOrBefore(today, 'day')) {
      throw new Error('Target race date must be in the future');
    }

    const totalWeeksAvailable = calculateWeeksBetween(today.toDate(), targetDate.toDate());
    logger.info(ctx, `Total weeks available: ${totalWeeksAvailable}`);

    // Calculate season week ranges
    logger.info(ctx, 'Calculating season week ranges...');
    const seasonWeekRanges = getSeasonWeekRanges(totalWeeksAvailable, forceDate);
    if (!seasonWeekRanges || seasonWeekRanges.length === 0) {
      throw new Error('Failed to calculate season week ranges');
    }
    logger.info(ctx, `Season week ranges calculated: ${seasonWeekRanges.length} weeks`);

    // Step 4: Analyze weekly mileage
    logger.info(ctx, 'Analyzing weekly mileage...');
    const currentMileage = runnerBackground.weeklyMileage || 0;
    const mileageAnalysis = analyzeWeeklyMileage(runnerBackground.experienceLevel, Number(currentMileage));
    if (!mileageAnalysis) {
      throw new Error('Failed to analyze weekly mileage');
    }
    logger.info(
      ctx,
      `Mileage analysis completed. Current: ${currentMileage}km, Range: ${mileageAnalysis.range?.min}-${mileageAnalysis.range?.max}km`
    );

    // Compile data for prompt generation
    const seasonPlanData = {
      runnerProfile: {
        runnerInfo: runnerInfo || {},
        runnerBackground: runnerBackground || {},
        currentFitness: currentFitness || {},
        trainingPaces: trainingPaces || {},
      },
      trainingHistoryAnalysis,
      eventAnalysis,
      mileageAnalysis,
      totalWeeksAvailable,
      seasonWeekRanges,
      dbIds,
    };

    if (!seasonPlanData.runnerProfile || !seasonPlanData.trainingHistoryAnalysis) {
      throw new Error('Missing critical data for prompt generation');
    }

    // Build the AI prompt
    logger.info(ctx, 'Building AI prompt...');
    const aiPrompt = buildPrompt(seasonPlanData, timezoneVal);

    if (!aiPrompt || typeof aiPrompt !== 'string' || aiPrompt.length === 0) {
      throw new Error('Failed to build AI prompt');
    }

    logger.info(ctx, `AI prompt generated successfully (${aiPrompt.length} characters)`);

    return {
      success: true,
      prompt: aiPrompt,
      metadata: {
        totalWeeks: totalWeeksAvailable,
        primaryRace: eventAnalysis.primaryRace || null,
        hasSecondaryRaces: (eventAnalysis.secondaryRaces || []).length > 0,
        experienceLevel: runnerBackground.experienceLevel,
        vdotScore: currentFitness.vdot || null,
        ...dbIds,
      },
    };
  } catch (error: any) {
    logger.error(ctx, 'Error generating season plan prompt:', error);
    throw error;
  }
}
