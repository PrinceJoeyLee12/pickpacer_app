import { logger } from '/opt/utils/logger';

/**
 * Analyze recent training history from selected items
 */
export function analyzeRecentTrainingHistory(recentTrainingHistory: any): any {
  // Placeholder - returns the history analysis structure
  // In source, this parses selectedItems and returns training history analysis
  return recentTrainingHistory || {};
}

/**
 * Analyze weekly mileage based on experience level
 */
export function analyzeWeeklyMileage(
  experienceLevel: string,
  currentMileage: number
): { range: { min: number; max: number }; recommendedBuild: number } {
  // Experience level mileage ranges based on Jack Daniel's formula
  const mileageRanges: Record<string, { range: { min: number; max: number }; recommendedBuild: number }> = {
    BEGINNER: { range: { min: 20, max: 40 }, recommendedBuild: 5 },
    INTERMEDIATE: { range: { min: 40, max: 60 }, recommendedBuild: 8 },
    ADVANCED: { range: { min: 60, max: 100 }, recommendedBuild: 10 },
    ELITE: { range: { min: 100, max: 160 }, recommendedBuild: 12 },
  };

  const levelKey = experienceLevel?.toUpperCase() || 'INTERMEDIATE';
  return mileageRanges[levelKey] || mileageRanges.INTERMEDIATE;
}
