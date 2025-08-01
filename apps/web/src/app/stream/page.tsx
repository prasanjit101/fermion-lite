"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Mic, MicOff, Video, VideoOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import React from "react";
import { ParticipantsView } from "@/components/blocks/participants";
import { Device } from "mediasoup-client";
import type { RtpCapabilities, Transport } from "mediasoup-client/types";

export default function StreamPage() {
  const [roomId, setRoomId] = useState("");
  const [name, setName] = useState("");
  const [isMicOn, setIsMicOn] = useState(true);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const socketRef = useRef<any>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const [joinScreen, setJoinScreen] = useState(true);
  const [selfProducerId, setSelfProducerId] = useState<string | null>(null);
  const deviceRef = useRef<Device | null>(null);
  const sendTransportRef = useRef<Transport | null>(null);

  const handleJoin = () => {
    if (name && roomId) {
      import("socket.io-client").then(({ io }) => {
        const socket = io("http://localhost:3001");
        socketRef.current = socket;

        socket.on('routerRtpCapabilities', async (routerRtpCapabilities: RtpCapabilities) => {
          const device = new Device();
          await device.load({ routerRtpCapabilities });
          deviceRef.current = device;

          // Create a single transport for sending media
          socket.emit('create-transport', true, async (transportOptions: any) => {
            const transport = device.createSendTransport(transportOptions);
            sendTransportRef.current = transport;

            transport.on('connect', async ({ dtlsParameters }, callback, errback) => {
              socket.emit('connect-transport', { transportId: transport.id, dtlsParameters }, () => {
                callback();
              });
            });

            transport.on('produce', async ({ kind, rtpParameters }, callback, errback) => {
              socket.emit('produce', { kind, rtpParameters, transportId: transport.id }, ({ id }: { id: string }) => {
                setSelfProducerId(id);
                callback({ id });
              });
            });

            const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
            localStreamRef.current = stream;
            if (localVideoRef.current) {
              localVideoRef.current.srcObject = stream;
            }

            const videoTrack = stream.getVideoTracks()[0];
            const audioTrack = stream.getAudioTracks()[0];

            if (videoTrack) {
              await transport.produce({ track: videoTrack });
            }
            if (audioTrack) {
              await transport.produce({ track: audioTrack });
            }
          });
        });

        socket.emit('joinRoom', { username: name, roomId });
        setJoinScreen(false);
      });
    } else {
      toast.error('Please enter your name and room ID');
    }
  }

  const handleMic = () => {
    const newMicOn = !isMicOn;
    setIsMicOn(newMicOn);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach(track => track.enabled = newMicOn);
    }
  }

  const handleCamera = () => {
    const newCameraOn = !isCameraOn;
    setIsCameraOn(newCameraOn);
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach(track => track.enabled = newCameraOn);
    }
  }

  const handleLeave = () => {
    socketRef.current?.disconnect();
    sendTransportRef.current?.close();
    localStreamRef.current?.getTracks().forEach(track => track.stop());
    setJoinScreen(true);
  }

  useEffect(() => {
    return () => {
      handleLeave();
    };
  }, []);

  return (
    <div className="container mx-auto flex flex-col items-center justify-center h-screen p-4 space-y-4">
      {joinScreen ? (
        <div className="space-y-4">
          <Label>Enter your name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} type="text" />
          <Label>Enter your roomId</Label>
          <Input value={roomId} onChange={(e) => setRoomId(e.target.value)} type="text" />
          <Button onClick={handleJoin}>Join</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
            <p className="text-sm text-gray-500">Room ID: {roomId}</p>
            <div className="flex flex-col gap-4 items-center">
              <div className="flex gap-4">
                <video ref={localVideoRef} className="aspect-video w-full rounded-lg border shadow-lg" muted autoPlay />
                <ParticipantsView roomId={roomId} selfProducerId={selfProducerId} />
              </div>
              <div className="flex gap-4">
                <Button variant={isMicOn ? "outline" : "destructive"} onClick={handleMic}>
                  {isMicOn ? <Mic /> : <MicOff />}
                </Button>
                <Button variant={isCameraOn ? "outline" : "destructive"} onClick={handleCamera}>
                  {isCameraOn ? <Video /> : <VideoOff />}
                </Button>
                <Button variant="destructive" onClick={handleLeave}>
                  Leave
                </Button>
              </div>
            </div>
        </div>
      )}
    </div>
  );
}