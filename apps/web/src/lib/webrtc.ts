import { io, Socket } from "socket.io-client";
import { types } from "mediasoup-client";

class WebRTCClient {
  private socket: Socket;
  private device: types.Device | null = null;
  private sendTransport: types.Transport | null = null;
  private recvTransport: types.Transport | null = null;
  private producers: Map<string, types.Producer> = new Map();
  private consumers: Map<string, types.Consumer> = new Map();
  private localStream: MediaStream | null = null;
  private roomId: string | null = null;
  private isConnected: boolean = false;

  constructor() {
    this.socket = io("http://localhost:3001", {
      transports: ['polling', 'websocket'],
      timeout: 20000,
      forceNew: true,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 5
    });

    this.socket.on("connect", () => {
      console.log("Connected to signaling server");
      this.isConnected = true;
    });

    this.socket.on("disconnect", () => {
      console.log("Disconnected from signaling server");
      this.isConnected = false;
    });

    this.socket.on("connect_error", (error) => {
      console.error("Connection error:", error);
      this.isConnected = false;
    });

    this.socket.on("other-users", (otherUserIds: string[]) => {
      console.log("Other users in room:", otherUserIds);
      otherUserIds.forEach((userId) => {
        this.consumeAll(userId);
      });
    });

    this.socket.on("new-producer", (data: { socketId: string; producerId: string; kind: "audio" | "video" }) => {
      console.log("New producer joined:", data);
      if (this.recvTransport && data.socketId !== this.socket.id) {
        this.socket.emit("consume", {
          transportId: this.recvTransport.id,
          producerId: data.producerId,
          rtpCapabilities: this.device?.rtpCapabilities,
        });
      }
    });

    this.socket.on(
      "consumer-created",
      async (data: {
        id: string;
        producerId: string;
        kind: "audio" | "video";
        rtpParameters: types.RtpParameters;
      }) => {
        if (!this.recvTransport) return;
        try {
          const consumer = await this.recvTransport.consume(data);
          this.consumers.set(consumer.id, consumer);

          const { track } = consumer;
          const stream = new MediaStream([track]);

          // Create or get the remote video container
          let remoteVideosContainer = document.getElementById("remote-videos");
          if (!remoteVideosContainer) {
            remoteVideosContainer = document.createElement("div");
            remoteVideosContainer.id = "remote-videos";
            remoteVideosContainer.style.display = "flex";
            remoteVideosContainer.style.flexWrap = "wrap";
            remoteVideosContainer.style.gap = "10px";
            document.body.appendChild(remoteVideosContainer);
          }

          if (data.kind === "video") {
            const remoteVideo = document.createElement("video");
            remoteVideo.srcObject = stream;
            remoteVideo.autoplay = true;
            remoteVideo.playsInline = true;
            remoteVideo.muted = false;
            remoteVideo.style.width = "300px";
            remoteVideo.style.height = "200px";
            remoteVideo.style.border = "1px solid #ccc";
            remoteVideo.style.borderRadius = "8px";
            remoteVideo.id = `remote-video-${data.producerId}`;
            remoteVideosContainer.appendChild(remoteVideo);
          } else if (data.kind === "audio") {
            const remoteAudio = document.createElement("audio");
            remoteAudio.srcObject = stream;
            remoteAudio.autoplay = true;
            remoteAudio.id = `remote-audio-${data.producerId}`;
            remoteVideosContainer.appendChild(remoteAudio);
          }
        } catch (error) {
          console.error("Error creating consumer:", error);
        }
      }
    );
  }

  isSocketConnected(): boolean {
    return this.isConnected && this.socket.connected;
  }

  setLocalStream(stream: MediaStream) {
    this.localStream = stream;
  }

