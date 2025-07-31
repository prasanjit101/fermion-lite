"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Eye, Users } from "lucide-react";

export default function WatchPage() {
    const [roomId, setRoomId] = useState("");
    const [isWatching, setIsWatching] = useState(false);
    const [inputRoomId, setInputRoomId] = useState("");


    return (
        <div className="min-h-screen container mx-auto">
        </div>
    );
}
