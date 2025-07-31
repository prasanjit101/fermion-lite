import * as mediasoup from "mediasoup";
import type { types } from "mediasoup";

let worker: types.Worker;
let router: types.Router;

const workerSettings: types.WorkerSettings<any> = {
  logLevel: 'warn',
  rtcMinPort: 10000,
  rtcMaxPort: 10100
};

const routerOptions: { mediaCodecs: types.RtpCodecCapability[] } = {
  mediaCodecs: [
    {
      kind: 'audio',
      mimeType: 'audio/opus',
      clockRate: 48000,
      channels: 2
    },
    {
      kind: 'video',
      mimeType: 'video/VP8',
      clockRate: 90000
    },
    {
      kind: 'video',
      mimeType: 'video/H264',
      clockRate: 90000,
      parameters: {
        'packetization-mode': 1,
        'profile-level-id': '42e01f',
        'level-asymmetry-allowed': 1
      }
    }
  ]
};

const createWorker = async () => {
  worker = await mediasoup.createWorker(workerSettings);
  worker.on('died', () => {
    console.error('MediaSoup worker has died');
  });

  router = await worker.createRouter({ mediaCodecs: routerOptions.mediaCodecs });
};

export {
  createWorker,
  router,
  worker,
}