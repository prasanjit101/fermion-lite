"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Mic, MicOff, Video, VideoOff, AlertCircle, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import React from "react";
import { ParticipantsView } from "@/components/blocks/participants";

export default function StreamPage() {
  const [roomId, setRoomId] = useState("");
  const [name, setName] = useState("");
  const [isMicOn, setIsMicOn] = useState(true);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [isConnecting, setIsConnecting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<string>("Initializing...");
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const socketRef = useRef<any>(null); // Add socket ref
  const localStreamRef = useRef<MediaStream | null>(null); // Add localStream ref
  const [joinScreen, setJoinScreen] = useState(true);
  const [participants, setParticipants] = useState<{ id: string; stream: MediaStream }[]>([]);

  const handleJoin = () => {
    console.log("join");
    if (name && roomId) {
      // Connect to the server and join the room
      // Import io dynamically to avoid SSR issues
      import("socket.io-client").then(({ io }) => {
        const socket = io("http://localhost:3001");
        socketRef.current = socket; // Store socket in ref

        socket.emit('joinRoom', { username: name, roomId }, (response: any) => {
          toast.success("Joined room successfully.");
          setConnectionStatus("Joined room successfully.");
          setIsConnecting(false);
        });

        socket.on('connect', () => {
          console.log('Connected to server');
          setConnectionStatus("Connected to server");
        });

        socket.on('disconnect', () => {
          setConnectionStatus("Disconnected from server");
        });

        socket.on('roomJoined', (data) => {
          console.log(`Joined room ${data.roomId} as ${data.username}`);
          // Initialize media streams and UI updates here
        });

        socket.on('connect_error', (err: any) => {
          setError("Connection error: " + err.message);
          setConnectionStatus("Connection error");
        });
      });

      setJoinScreen(false);
    } else {
      toast.error('Please enter your name and room ID');
    }
  }

  const handleMic = () => {
    // Toggle audio enabled state
    const newAudioEnabled = !isMicOn;
    setIsMicOn(newAudioEnabled);

    // Access the local video stream and toggle audio track
    if (localStreamRef.current) {
      const audioTracks = localStreamRef.current.getAudioTracks();
      if (audioTracks.length > 0) {
        audioTracks[0].enabled = newAudioEnabled;
      }
    }
  }

  // Handle video button click
  const handleCamera = () => {
    // Toggle video enabled state
    const newVideoEnabled = !isCameraOn;
    setIsCameraOn(newVideoEnabled);

    // Access the local video stream and toggle video track
    if (localStreamRef.current) {
      const videoTracks = localStreamRef.current.getVideoTracks();
      if (videoTracks.length > 0) {
        videoTracks[0].enabled = newVideoEnabled;
      }
    }
  }

  const handleLeave = () => {
    console.log("leave");
    if (socketRef.current) {
      socketRef.current.emit('leaveRoom', { username: name, roomId });
      socketRef.current.disconnect();
    }
    localStreamRef.current?.getTracks().forEach(track => track.stop());
    setJoinScreen(true);
  }

  useEffect(() => {
    navigator.mediaDevices.getUserMedia({ video: true, audio: true }).then((stream) => {
      localStreamRef.current = stream;
      // Add stream to participant view
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        localVideoRef.current.autoplay = true;
        localVideoRef.current.muted = true;
      }

      addParticipantVideo('local', stream);


      // Emit local stream to other participants
      socketRef.current?.emit('newParticipant', { id: 'local', stream });

      // Listen for new participants
      socketRef.current?.on('newParticipant', ({ id, stream }: { id: string, stream: MediaStream }) => {
        addParticipantVideo(id, stream);
      });

      // Listen for participant leaving
      socketRef.current?.on('participantLeft', (id: string) => {
        removeParticipantVideo(id);
      });
    }).catch((err) => {
      toast.error("Error accessing camera and microphone");
      console.error(err);
    });
  }, []);

  // Add participant to state
  const addParticipantVideo = (id: string, stream: MediaStream) => {
    setParticipants((prev) => {
      // Prevent duplicates
      if (prev.some((p) => p.id === id)) return prev;
      return [...prev, { id, stream }];
    });
  };

  // Remove participant from state
  const removeParticipantVideo = (id: string) => {
    setParticipants((prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <div className="container mx-auto flex flex-col items-center justify-center h-screen p-4 space-y-4">
      {joinScreen ? (
        <div>
          <Label>Enter your name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} type="text" />
          <Label>Enter your roomId</Label>
          <Input value={roomId} onChange={(e) => setRoomId(e.target.value)} type="text" />
          <Button onClick={handleJoin}>Join</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex gap-4">
              <video ref={localVideoRef} className="aspect-video w-full rounded-lg border shadow-lg" />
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
            <ParticipantsView participants={participants} />
        </div>
      )}
    </div>
  );
}

