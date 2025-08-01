"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Viewer } from "@/components/blocks/viewer";

export default function WatchPage() {
    const [roomId, setRoomId] = useState("");
    const [isWatching, setIsWatching] = useState(false);
    const [inputRoomId, setInputRoomId] = useState("");
    const [producerIds, setProducerIds] = useState<string[]>([]);

    const handleWatch = async () => {
        if (inputRoomId) {
            try {
                const response = await fetch(`http://localhost:3001/rooms/${inputRoomId}/producers`);
                const producers = await response.json();
                setProducerIds(producers);
                setRoomId(inputRoomId);
                setIsWatching(true);
            } catch (error) {
                console.error("Error fetching producers:", error);
            }
        }
    };

    return (
        <div className="min-h-screen container mx-auto flex flex-col items-center justify-center p-4 space-y-4">
            {isWatching ? (
                <div className="w-full max-w-4xl flex flex-col items-center gap-4">
                    <div className="flex gap-4">
                        {producerIds.map(producerId => (
                            <Viewer key={producerId} roomId={roomId} producerId={producerId} className="w-64 h-64" />
                        ))}
                    </div>
                    <Button onClick={() => setIsWatching(false)} className="mt-4 mx-auto">
                        Leave Room
                    </Button>
                </div>
            ) : (
                    <div className="space-y-4">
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
