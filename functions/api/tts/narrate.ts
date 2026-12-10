import { cfHandleNarrateTts, type CfPagesContext } from '../../../src/server/cfHandlers';

export function onRequestPost(context: CfPagesContext) {
  return cfHandleNarrateTts(context.request, context.env);
}
