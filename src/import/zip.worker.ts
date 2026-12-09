import { answerZipRequest, type ZipRequest } from './zip-core';

// Zip work off the page (spec D8): large archives would freeze it. One request at a time, in order.
self.onmessage = (event: MessageEvent<ZipRequest>) => {
  const { reply, transfer } = answerZipRequest(event.data);
  postMessage(reply, transfer);
};
