import { spawn, ChildProcess } from 'child_process';
import type { types } from 'mediasoup';
import fs from 'fs';
import path from 'path';
import ffmpeg from 'ffmpeg-static';
import dgram from 'dgram';
import type { AddressInfo } from 'net';

// Helper to grab an available UDP port from the OS
const getFreeUdpPort = async (): Promise<number> => {
  return new Promise((resolve, reject) => {
    const sock = dgram.createSocket('udp4');
    // Bind to 0 to let the OS pick an available port
    sock.bind(0, () => {
      const address = sock.address() as AddressInfo;
      sock.close(() => resolve(address.port));
    });
    sock.on('error', (err) => {
      sock.close();
      reject(err);
    });
  });
};

const hlsPath = path.join(process.cwd(), 'public', 'hls');

if (!fs.existsSync(hlsPath)) {
  fs.mkdirSync(hlsPath, { recursive: true });
}

const recorders = new Map<string, Map<string, { process: ChildProcess, transport: types.PlainTransport }>>();

export const getProducers = (roomId: string) => {
  const roomRecorders = recorders.get(roomId);
  if (roomRecorders) {
    return Array.from(roomRecorders.keys());
  }
  return [];
}

export const stopHlsRecorder = (roomId: string, producerId: string) => {
  const roomRecorders = recorders.get(roomId);
  if (roomRecorders) {
    const recorder = roomRecorders.get(producerId);
    if (recorder) {
      recorder.process.kill('SIGINT');
      recorder.transport.close();
          roomRecorders.delete(producerId);
          if (roomRecorders.size === 0) {
              recorders.delete(roomId);
          }
          console.log(`HLS recorder stopped for room ${roomId}, producer ${producerId}`);
        }
    }
}

