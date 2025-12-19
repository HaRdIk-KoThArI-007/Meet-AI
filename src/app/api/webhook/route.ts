import {
    CallSessionEndedEvent,
    CallTranscriptionReadyEvent,
    CallRecordingReadyEvent,
    CallSessionStartedEvent,
    CallSessionParticipantLeftEvent,
} from "@stream-io/video-react-sdk";
import { and, eq, not, SQL } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { agents, meetings } from "@/db/schema";
import { StreamVideo } from "@/lib/stream-video";
import { inngest } from "@/inngest/client";

function verifySignatureWithSDK(body: string, signature: string): boolean {
    return StreamVideo.verifyWebhook(body, signature);
}

export async function POST(request: NextRequest) {
    const signature = request.headers.get("x-signature");
    const apiKey = request.headers.get("x-api-key");

    if (!signature || !apiKey) {
        return NextResponse.json({ error: "Missing signature or api key" }, { status: 400 });
    }

    const body = await request.text();

    if (!verifySignatureWithSDK(body, signature)) {
        return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    let payload: unknown;
    try {
        payload = JSON.parse(body) as Record<string, unknown>;
    } catch (error) {
        return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const eventType = (payload as Record<string, unknown>)?.type;

    if (eventType === "call.session_started") {
        try {
            const event = payload as CallSessionStartedEvent;
            const meetingId = event.call_cid.split(":")[1];

            console.log(`[session_started] Processing meeting ID: ${meetingId}`);

            if (!meetingId) {
                console.log("[session_started] Missing meeting ID");
                return NextResponse.json({ error: "Missing meeting ID" }, { status: 400 });
            }

            const [existingMeeting] = await db
                .select()
                .from(meetings)
                .where(
                    and(
                        eq(meetings.id, meetingId),
                        not(eq(meetings.status, "completed")),
                        not(eq(meetings.status, "active")),
                        not(eq(meetings.status, "cancelled")),
                        not(eq(meetings.status, "processing")),
                    )
                );

            if (!existingMeeting) {
                console.log(`[session_started] Meeting not found for ID: ${meetingId}`);
                return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
            }

            console.log(`[session_started] Found meeting, updating status to active`);
            await db
                .update(meetings)
                .set({
                    status: "active",
                    startedAt: new Date(),
                })
                .where(eq(meetings.id, existingMeeting.id));

            const [existingAgent] = await db
                .select()
                .from(agents)
                .where(eq(agents.id, existingMeeting.agentId));

            if (!existingAgent) {
                console.log(`[session_started] Agent not found for ID: ${existingMeeting.agentId}`);
                return NextResponse.json({ error: "Agent not found" }, { status: 404 });
            }

            console.log(`[session_started] Connecting to OpenAI for agent: ${existingAgent.id}`);
            const call = StreamVideo.video.call("default", existingMeeting.id);
            const realtimeClient = await StreamVideo.video.connectOpenAi({
                call,
                openAiApiKey: process.env.OPENAI_API_KEY!,
                agentUserId: existingAgent.id,
            });

            console.log(`[session_started] Updating session instructions`);
            realtimeClient.updateSession({
                instructions: existingAgent.instructions,
            });
            
            console.log(`[session_started] Successfully completed`);
        } catch (error) {
            console.error("Error handling call.session_started:", error);
            return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
        }
    } 
    else if (eventType === "call.session_participant_left") {
        const event = payload as CallSessionParticipantLeftEvent;
        const meetingId = event.call_cid.split(":")[1];

        if (!meetingId) {
            return NextResponse.json({ error: "Missing meetingID" }, { status: 400 });
        }
        const call = StreamVideo.video.call("default", meetingId);
        await call.end();
    }
    else if (eventType === "call.session_ended") {
        const event = payload as CallSessionEndedEvent;
        const meetingId = event.call_cid.split(":")[1];

        console.log(`[session_ended] Processing meeting ID: ${meetingId}`);

        if (!meetingId) {
            return NextResponse.json({ error: "Missing meetingID" }, { status: 400 });
        }

        const [meeting] = await db.select().from(meetings).where(eq(meetings.id, meetingId));

        if (!meeting) {
            console.log(`[session_ended] Meeting not found for ID: ${meetingId}`);
            return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
        }

        if (meeting.status !== "completed") {
            console.log(`[session_ended] Updating meeting status to processing`);
            await db
                .update(meetings)
                .set({
                    status: "processing",
                    endedAt: new Date(event.created_at),
                })
                .where(eq(meetings.id, meetingId));
        }
    }
    else if (eventType === 'call.transcription_ready') {
        const event = payload as CallTranscriptionReadyEvent;
        const meetingId = event.call_cid.split(":")[1];

        console.log(`[transcription_ready] Processing meeting ID: ${meetingId}`);

        if (!meetingId) {
            return NextResponse.json({ error: "Missing meetingID" }, { status: 400 });
        }

        const [updatedMeeting] = await db
        .update(meetings)
        .set({
            transcriptUrl : event.call_transcription.url,
        })
        .where(eq(meetings.id , meetingId))
        .returning();

        if(!updatedMeeting){
            console.log(`[transcription_ready] Meeting not found for ID: ${meetingId}`);
            return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
        }
        
        console.log(`[transcription_ready] Sending inngest event`);
        try {
            await inngest.send({
                name : "meetings/processing",
                data:{
                    meetingId : updatedMeeting.id,
                    transcriptUrl : updatedMeeting.transcriptUrl, 
                }
            })
        } catch (error) {
            console.error("Error sending inngest event:", error);
            return NextResponse.json({ error: "Failed to trigger meeting processing" }, { status: 500 });
        }
    }
    else if (eventType === "call.recording_ready") {
        const event = payload as CallRecordingReadyEvent;
        const meetingId = event.call_cid.split(":")[1];

        console.log(`[recording_ready] Processing meeting ID: ${meetingId}`);

        if (!meetingId) {
            return NextResponse.json({ error: "Missing meetingID" }, { status: 400 });
        }

        const [updatedMeeting] = await db
        .update(meetings)
        .set({
            recordingUrl: event.call_recording.url,
        })
        .where(eq(meetings.id, meetingId))
        .returning();

        if (!updatedMeeting) {
            console.log(`[recording_ready] Meeting not found for ID: ${meetingId}`);
            return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
        }
      

       
    }
    else {
        console.log(`[webhook] Unknown event type: ${eventType}`);
    }

    return NextResponse.json({ status: "ok" });
}