  async createRoom(): Promise<void> {
    if (!this.isSocketConnected()) {
      throw new Error("Not connected to server");
    }

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error("Room creation timeout"));
      }, 10000);

      this.socket.emit("createRoom", () => {
        clearTimeout(timeout);
        this.roomId = "main_room";
        console.log("Room created/joined:", this.roomId);
        resolve();
      });
    });
  }

  async joinRoom(): Promise<void> {
    if (!this.isSocketConnected()) {
      throw new Error("Not connected to server");
    }

    this.roomId = "main_room";
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error("Room join timeout"));
      }, 10000);

      this.socket.emit("joinRoom", async (rtpCapabilities: types.RtpCapabilities) => {
        try {
          clearTimeout(timeout);
          console.log("Joined room:", this.roomId);
          console.log("RTP Capabilities received:", rtpCapabilities);

          this.device = new types.Device();
          await this.device.load({ routerRtpCapabilities: rtpCapabilities });
          await this.createSendTransport();
          await this.createRecvTransport();

          // Only produce if we have a local stream
          if (this.localStream) {
            await this.produce();
          }

          resolve();
        } catch (error) {
          console.error("Error joining room:", error);
          reject(error);
        }
      });
    });
  }

  private async createSendTransport() {
    return new Promise<void>((resolve, reject) => {
      this.socket.emit("create-transport", (params: types.TransportOptions) => {
        try {
          this.sendTransport = this.device!.createSendTransport(params);

          this.sendTransport.on(
            "connect",
            async ({ dtlsParameters }: { dtlsParameters: types.DtlsParameters }, callback, errback) => {
              try {
                this.socket.emit(
                  "connect-transport",
                  { transportId: this.sendTransport?.id, dtlsParameters },
                  () => {
                    callback();
                  }
                );
              } catch (error) {
                errback(error as Error);
              }
            }
          );

          this.sendTransport.on(
            "produce",
            async (
              parameters: { kind: string; rtpParameters: types.RtpParameters },
              callback,
              errback
            ) => {
              try {
                this.socket.emit(
                  "produce",
                  {
                    transportId: this.sendTransport?.id,
                    kind: parameters.kind as "audio" | "video",
                    rtpParameters: parameters.rtpParameters,
                  },
                  (data: { id: string }) => {
                    callback({ id: data.id });
                  }
                );
              } catch (error) {
                errback(error as Error);
              }
            }
          );

          resolve();
        } catch (error) {
          reject(error);
        }
      });
    });
  }

  private async createRecvTransport() {
    return new Promise<void>((resolve, reject) => {
      this.socket.emit("create-transport", (params: types.TransportOptions) => {
        try {
          this.recvTransport = this.device!.createRecvTransport(params);

          this.recvTransport.on(
            "connect",
            ({ dtlsParameters }: { dtlsParameters: types.DtlsParameters }, callback, errback) => {
              try {
                this.socket.emit(
                  "connect-transport",
                  { transportId: this.recvTransport?.id, dtlsParameters },
                  () => {
                    callback();
                  }
                );
              } catch (error) {
                errback(error as Error);
              }
            }
          );

          resolve();
        } catch (error) {
          reject(error);
        }
      });
    });
  }

  private async produce() {
    if (!this.localStream || !this.sendTransport) {
      console.log("Cannot produce: missing local stream or send transport");
      return;
    }

    const videoTrack = this.localStream.getVideoTracks()[0];
    const audioTrack = this.localStream.getAudioTracks()[0];

    // Check if we already have producers to avoid duplicates
    const hasVideoProducer = Array.from(this.producers.values()).some(p => p.kind === 'video');
    const hasAudioProducer = Array.from(this.producers.values()).some(p => p.kind === 'audio');

    try {
      if (videoTrack && !hasVideoProducer) {
        console.log("Creating video producer");
        const videoProducer = await this.sendTransport.produce({ track: videoTrack });
        this.producers.set(videoProducer.id, videoProducer);
        console.log("Video producer created:", videoProducer.id);
      }

      if (audioTrack && !hasAudioProducer) {
        console.log("Creating audio producer");
        const audioProducer = await this.sendTransport.produce({ track: audioTrack });
        this.producers.set(audioProducer.id, audioProducer);
        console.log("Audio producer created:", audioProducer.id);
      }
    } catch (error) {
      console.error("Error creating producers:", error);
    }
  }

  private async consumeAll(userId: string) {
    this.socket.emit("get-producers", userId, (producerIds: string[]) => {
      console.log("Available producers for user", userId, ":", producerIds);
      producerIds.forEach((producerId) => {
        this.socket.emit("consume", {
          transportId: this.recvTransport?.id,
          producerId,
          rtpCapabilities: this.device?.rtpCapabilities,
        });
      });
    });
  }

  // Start producing with current local stream
  async startProducing() {
    if (this.localStream && this.sendTransport) {
      await this.produce();
    }
  }

  close() {
    this.socket.close();
    this.sendTransport?.close();
    this.recvTransport?.close();
    this.producers.forEach((p) => p.close());
    this.consumers.forEach((c) => c.close());
    this.localStream?.getTracks().forEach((track) => track.stop());
  }

  leaveRoom() {
    this.socket.emit("leaveRoom");
    this.close();
  }

  toggleMic() {
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = !track.enabled;
      });
    }
  }

  toggleCamera() {
    if (this.localStream) {
      this.localStream.getVideoTracks().forEach((track) => {
        track.enabled = !track.enabled;
      });
    }
  }

  getStream() {
    return this.localStream;
  }
}

export const webrtcClient = new WebRTCClient();
