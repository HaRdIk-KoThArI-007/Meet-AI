import { gunzipPayload } from "stream-chat";
import {
    CallSessionEndedEvent,
    CallTranscriptionReadyEvent,
    CallRecordingReadyEvent,
    CallSessionStartedEvent,
    CallSessionParticipantLeftEvent,
} from "@stream-io/video-react-sdk";
import type { Event as StreamChatEvent } from "stream-chat";
import { and, eq, not } from "drizzle-orm";
import { after, NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { meetings } from "@/db/schema";
import { StreamVideo } from "@/lib/stream-video";
import { inngest } from "@/inngest/client";
import { replyToChatMessage } from "@/modules/meetings/server/lib/chat-reply";

// Chat replies are generated after the webhook has been acknowledged.
export const maxDuration = 60;

function verifySignatureWithSDK(body: string, signature: string): boolean {
    return StreamVideo.verifyWebhook(body, signature);
}

export async function POST(request: NextRequest) {
    const signature = request.headers.get("x-signature");
    const apiKey = request.headers.get("x-api-key");

    if (!signature || !apiKey) {
        return NextResponse.json({ error: "Missing signature or api key" }, { status: 400 });
    }

    // Stream compresses webhooks by default and signs the uncompressed body.
    let body: string;
    try {
        body = gunzipPayload(Buffer.from(await request.arrayBuffer())).toString("utf8");
    } catch (error) {
        console.warn("[webhook] Could not decompress the body:", error);
        return NextResponse.json({ error: "Invalid body" }, { status: 400 });
    }

    if (!verifySignatureWithSDK(body, signature)) {
        console.warn("[webhook] Rejected a request with an invalid signature");
        return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    let payload: unknown;
    try {
        payload = JSON.parse(body) as Record<string, unknown>;
    } catch {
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

            // The Gemini voice agent joins from the call page, see modules/call/lib/realtime-agent.ts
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
        const [meeting] = await db
            .select({ agentId: meetings.agentId, status: meetings.status })
            .from(meetings)
            .where(eq(meetings.id, meetingId));

        // The call ends when the person leaves, not when the agent drops out.
        if (meeting?.status === "active" && event.participant.user.id !== meeting.agentId) {
            const call = StreamVideo.video.call("default", meetingId);
            await call.end();
        }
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
                // Redelivered webhooks must not summarise the same transcript twice.
                id : `transcript-${updatedMeeting.id}-${event.call_transcription.filename}`,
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
    else if (eventType === "message.new") {
        const event = payload as StreamChatEvent;
        const messageId = event.message?.id;
        const userId = event.user?.id;
        const channelId = event.channel_id;
        const text = event.message?.text?.trim();

        if (!messageId || !userId || !channelId || !text) {
            return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
        }

        after(async () => {
            try {
                await replyToChatMessage({ messageId, userId, channelId, text });
            } catch (error) {
                console.error("[message.new] Failed to reply:", error);
            }
        });
    }
    else {
        console.log(`[webhook] Unknown event type: ${eventType}`);
    }

    return NextResponse.json({ status: "ok" });
}
