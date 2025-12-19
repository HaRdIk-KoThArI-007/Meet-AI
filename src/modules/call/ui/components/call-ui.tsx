import { useCall , StreamTheme, CallingState } from "@stream-io/video-react-sdk";
import { useState } from "react";
import { CallLobby } from "./call-lobby";
import { CallActive } from "./call-active";
import { CallEnded } from "./call-ended";
interface Props {
    meetingId: string;
    meetingName: string;
}
export const CallUI = ({ meetingName}: Props) => {
    const call = useCall();
    const [show , setShow] = useState<"lobby" | "call" | "ended">("lobby");
    const [joining, setJoining] = useState(false);

    const handleJoin = async () => {
        if(joining) return;
        if(!call) return;
        if(show === "call") return;
        
        if(call.state.callingState === CallingState.JOINED) {
            setShow("call");
            return;
        }

        setJoining(true);
        try {
            await call.join();
            setShow("call");
        } catch (error) {
            console.error(error);
            // If already joined, just show the call
            if (call.state.callingState === CallingState.JOINED) {
                setShow("call");
            }
        } finally {
            setJoining(false);
        }
    }
    const handleLeave = () => {
        if(!call) return;
        call.endCall();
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
