/**
 * Build the actual season plan prompt string from seasonPlanData
 * This is the core AI prompt construction following Jack Daniel's Running Formula
 */
export function buildSeasonPlanPrompt(seasonPlanData: any, timezone: string): string {
  const {
    runnerProfile,
    trainingHistoryAnalysis,
    eventAnalysis,
    mileageAnalysis,
    totalWeeksAvailable,
    seasonWeekRanges,
  } = seasonPlanData;

  const primaryRace = eventAnalysis?.primaryRace;
  const targetDate = primaryRace?.date || 'TBD';
  const raceName = primaryRace?.name || 'General Training';
  const experienceLevel = runnerProfile?.runnerBackground?.experienceLevel || 'INTERMEDIATE';

  // Build the prompt following Jack Daniel's methodology
  const prompt = `You are an AI coaching assistant using Jack Daniel's Running Formula (VDOT system).

## ATHLETE PROFILE
Experience Level: ${experienceLevel}
Current Weekly Mileage: ${runnerProfile?.runnerBackground?.weeklyMileage || 30} km
VDOT Score: ${runnerProfile?.currentFitness?.vdot || 'N/A'}

## TRAINING GOAL
Target Race: ${raceName}
Target Date: ${targetDate}
Training Duration: ${totalWeeksAvailable} weeks

## TRAINING ZONES (Jack Daniel's)
Easy/Recovery: 65-79% of max heart rate (aerobic base building)
Aerobic/Threshold: 79-88% of max heart rate (lactate threshold)
Interval Training: 95-100% of max heart rate (VO2max development)
Repetition Training: Speed work (800m to 1200m repeats at 5K race pace)

## WEEKLY STRUCTURE
${seasonWeekRanges
  .map(
    (week: any, i: number) =>
      `Week ${i + 1} (${week.startDate} to ${week.endDate}): Build phase`
  )
  .join('\n')}

## INSTRUCTIONS
Generate a comprehensive season training plan with:
1. Weekly mileage progression following Jack Daniel's formula
2. At least one quality session per week (interval, tempo, or threshold work)
3. Easy recovery days between hard sessions
4. Long run on weekends with appropriate distance
5. Proper periodization with base, build, and peak phases

Return the plan as a JSON object with the following structure:
{
  "weeklyMileageProgression": {
    "weekByWeek": [
      {
        "week": 1,
        "startDate": "YYYY-MM-DD",
        "endDate": "YYYY-MM-DD",
        "totalMileage": number,
        "easyDays": ["Monday", "Wednesday"],
        "qualityDays": ["Friday"],
        "longRunDay": "Sunday",
        "description": "week focus and key workouts"
      }
    ]
  },
  "runnerOverview": "2-3 sentence summary of the training approach",
  "keyPhases": ["base", "build", "peak", "taper"]
}`;

  return prompt;
}
