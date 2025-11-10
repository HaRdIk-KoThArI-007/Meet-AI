"use client";

import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { VideoIcon, BotIcon } from "lucide-react";
import Link from "next/link";

export const HomeView = () => {
    return (
        <div className="flex-1 pb-4 px-4 md:px-8 flex flex-col gap-y-4">
            <div className="bg-white rounded-lg px-4 py-5 flex flex-col gap-y-8 items-center justify-center min-h-[400px]">
                <EmptyState
                    image="/empty.svg"
                    title="Welcome to Meet.AI"
                    description="Create agents and schedule meetings to get started. Your AI agents will join meetings and interact with participants based on your instructions."
                />
                <div className="flex flex-col sm:flex-row gap-4 w-full max-w-md">
                    <Button asChild className="w-full sm:w-auto flex-1">
                        <Link href="/agents">
                            <BotIcon />
                            Create Agent
                        </Link>
                    </Button>
                    <Button asChild variant="outline" className="w-full sm:w-auto flex-1">
                        <Link href="/meetings">
                            <VideoIcon />
                            View Meetings
                        </Link>
                    </Button>
                </div>
            </div>
        </div>
    );
};