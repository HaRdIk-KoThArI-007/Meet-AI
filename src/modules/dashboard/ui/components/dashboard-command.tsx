import { CommandResponsiveDialog, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { GeneratedAvatar } from "@/components/generated-avatar";
import { useTRPC } from "@/trpc/client";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Dispatch, SetStateAction, useState } from "react";
interface Props{
    open :boolean;
    setOpen :Dispatch<SetStateAction<boolean>>;
}
export const DashboardCommand = ({open ,setOpen}:Props) => {
    const router = useRouter();
    const trpc = useTRPC();
    const [search, setSearch] = useState("");

    const meetings = useQuery(
        trpc.meetings.getMany.queryOptions({ search, pageSize: 100 }, { enabled: open })
    );
    const agents = useQuery(
        trpc.agents.getMany.queryOptions({ search, pageSize: 100 }, { enabled: open })
    );

    const onSelect = (href: string) => {
        router.push(href);
        setOpen(false);
    };

    return(
        <CommandResponsiveDialog shouldFilter={false} open={open} onOpenChange={setOpen}>
            <CommandInput
            placeholder="Find a meeting or agent..."
            value={search}
            onValueChange={setSearch}
        />
        <CommandList>
            <CommandGroup heading="Meetings">
                {meetings.data?.items.length === 0 && (
                    <p className="px-2 py-3 text-sm text-muted-foreground">No meetings found</p>
                )}
                {meetings.data?.items.map((meeting) => (
                    <CommandItem
                        key={meeting.id}
                        value={meeting.id}
                        onSelect={() => onSelect(`/meetings/${meeting.id}`)}
                    >
                        {meeting.name}
                    </CommandItem>
                ))}
            </CommandGroup>
            <CommandGroup heading="Agents">
                {agents.data?.items.length === 0 && (
                    <p className="px-2 py-3 text-sm text-muted-foreground">No agents found</p>
                )}
                {agents.data?.items.map((agent) => (
                    <CommandItem
                        key={agent.id}
                        value={agent.id}
                        onSelect={() => onSelect(`/agents/${agent.id}`)}
                    >
                        <GeneratedAvatar seed={agent.name} variant="botttsNeutral" className="size-5" />
                        {agent.name}
                    </CommandItem>
                ))}
            </CommandGroup>
        </CommandList>
            </CommandResponsiveDialog>
    );
};
