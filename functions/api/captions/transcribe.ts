import { cfHandleTranscribeCaptions, type CfPagesContext } from '../../../src/server/cfHandlers';

export function onRequestPost(context: CfPagesContext) {
  return cfHandleTranscribeCaptions(context.request, context.env);
}