export const startHlsRecorder = async (router: types.Router, videoProducer: types.Producer, audioProducer: types.Producer | undefined, roomId: string) => {
  const producerId = videoProducer.id;
  let roomRecorders = recorders.get(roomId);
  if (roomRecorders && roomRecorders.has(producerId)) {
    return;
  }

  const roomHlsPath = path.join(hlsPath, roomId, producerId);
  if (!fs.existsSync(roomHlsPath)) {
    fs.mkdirSync(roomHlsPath, { recursive: true });
  }

  // Create PlainTransport with specific port range to avoid conflicts
  const transport = await router.createPlainTransport({
    listenIp: '127.0.0.1',
    rtcpMux: false,
    comedia: false,
    enableSrtp: false,
  });

  const videoConsumer = await transport.consume({
    producerId: videoProducer.id,
    rtpCapabilities: router.rtpCapabilities,
    paused: true,
  });

  let audioConsumer: types.Consumer | undefined;
  if (audioProducer) {
    audioConsumer = await transport.consume({
        producerId: audioProducer.id,
        rtpCapabilities: router.rtpCapabilities,
        paused: true,
    });
  } else {
    console.log(`No audio producer found for room ${roomId}`);
  }

  // Connect transport to localhost (FFmpeg will connect to these ports)
  // Choose distinct RTP/RTCP ports for FFmpeg to listen on to avoid clashes with
  // the ports already bound by the PlainTransport itself.
  const videoRtpPort = await getFreeUdpPort();
  const videoRtcpPort = videoRtpPort + 1; // Conventional RTCP = RTP + 1

  await transport.connect({
    ip: '127.0.0.1',
    port: videoRtpPort,
    rtcpPort: videoRtcpPort,
  });

  const sdp = createSdp('127.0.0.1', videoRtpPort, videoConsumer, audioConsumer);
  const sdpFilePath = path.join(roomHlsPath, 'stream.sdp');
  fs.writeFileSync(sdpFilePath, sdp);

  // Build FFmpeg arguments dynamically so that we only include audio options when an
  // actual audio stream is present. This avoids warnings such as:
  // "Codec AVOption b ... has not been used for any stream" when there is no audio.
  const ffmpegArgs = [
    '-protocol_whitelist', 'file,udp,rtp',
    '-i', sdpFilePath,
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-tune', 'zerolatency',
    '-pix_fmt', 'yuv420p',
    // Instruct the encoder to insert a key-frame every 2 seconds (assuming
    // ~30 fps) and never rely on scene-change detection. HLS needs key-frames
    // at segment boundaries; without them FFmpeg will delay segment creation
    // which prevents the playlist from appearing in time for the viewer.
    '-g', '60',          // GOP size = 2 s @ 30 fps
    '-keyint_min', '60', // minimum distance between key-frames
    '-sc_threshold', '0',// disable scene-change triggered key-frames
    '-force_key_frames', 'expr:gte(t,n_forced*2)', // force every 2 s
  ];

  if (audioConsumer) {
    // Encode the incoming audio to AAC when an audio stream is present.
    ffmpegArgs.push('-c:a', 'aac', '-b:a', '128k');
  } else {
    // Disable audio completely when the SDP does not contain an audio stream.
    ffmpegArgs.push('-an');
  }

  ffmpegArgs.push(
    '-f', 'hls',
    '-hls_time', '4',
    '-hls_list_size', '5',
    '-hls_flags', 'delete_segments',
    '-hls_segment_filename', path.join(roomHlsPath, 'segment_%03d.ts'),
    path.join(roomHlsPath, 'index.m3u8'),
  );

  console.log(`ffmpeg command: ${ffmpeg} ${ffmpegArgs.join(' ')}`);
  console.log(`Transport ports - RTP: ${transport.tuple.localPort}`);

  const ffmpegProcess = spawn(ffmpeg!, ffmpegArgs);
  if (!roomRecorders) recorders.set(roomId, roomRecorders = new Map());
  roomRecorders.set(producerId, { process: ffmpegProcess, transport });

  ffmpegProcess.stdout.on('data', (data) => console.log(`ffmpeg stdout: ${data}`));
  ffmpegProcess.stderr.on('data', (data) => console.error(`ffmpeg stderr: ${data}`));

  ffmpegProcess.on('close', (code) => {
    console.log(`ffmpeg process for room ${roomId} exited with code ${code}`);
    transport.close();
    recorders.delete(roomId);
  });

  // Resume consumers after FFmpeg process is started
  await videoConsumer.resume();
  if (audioConsumer) {
    await audioConsumer.resume();
  }

  // Ensure FFmpeg receives a keyframe right away. Without this, the first
  // packets it gets might be inter-frames, which it discards and logs
  // "Keyframe missing", preventing the HLS playlist from being generated.
  await videoConsumer.requestKeyFrame();
  if (audioConsumer) {
    await audioConsumer.requestKeyFrame();
  }
};

const createSdp = (
  ip: string,
  port: number,
  videoConsumer: types.Consumer,
  audioConsumer?: types.Consumer
) => {
  const videoRtpParameters = videoConsumer.rtpParameters;
  const videoCodec = videoRtpParameters.codecs[0];
  const videoPayloadType = videoCodec.payloadType;

  let sdp = `v=0\r
o=- 0 0 IN IP4 127.0.0.1\r
s=FFmpeg\r
c=IN IP4 ${ip}\r
t=0 0\r
m=video ${port} RTP/AVP ${videoPayloadType}\r
a=rtpmap:${videoPayloadType} ${videoCodec.mimeType.split('/')[1]}/${videoCodec.clockRate}\r
a=recvonly\r
`;

  if (audioConsumer) {
    const audioRtpParameters = audioConsumer.rtpParameters;
    const audioCodec = audioRtpParameters.codecs[0];
    const audioPayloadType = audioCodec.payloadType;

    // Audio shares the same RTP destination port when using a single PlainTransport.
    sdp += `m=audio ${port} RTP/AVP ${audioPayloadType}\r
a=rtpmap:${audioPayloadType} ${audioCodec.mimeType.split('/')[1]}/${audioCodec.clockRate}${audioCodec.channels ? '/' + audioCodec.channels : ''}\r
a=recvonly\r
`;
  }

  return sdp;
};