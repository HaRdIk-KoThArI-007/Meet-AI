import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type { Channel as StreamChannel } from "stream-chat";
import {
    useCreateChatClient,
    Chat,
    Channel,
    MessageInput,
    MessageList,
    Thread,
    Window,
} from "stream-chat-react";
import { useTRPC } from "@/trpc/client";
import { ErrorState } from "@/components/error-state";
import { LoadingState } from "@/components/loading-state";
import "stream-chat-react/dist/css/v2/index.css";

interface Props {
    meetingId: string;
    userId: string;
    userName: string;
    userImage: string | undefined;
}

export const ChatUI = ({ meetingId, userId, userName, userImage }: Props) => {
    const trpc = useTRPC();
    const { mutateAsync: generateChatToken } = useMutation(
        trpc.meetings.generateChatToken.mutationOptions()
    );
    const [channel, setChannel] = useState<StreamChannel>();
    const [failed, setFailed] = useState(false);

    const client = useCreateChatClient({
        apiKey: process.env.NEXT_PUBLIC_STREAM_CHAT_API_KEY!,
        tokenOrProvider: async () => {
            try {
                return await generateChatToken({ id: meetingId });
            } catch (error) {
                setFailed(true);
                throw error;
            }
        },
        userData: {
            id: userId,
            name: userName,
            image: userImage,
        },
    });

    useEffect(() => {
        if (!client) return;

        // The channel itself is created on the server together with the token
        const meetingChannel = client.channel("messaging", meetingId);
        let active = true;
        meetingChannel
            .watch()
            .then(() => active && setChannel(meetingChannel))
            .catch((error) => {
                console.error(error);
                if (active) setFailed(true);
            });

        return () => {
            active = false;
        };
    }, [client, meetingId]);

    if (failed) {
        return (
            <ErrorState
                title="Error loading chat"
                description="Please try again later"
            />
        );
    }

    if (!client || !channel) {
        return (
            <LoadingState
                title="Loading Chat"
                description="This may take a few seconds"
            />
        );
    }

    return (
        <div className="bg-white rounded-lg border overflow-hidden">
            <Chat client={client}>
                <Channel channel={channel}>
                    <Window>
                        <div className="flex-1 overflow-y-auto max-h-[calc(100vh-23rem)] border-b">
                            <MessageList />
                        </div>
                        <MessageInput />
                    </Window>
                    <Thread />
                </Channel>
            </Chat>
        </div>
    );
};
