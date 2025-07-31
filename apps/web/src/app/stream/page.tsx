"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Mic, MicOff, Video, VideoOff, AlertCircle, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export default function StreamPage() {
  const [roomId, setRoomId] = useState("");
  const [name, setName] = useState("");
  const [isMicOn, setIsMicOn] = useState(true);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [isConnecting, setIsConnecting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<string>("Initializing...");
  const localVideoRef = useRef<HTMLVideoElement>(null);



  return (
    <div className="container mx-auto p-4 space-y-4">
      <div>
        <Label>Enter your name</Label>
        <Input type="text" />
        <Label>Enter your roomId</Label>
        <Input type="text" />
        <Button>Join</Button>
      </div>

    </div>
  );
}