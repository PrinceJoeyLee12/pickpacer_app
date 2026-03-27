import { logger } from '/opt/utils/logger';

export interface AnalyzedEvent {
  name: string;
  date: string;
  distance?: string;
}

/**
 * Analyze planned events to extract primary and secondary races
 */
export function analyzePlannedEvents(events: AnalyzedEvent[]): {
  primaryRace: AnalyzedEvent | null;
  secondaryRaces: AnalyzedEvent[];
} {
  if (!events || events.length === 0) {
    return { primaryRace: null, secondaryRaces: [] };
  }

  const sortedEvents = [...events].sort((a, b) => {
    const dateA = new Date(a.date || '1970-01-01').getTime();
    const dateB = new Date(b.date || '1970-01-01').getTime();
    return dateA - dateB;
  });

  return {
    primaryRace: sortedEvents[0] || null,
    secondaryRaces: sortedEvents.slice(1),
  };
}
