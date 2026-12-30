import { useCall , StreamTheme, CallingState } from "@stream-io/video-react-sdk";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useTRPC } from "@/trpc/client";
import { RealtimeAgent, startRealtimeAgent } from "../../lib/realtime-agent";
import { CallLobby } from "./call-lobby";
import { CallActive } from "./call-active";
import { CallEnded } from "./call-ended";
interface Props {
    meetingId: string;
    meetingName: string;
}
export const CallUI = ({ meetingId, meetingName}: Props) => {
    const trpc = useTRPC();
    const call = useCall();
    const [show , setShow] = useState<"lobby" | "call" | "ended">("lobby");
    const [joining, setJoining] = useState(false);
    const { mutateAsync: startAgentSession } = useMutation(
        trpc.meetings.startAgentSession.mutationOptions(),
    );
    const agentRef = useRef<RealtimeAgent | null>(null);
    const audioContextRef = useRef<AudioContext | null>(null);

    const stopAgent = async () => {
        const agent = agentRef.current;
        const audioContext = audioContextRef.current;
        agentRef.current = null;
        audioContextRef.current = null;
        await agent?.stop();
        if(audioContext && audioContext.state !== "closed") await audioContext.close();
    }

    useEffect(() => {
        return () => { void stopAgent(); };
    }, []);

    const startAgent = async (audioContext: AudioContext) => {
        if(!call) return;
        try {
            const session = await startAgentSession({ id: meetingId });
            const agent = await startRealtimeAgent({
                call,
                session,
                apiKey: process.env.NEXT_PUBLIC_STREAM_VIDEO_API_KEY!,
                audioContext,
                onDisconnect: () => toast.error("The AI agent has left the call"),
            });
            // The user may have left while the agent was still connecting
            if(audioContextRef.current !== audioContext) {
                await agent.stop();
                return;
            }
            agentRef.current = agent;
        } catch (error) {
            console.error(error);
            if(audioContextRef.current === audioContext) {
                toast.error(error instanceof Error ? error.message : "The AI agent could not join");
            }
        }
    }

    const handleJoin = async () => {
        if(joining || !call || show === "call") return;

        setJoining(true);
        // Has to be created while handling the click, or the browser keeps it muted
        const audioContext = new AudioContext();
        audioContextRef.current = audioContext;
        try {
            if(call.state.callingState !== CallingState.JOINED) {
                await call.join();
            }
            setShow("call");
            void startAgent(audioContext);
        } catch (error) {
            console.error(error);
            toast.error("Could not join the call");
            await stopAgent();
        } finally {
            setJoining(false);
        }
    }
    const handleLeave = () => {
        if(!call) return;
        void stopAgent();
        call.endCall().catch((error) => console.error(error));
        setShow("ended");
    }

    return(
        <StreamTheme className = "h-full">
        {show === "lobby" && <CallLobby onJoin={handleJoin} isJoining={joining} />}
        {show === "call" && <CallActive onLeave={handleLeave} meetingName={meetingName} />}
        {show === "ended" && <CallEnded/>}
        </StreamTheme>
    )

}
