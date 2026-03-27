/**
 * Resolver dispatcher for aiBatchResultProcessor
 * Routes to processAllBatches action
 */

import { processAllBatches } from './logic/processAllBatches';

export async function resolver(
  ctx: any,
  options: { action?: string; data?: any }
): Promise<any> {
  const { action } = options || {};

  if (action === 'processAllBatches') {
    return processAllBatches(ctx, options.data || {});
  }

  throw new Error(`Unknown action: ${action}`);
}
