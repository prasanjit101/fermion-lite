"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Viewer } from "@/components/blocks/viewer";

export default function WatchPage() {
    const [roomId, setRoomId] = useState("");
    const [isWatching, setIsWatching] = useState(false);
    const [inputRoomId, setInputRoomId] = useState("");

    // Function to handle joining the room
    const handleWatch = () => {
        if (inputRoomId) {
            setRoomId(inputRoomId);
            setIsWatching(true);
        }
    };

    return (
        <div className="min-h-screen container mx-auto flex flex-col items-center justify-center p-4 space-y-4">
            {isWatching ? (
                // If watching, display the viewer component
                <div className="w-full max-w-4xl">
                    <Viewer roomId={roomId} />
                    <Button onClick={() => setIsWatching(false)} className="mt-4">
                        Watch another stream
                    </Button>
                </div>
            ) : (
                // If not watching, show the input to enter a room ID
                <div className="flex flex-col gap-2">
                    <Label htmlFor="roomId">Enter Room ID to Watch</Label>
                    <Input
                        id="roomId"
                        value={inputRoomId}
                        onChange={(e) => setInputRoomId(e.target.value)}
                        type="text"
                        placeholder="Enter Room ID"
                    />
                    <Button onClick={handleWatch}>Watch Stream</Button>
                </div>
            )}
        </div>
    );
}
