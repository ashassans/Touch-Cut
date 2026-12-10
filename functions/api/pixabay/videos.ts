import { cfHandlePixabayVideos, type CfPagesContext } from '../../../src/server/cfHandlers';

export function onRequestGet(context: CfPagesContext) {
  return cfHandlePixabayVideos(context.request, context.env);
}
