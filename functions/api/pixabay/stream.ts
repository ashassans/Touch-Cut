import { cfHandlePixabayStream, type CfPagesContext } from '../../../src/server/cfHandlers';

export function onRequest(context: CfPagesContext) {
  return cfHandlePixabayStream(context.request);
}
