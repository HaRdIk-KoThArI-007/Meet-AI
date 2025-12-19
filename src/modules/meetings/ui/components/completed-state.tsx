import { MeetingGetOne } from "../../types";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    BookOpenTextIcon
    , FileTextIcon,
    SparklesIcon,
    FileVideoIcon,
    ClockFadingIcon,
    LoaderIcon,

} from "lucide-react";
import Link from "next/link";
import Markdown from "react-markdown";
import { GeneratedAvatar } from "@/components/generated-avatar";
import { format, intervalToDuration, formatDuration as fnsFormatDuration } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { useTRPC } from "@/trpc/client";
import { useQuery } from "@tanstack/react-query";

interface Props {
    data: MeetingGetOne;
}

export const CompleteState = ({ data }: Props) => {
    const trpc = useTRPC();
    const { data: transcript, isLoading: isTranscriptLoading } = useQuery(
        trpc.meetings.getTranscript.queryOptions({ id: data.id })
    );

    function formatDuration(seconds: number) {
        return fnsFormatDuration(
            intervalToDuration({
                start: 0,
                end: seconds * 1000
            })
        );
    }
    
    const formatTime = (seconds: number) => {
        const date = new Date(seconds * 1000);
        return date.toISOString().substr(14, 5); 
    };

    return (
        <div className="flex flex-col gap-y-4">
            <Tabs defaultValue="summary">
                <div className="bg-white rounded-lg border px-3">
                    <ScrollArea>
                        <TabsList className="p-0 bg-background justify-start rounded-none h-13">
                            <TabsTrigger value="summary"
                                className="text-muted-foreground rounded-none bg-background data-[state=active]:shadow-none 
                        border-b-2 border-transparent data-[state=active]:border-b-primary 
                        data-[state=active]:text-accent-foreground h-full hover:text-accent-foreground"
                            >
                                <BookOpenTextIcon className="mr-2 size-4" />
                                Summary
                            </TabsTrigger>
                            <TabsTrigger value="transcript"
                                className="text-muted-foreground rounded-none bg-background data-[state=active]:shadow-none 
                        border-b-2 border-transparent data-[state=active]:border-b-primary 
                        data-[state=active]:text-accent-foreground h-full hover:text-accent-foreground"
                            >
                                <FileTextIcon className="mr-2 size-4" />
                                Transcript
                            </TabsTrigger>
                            <TabsTrigger value="recording"
                                className="text-muted-foreground rounded-none bg-background data-[state=active]:shadow-none 
                        border-b-2 border-transparent data-[state=active]:border-b-primary 
                        data-[state=active]:text-accent-foreground h-full hover:text-accent-foreground"
                            >
                                <FileVideoIcon className="mr-2 size-4" />
                                Recording
                            </TabsTrigger>
                        </TabsList>
                        <ScrollBar orientation="horizontal" />
                    </ScrollArea>
                </div>
                <TabsContent value="recording">
                    <div className="bg-white rounded-lg border px-3 py-5">
                        <video
                            src={data.recordingUrl!}
                            className="w-full rounded-lg"
                            controls
                        />

                    </div>

                </TabsContent>
                <TabsContent value="transcript">
                    <div className="bg-white rounded-lg border p-4 mb-4">
                        {isTranscriptLoading ? (
                            <div className="flex justify-center items-center h-40">
                                <LoaderIcon className="animate-spin size-6 text-muted-foreground" />
                            </div>
                        ) : !transcript?.length ? (
                            <div className="text-center text-muted-foreground py-10">
                                No transcript available
                            </div>
                        ) : (
                            <div className="flex flex-col gap-y-4 max-h-[500px] overflow-y-auto">
                                {transcript.map((item, index) => (
                                    <div key={index} className="flex flex-col gap-y-1">
                                        <div className="flex items-center gap-x-2">
                                            <span className="font-semibold text-sm">
                                                {item.speaker_id === "user" ? "User" : data.agent.name}
                                            </span>
                                            <span className="text-xs text-muted-foreground">
                                                {formatTime(item.start_ts)}
                                            </span>
                                        </div>
                                        <p className="text-sm text-gray-700">{item.text}</p>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </TabsContent>
                <TabsContent value="summary">
                    <div className="bg-white rounded-lg border">
                        <div className="px-4 py-5 gap-y-5 flex flex-col col-span-5">
                            <h2 className="text-2xl font-medium capitalize">
                                {data.name}
                            </h2>
                            <div className="flex gap-x-2 items-center">
                                <Link
                                    href={`/agents/${data.agentId}`}
                                    className="flex items-center gap-x-2 underline underline-offset-4 capitalize"
                                >
                                    <GeneratedAvatar
                                        variant="botttsNeutral"
                                        seed={data.agent.name}
                                        className="size-5"
                                    />
                                    {data.agent.name}
                                </Link>{" "}
                                <p>{data.startedAt ? format(data.startedAt, "PPP") : ""}</p>
                            </div>
                            <div className="flex gap-x-2 items-center">
                                <SparklesIcon className="size-4 " />
                                <p>General Summary</p>

                            </div>
                            <Badge
                                variant="outline"
                                className="flex items-center gap-x-2"
                            >
                                <ClockFadingIcon className="text-blue-700" />
                                {data.duration ? formatDuration(data.duration) : "No duration"}

                            </Badge>
                            <div>
                                <Markdown
                                    components={{
                                        h1: (props) => (
                                            <h1 className="text-2xl font-medium mb-6"
                                                {...props}
                                            />
                                        ),
                                        h2: (props) => (
                                            <h2 className="text-2xl font-medium mb-6"
                                                {...props}
                                            />
                                        ),
                                        h3: (props) => (
                                            <h3 className="text-2xl font-medium mb-6"
                                                {...props}
                                            />
                                        ),
                                        h4: (props) => (
                                            <h4 className="text-2xl font-medium mb-6"
                                                {...props}
                                            />
                                        ),
                                        p: (props) => (
                                            <p className=" mb-6 leading-relaxed"
                                                {...props}
                                            />
                                        ),
                                        ul: (props) => (
                                            <ul className="list-disc list-inside mb-6" {...props} />
                                        ),
                                        ol: (props) => (
                                            <ol className="list-decimal list-inside mb-6" {...props} />
                                        ),
                                        li: (props) => <li className="mb-1" {...props} />,
                                        strong: (props) => <strong className="font-semibold" {...props} />,
                                        code: (props) => <code className="bg-gray-100 px-1 py-0.5 rounded " {...props} />,
                                        blockquote:props=><blockquote className="border-l-4 pl-4 italic my-4" {...props} />,




                                    }}
                                >
                                    {data.summary}
                                </Markdown>
                            </div>


                        </div>
                    </div>
                </TabsContent>

            </Tabs>
        </div>
    )
}