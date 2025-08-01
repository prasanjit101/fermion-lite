"use client";
import { useRef, useEffect, useState } from "react";
import { Viewer } from "./viewer";

// ParticipantsView now takes participants as prop and renders their video streams
export const ParticipantsView = ({ roomId, selfProducerId }: { roomId: string, selfProducerId: string | null }) => {
  const [producerIds, setProducerIds] = useState<string[]>([]);

  useEffect(() => {
    const fetchProducers = async () => {
      const response = await fetch(`http://localhost:3001/rooms/${roomId}/producers`);
      const producers = await response.json();
      setProducerIds(producers.filter((producer: string) => producer !== selfProducerId));
    };
    fetchProducers();
  }, [roomId]);

    return (
      <div className="flex flex-col gap-4 justify-center items-center w-full mt-4" id="participant-view">
        {producerIds.map((producerId) => (
          <Viewer key={producerId} roomId={roomId} producerId={producerId} className="w-64 h-64" />
        ))}
      </div>
    );
};