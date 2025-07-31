"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Video, Eye, Users, Zap } from "lucide-react";
import Header from "@/components/header";

export default function Home() {
  return (
    <div className="min-h-screen">
      <div className="flex flex-col items-center justify-center h-screen">
        <h1 className="text-4xl font-bold">Welcome to Fermion Lite</h1>
        <p>
          This is a simple live streaming platform built with Next.js, Mediasoup, and WebRTC.
        </p>
      </div>
    </div>
  );
}
